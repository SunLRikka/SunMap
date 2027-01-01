'use strict';

const { spawn } = require('node:child_process');
const { screenshotInterval } = require('./game-input-health');
const screenshotKeys = require('../renderer/common/screenshot-keys');

function virtualKey(value) {
  return screenshotKeys.lookup(value)?.vk ?? null;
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
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO info);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [StructLayout(LayoutKind.Sequential)]
  struct CURSORINFO {
    public int size, flags;
    public IntPtr cursor;
    public int x, y;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT {
    public ushort vk, scan;
    public uint flags, time;
    public UIntPtr extra;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct INPUT {
    public uint type;
    public KEYBDINPUT keyboard;
    // INPUT 的联合体要按最大的 MOUSEINPUT 对齐，比 KEYBDINPUT 多 8 字节。
    public uint padding1, padding2;
  }
  static INPUT Key(byte key, bool up) {
    var scan = key == 0x2c ? (ushort)0x37 : (ushort)MapVirtualKey(key, 0);
    var extended = key == 0x2c || key == 0x6f; // PrintScreen 和小键盘除号
    return new INPUT { type = 1, keyboard = new KEYBDINPUT {
      vk = key, scan = scan, flags = (extended ? 1u : 0u) | (up ? 2u : 0u) } };
  }
  static bool Held(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }
  public static void TryPress(byte key, long expiresAt, bool shift) {
    if (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > expiresAt) return;
    var hwnd = GetForegroundWindow();
    uint pid;
    if (hwnd == IntPtr.Zero || GetWindowThreadProcessId(hwnd, out pid) == 0) return;
    using (var process = Process.GetProcessById((int)pid)) {
      if (!String.Equals(process.ProcessName, "EscapeFromTarkov", StringComparison.OrdinalIgnoreCase)) return;
    }
    if (Held(1) || Held(2) || Held(key) || Held(0x11) || Held(0x12) || Held(0x5b) || Held(0x5c)) return;
    // 不松开玩家自己按住的 Shift。合并成一次发送，避免助手中途退出留下按住的修饰键。
    var heldShift = Held(0x10);
    if (heldShift && !shift && (key >= 0xba || (key >= 0x30 && key <= 0x39))) return;
    var keys = shift && !heldShift
      ? new[] { Key(0xa0, false), Key(key, false), Key(key, true), Key(0xa0, true) }
      : new[] { Key(key, false), Key(key, true) };
    var at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    // 背包、搜刮和菜单都能在游戏前台显示鼠标。按键前重查，光标状态未知时也跳过本次。
    var cursor = new CURSORINFO { size = Marshal.SizeOf(typeof(CURSORINFO)) };
    if (Held(0x09) || Held(0x46) || Held(0x1b) || !GetCursorInfo(ref cursor) || cursor.flags != 0) return;
    if (GetForegroundWindow() != hwnd || DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() > expiresAt) return;
    if (SendInput((uint)keys.Length, keys, Marshal.SizeOf(typeof(INPUT))) == keys.Length)
      Console.WriteLine("sent " + at);
  }
}
'@
[Console]::WriteLine('ready')
while ($null -ne ($line = [Console]::ReadLine())) {
  $fields = $line.Split(' ')
  try { [SunMapScreenshot]::TryPress([byte]$fields[0], [long]$fields[1], ($fields[2] -eq '1')) } catch {}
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
    press(vk, expiresAt, shift) {
      if (!ready || closed) return false;
      ready = false;
      child.stdin.write(`${vk} ${expiresAt} ${shift ? 1 : 0}\n`);
      return true;
    },
    stop() { closed = true; child.kill(); },
  };
}

const SCREENSHOT_WRITE_MS = 8_000;
const MENU_TRANSITION_MS = 2_000;

function createScreenshotTrigger({ getContext, makeWorker = startKeyWorker, random = Math.random,
  now = Date.now, schedule = setTimeout, cancel = clearTimeout }) {
  let worker;
  let timer;
  let signature;
  let sent;
  let opening;
  let pauseUntil = -Infinity;
  // Tab、交互和退出菜单的按键可能比光标切换早几帧。仅推迟自动定位，不拦截游戏输入。
  function noteMenuKey(code, keys) {
    if (!signature || code == null || (code !== keys.Tab && code !== keys.F && code !== keys.Escape)) return;
    pauseUntil = now() + MENU_TRANSITION_MS;
  }
  function pausedAt(time) {
    return time < pauseUntil;
  }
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
    const key = screenshotKeys.lookup(context?.key);
    const next = key && JSON.stringify(context);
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
      if (!pausedAt(time) && JSON.stringify(getContext()) === next && (!sent || time - sent.at >= SCREENSHOT_WRITE_MS)
          && (!priority || (time <= priority.until && priority.pending()))) {
        // 只在助手尚未就绪时短暂等待。一旦交给前台检查，即使游戏失焦，也不再补按。
        if (worker?.press(key.vk, time + 350, key.shift) === false && priority && time + 150 <= priority.until) {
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
  return { sync, stop, takeAutomaticShot, resetTimer, prioritizeOpening, noteMenuKey, pausedAt };
}

// 匹配和退局事件可能被同局重连逻辑暂存。按键模拟不能等待下一条战局标识。
function leavesRaid(event, confirmedAt) {
  if (Number.isFinite(event.ts) && Number.isFinite(confirmedAt) && event.ts < confirmedAt) return false;
  return ['profile-selected', 'matching-start', 'matching-completed', 'transit', 'scene-preset'].includes(event.type);
}

module.exports = { leavesRaid, createScreenshotTrigger, screenshotInterval, virtualKey };
