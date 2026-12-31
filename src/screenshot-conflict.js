'use strict';

const { execFile } = require('node:child_process');
const { lookup } = require('../renderer/common/screenshot-keys');
const { validateHotkeyPatch } = require('./hotkey-enabled');

// Electron 无法按原始虚拟键码核对 PrintScreen 和全部标点。只在主动检查时使用独立线程短暂试注册。
// 不监听输入，释放后复核。即使超时中断，子进程退出也会回收线程注册。
function probeWindows(binding) {
  if (process.platform !== 'win32') return Promise.resolve('unknown');
  const command = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace SunMap -Name Keys -MemberDefinition '
[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError=true)]
public static extern bool RegisterHotKey(System.IntPtr hwnd, int id, uint mods, uint key);
[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError=true)]
public static extern bool UnregisterHotKey(System.IntPtr hwnd, int id);
public static string Probe(uint mods, uint key) {
    // 返回 PowerShell 前立即取错码，避免中间的托管调用覆盖线程的 last error。
    if (!RegisterHotKey(System.IntPtr.Zero, 1, mods, key)) {
        return System.Runtime.InteropServices.Marshal.GetLastWin32Error() == 1409 ? "busy" : "unknown";
    }
    try {
        return "free";
    } finally {
        bool released = UnregisterHotKey(System.IntPtr.Zero, 1);
        if (!released || UnregisterHotKey(System.IntPtr.Zero, 1)) {
            throw new System.InvalidOperationException("Cannot confirm hotkey release");
        }
    }
}'
[SunMap.Keys]::Probe(${binding.shift ? 4 : 0}, ${binding.vk})
`;
  return new Promise(resolve => execFile('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command,'utf16le').toString('base64')], { windowsHide:true, timeout:6000 },
    (err,out) => resolve(err ? 'unknown' : out.trim())));
}

async function checkScreenshotConflict(code, settings, slots, probe = probeWindows) {
  const key = lookup(code);
  if (!key) return { state:'invalid', message:'请先捕获游戏截图键。' };
  try {
    validateHotkeyPatch(settings, { gameScreenshotKey:key.code }, slots);
  } catch (e) {
    return { state:'conflict', message:e.message };
  }
  const state = await probe(key).catch(() => 'unknown');
  if (state === 'busy') return { state, message:key.label + ' 已被系统或其他程序注册。请检查截图工具或录屏软件的快捷键。' };
  if (state === 'free') return { state, message:key.label + ' 未发现全局热键冲突。仍需与游戏内截图键一致。' };
  return { state:'unknown', message:key.label + ' 未与地图快捷键冲突，无法确认系统占用。' };
}

module.exports = { checkScreenshotConflict };
