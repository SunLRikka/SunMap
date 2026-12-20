'use strict';

const HOTKEY_SETTING_NAMES = Object.freeze([
  'ocrHotkey', 'miniHotkey', 'bigMapHotkey',
  'routeToggleHotkey', 'routeCompleteHotkey',
  'miniSizeUpHotkey', 'miniSizeDownHotkey',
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
  bigMapHotkey: 'F9',
});

function migrateMapHotkeys(settings) {
  if (settings.mapHotkeysMigrated) return;
  const oldDefaults = { routeToggleHotkey: 'Alt+R', routeCompleteHotkey: 'Alt+T', bigMapHotkey: 'F7' };
  for (const [key, previous] of Object.entries(oldDefaults)) {
    if (settings[key] === previous || (key === 'bigMapHotkey' && settings[key] === 'M' && !settings.bigMapHotkeyMigrated)) {
      settings[key] = MAP_HOTKEY_DEFAULTS[key];
    }
  }
  settings.mapHotkeysMigrated = true;
}

module.exports = { MAP_HOTKEY_DEFAULTS, migrateMapHotkeys, mergeHotkeyEnabled, isHotkeyEnabled, hotkeyEnabledPatch };
