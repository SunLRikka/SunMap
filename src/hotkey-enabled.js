'use strict';

const HOTKEY_SETTING_NAMES = Object.freeze([
  'ocrHotkey', 'miniHotkey', 'bigMapHotkey',
  'routeToggleHotkey', 'routeCompleteHotkey', 'routeInspectHotkey', 'routeInactiveHotkey', 'routeExitOnlyHotkey',
  'miniSizeUpHotkey', 'miniSizeDownHotkey',
  'guideToggleHotkey', 'guidePresetHotkey',
]);

function mergeHotkeyEnabled(previous, patch) {
  const enabled = {};
  for (const key of HOTKEY_SETTING_NAMES) {
    const value = typeof patch?.[key] === 'boolean' ? patch[key] : previous?.[key];
    if (typeof value === 'boolean') enabled[key] = value;
  }
  return enabled;
}

function isHotkeyEnabled(settings, key) {
  const enabled = settings?.hotkeyEnabled?.[key];
  if (typeof enabled === 'boolean') return enabled;
  if (key === 'miniSizeUpHotkey' || key === 'miniSizeDownHotkey') return settings?.miniSizeHotkeys === true;
  return key !== 'bigMapHotkey';
}

function hotkeyEnabledPatch(configPatch, settings) {
  const enabled = configPatch?.hotkeyEnabled;
  if (typeof configPatch?.miniSizeHotkeys === 'boolean') {
    return { miniSizeUpHotkey: configPatch.miniSizeHotkeys, miniSizeDownHotkey: configPatch.miniSizeHotkeys, ...enabled };
  }
  if (typeof enabled?.miniSizeUpHotkey === 'boolean' || typeof enabled?.miniSizeDownHotkey === 'boolean') {
    // Snapshot the untouched slot before the UI's legacy master reflects this individual change.
    return {
      miniSizeUpHotkey: isHotkeyEnabled(settings, 'miniSizeUpHotkey'),
      miniSizeDownHotkey: isHotkeyEnabled(settings, 'miniSizeDownHotkey'),
      ...enabled,
    };
  }
  return enabled;
}

const MAP_HOTKEY_DEFAULTS = Object.freeze({
  routeToggleHotkey: 'F7',
  routeCompleteHotkey: 'F8',
  routeInspectHotkey: 'Shift+F8',
  routeExitOnlyHotkey: 'F9',
  routeInactiveHotkey: 'F10',
  bigMapHotkey: 'Shift+F10',
});

const GUIDE_HOTKEY_DEFAULTS = Object.freeze({ guideToggleHotkey: 'Shift+F5', guidePresetHotkey: 'Shift+F6' });

