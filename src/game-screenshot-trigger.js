'use strict';

const { spawn } = require('node:child_process');
const { screenshotKey, screenshotInterval } = require('./game-input-health');

function virtualKey(value) {
  const key = screenshotKey(value);
  if (!key) return null;
  if (key === 'PrintScreen') return 0x2c;
  if (key.startsWith('F')) return 0x6f + Number(key.slice(1));
  if (key.startsWith('Numpad')) return 0x60 + Number(key.slice(-1));
  return key.charCodeAt(key.length - 1);
}

// Keep the native checks in the same process as the keypress so changing focus
// while the helper starts cannot send a screenshot key to another application.
const WORKER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class SunMapScreenshot {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);

  public static void TryPress(byte key, long expiresAt) {
    if (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > expiresAt) return;
    var hwnd = GetForegroundWindow();
    uint pid;
    if (hwnd == IntPtr.Zero || GetWindowThreadProcessId(hwnd, out pid) == 0) return;
    using (var process = Process.GetProcessById((int)pid)) {
      if (!String.Equals(process.ProcessName, "EscapeFromTarkov", StringComparison.OrdinalIgnoreCase)) return;
    }
    var scan = key == 0x2c ? (byte)0x37 : (byte)MapVirtualKey(key, 0);
    var flags = key == 0x2c ? 1u : 0u;
    if (GetForegroundWindow() != hwnd || DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > expiresAt) return;
    if ((GetAsyncKeyState(1) & 0x8000) != 0 || (GetAsyncKeyState(2) & 0x8000) != 0) return;
    if ((GetAsyncKeyState(key) & 0x8000) != 0) return;
    Console.WriteLine("sent " + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    keybd_event(key, scan, flags, UIntPtr.Zero);
    keybd_event(key, scan, flags | 2u, UIntPtr.Zero);
  }
}
'@
[Console]::WriteLine('ready')
while ($null -ne ($line = [Console]::ReadLine())) {
  $fields = $line.Split(' ')
  try { [SunMapScreenshot]::TryPress([byte]$fields[0], [long]$fields[1]) } catch {}
  [Console]::WriteLine('ready')
}
`;

function startKeyWorker(onSent) {
  const command = Buffer.from(WORKER, 'utf16le').toString('base64');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', command], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  let ready = false;
  let closed = false;
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newline).trim();
      if (line === 'ready') ready = true;
      const sent = /^sent (\d+)$/.exec(line);
      if (sent) onSent(Number(sent[1]));
      buffer = buffer.slice(newline + 1);
    }
  });
  child.on('close', () => { closed = true; });
  child.on('error', () => { closed = true; });
  child.stdin.on('error', () => { closed = true; });
  return {
    get closed() { return closed; },
    press(vk, expiresAt) {
      if (!ready || closed) return false;
      ready = false;
      child.stdin.write(`${vk} ${expiresAt}\n`);
      return true;
    },
    stop() { closed = true; child.kill(); },
  };
}

const SCREENSHOT_WRITE_MS = 8_000;

function createScreenshotTrigger({ getContext, makeWorker = startKeyWorker, random = Math.random,
  now = Date.now, schedule = setTimeout, cancel = clearTimeout }) {
  let worker;
  let timer;
  let signature;
  let sent;
  let opening;
  function stop() {
    if (timer != null) cancel(timer);
    timer = null;
    worker?.stop();
    worker = null;
    signature = null;
    opening = null;
  }
  function sync() {
    const context = getContext();
    const vk = virtualKey(context?.key);
    const next = vk && JSON.stringify(context);
    if (!next || next !== signature) stop();
    if (!next || timer != null) return;
    signature = next;
    const [min, max] = screenshotInterval(context.min, context.max);
    if (!worker || worker.closed) {
      worker = makeWorker(at => { sent = { at, directory: context.directory }; });
    }
    const priority = opening;
    const delay = priority ? Math.max(0, priority.at - now()) : Math.round((min + random() * (max - min)) * 1000);
    timer = schedule(() => {
      timer = null;
      const time = now();
      opening = null;
      if (JSON.stringify(getContext()) === next && (!sent || time - sent.at >= SCREENSHOT_WRITE_MS)
          && (!priority || (time <= priority.until && priority.pending()))) {
        // 只在助手尚未就绪时短暂等待。一旦交给前台检查，即使游戏失焦，也不再补按。
        if (worker?.press(vk, time + 350) === false && priority && time + 150 <= priority.until) {
          opening = { ...priority, at: time + 150 };
        }
      }
      sync();
    }, delay);
    timer?.unref?.();
  }
  function takeAutomaticShot({ dir, fileCreatedAt }) {
    // The game writes identical names for manual and synthetic key presses.
    // Only a confirmed injection can claim the first file created after it.
    if (!sent || dir !== sent.directory || fileCreatedAt < sent.at
        || fileCreatedAt >= sent.at + SCREENSHOT_WRITE_MS) return false;
    sent = null;
    return true;
  }
  function prioritizeOpening(start, pending) {
    sync();
    if (!signature || !Number.isFinite(start) || Math.abs(start - now()) > 3000 || !pending()) return;
    // 普通间隔可能超过列表的显示时间，首张提前，之后从本次重新计时。
    if (timer != null) cancel(timer);
    timer = null;
    opening = { at: start + 2200, until: start + 4500, pending };
    sync();
  }
  function resetTimer() {
    opening = null;
    if (timer != null) cancel(timer);
    timer = null;
    sync();
  }
  return { sync, stop, takeAutomaticShot, resetTimer, prioritizeOpening };
}

// 匹配和退局事件可能被同局重连逻辑暂存。按键模拟不能等待下一条战局标识。
function leavesRaid(event, confirmedAt) {
  if (Number.isFinite(event.ts) && Number.isFinite(confirmedAt) && event.ts < confirmedAt) return false;
  return ['profile-selected', 'matching-start', 'matching-completed', 'transit', 'scene-preset'].includes(event.type);
}

module.exports = { leavesRaid, createScreenshotTrigger, screenshotInterval, virtualKey };