function migrateMapHotkeys(settings) {
  // 已启用的旧绑定优先。未启用的大地图移开，之后打开它也不会占用本局不参与。
  if (settings.bigMapHotkey === 'F10' && !isHotkeyEnabled(settings, 'bigMapHotkey')) {
    settings.bigMapHotkey = MAP_HOTKEY_DEFAULTS.bigMapHotkey;
  }
  for (const key of ['routeInspectHotkey', 'routeInactiveHotkey']) {
    const accel = MAP_HOTKEY_DEFAULTS[key];
    if (settings[key] !== accel || typeof settings.hotkeyEnabled?.[key] === 'boolean') continue;
    const { shortcutIdentity, keyFromCode } = require('./game-hotkey-gate');
    if (keyFromCode(settings.gameScreenshotKey) === accel || HOTKEY_SETTING_NAMES.some(k =>
      k !== key && isHotkeyEnabled(settings, k) && shortcutIdentity(settings[k]) === accel)) {
      settings.hotkeyEnabled = { ...settings.hotkeyEnabled, [key]: false };
    }
  }
  for (const [key, accel] of Object.entries(GUIDE_HOTKEY_DEFAULTS)) {
    if (settings[key] !== accel || typeof settings.hotkeyEnabled?.[key] === 'boolean') continue;
    const { shortcutIdentity } = require('./game-hotkey-gate');
    if (HOTKEY_SETTING_NAMES.some(k => k !== key && isHotkeyEnabled(settings, k) && shortcutIdentity(settings[k]) === shortcutIdentity(accel))) {
      settings.hotkeyEnabled = { ...settings.hotkeyEnabled, [key]: false };
    }
  }
  if (!settings.routeExitOnlyMigrated) {
    // 大地图原来默认关闭。已经用上 F9 的玩家保留原绑定，不让新快捷键抢占。
    if (settings.bigMapHotkey === 'F9' && !isHotkeyEnabled(settings, 'bigMapHotkey')) {
      settings.bigMapHotkey = MAP_HOTKEY_DEFAULTS.bigMapHotkey;
    }
    const { shortcutIdentity, keyFromCode } = require('./game-hotkey-gate');
    const taken = keyFromCode(settings.gameScreenshotKey) === 'F9' ||
      HOTKEY_SETTING_NAMES.some(name => name !== 'routeExitOnlyHotkey' &&
        isHotkeyEnabled(settings, name) && shortcutIdentity(settings[name]) === 'F9');
    if (taken && settings.routeExitOnlyHotkey === 'F9') {
      settings.hotkeyEnabled = { ...settings.hotkeyEnabled, routeExitOnlyHotkey: false };
    }
    settings.routeExitOnlyMigrated = true;
  }
  if (settings.mapHotkeysMigrated) return;
  const oldDefaults = { routeToggleHotkey: 'Alt+R', routeCompleteHotkey: 'Alt+T', bigMapHotkey: 'F7' };
  for (const [key, previous] of Object.entries(oldDefaults)) {
    if (settings[key] === previous || (key === 'bigMapHotkey' && settings[key] === 'M' && !settings.bigMapHotkeyMigrated)) {
      settings[key] = MAP_HOTKEY_DEFAULTS[key];
    }
  }
  settings.mapHotkeysMigrated = true;
}

// 先检查整份候选配置，失败时旧绑定和磁盘设置均不动。
function validateHotkeyPatch(settings, patch, slots) {
  if (!patch || !('hotkeyEnabled' in patch || 'miniSizeHotkeys' in patch || 'gameScreenshotKey' in patch ||
      HOTKEY_SETTING_NAMES.some(name => Object.hasOwn(patch, name)))) return;
  const { shortcutIdentity, keyFromCode } = require('./game-hotkey-gate');
  const enabled = hotkeyEnabledPatch(patch, settings);
  const next = { ...settings, ...patch, hotkeyEnabled: mergeHotkeyEnabled(settings.hotkeyEnabled, enabled) };
  const occupied = new Map();
  if (next.miniSpawnGuide) {
    for (const [key, binding] of Object.entries(require('../renderer/common/guide-hotkeys'))) {
      occupied.set(key, { label: binding.label, changed: false });
    }
  }
  const shot = keyFromCode(next.gameScreenshotKey);
  if (shot && occupied.has(shot) && 'gameScreenshotKey' in patch) {
    throw new Error('快捷键冲突：' + shot + ' 已用于「' + occupied.get(shot).label + '」，请换键或关闭雷达刷点提醒。');
  }
  if (shot) occupied.set(shot, { label: '游戏截图', changed: 'gameScreenshotKey' in patch });
  for (const name of HOTKEY_SETTING_NAMES) {
    const key = shortcutIdentity(next[name]);
    const label = slots[name]?.label || name;
    const changed = Object.hasOwn(patch, name) || enabled?.[name] === true;
    if (!key && changed) throw new Error(label + '的按键无效，请点击捕获后按下组合键');
    if (!key || !isHotkeyEnabled(next, name)) continue;
    const other = occupied.get(key);
    if (other && (changed || other.changed)) throw new Error('快捷键冲突：' + key + ' 同时用于「' + other.label + '」和「' + label + '」，请换键或先停用其中一项。');
    occupied.set(key, { label, changed });
  }
}

module.exports = { GUIDE_HOTKEY_DEFAULTS, validateHotkeyPatch, MAP_HOTKEY_DEFAULTS, migrateMapHotkeys, mergeHotkeyEnabled, isHotkeyEnabled, hotkeyEnabledPatch };
