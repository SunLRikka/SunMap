'use strict';

// 读档和 config:set 共用这道迁移，旧版窗口发来的补丁也不能把废弃项写回去。
// hotkeyEnabled 的子项由 mergeHotkeyEnabled 按现行快捷键白名单处理。
function stripRetiredSettings(source) {
  const settings = { ...source };
  for (const key of ['autoShot', 'autoShotHotkey', 'fitnessMacroEnabled', 'fitnessMacroHotkey', 'fitnessMacroDelays']) {
    delete settings[key];
  }
  // 旧档和 IPC 也可能绕过数字框。增量补丁缺少的字段不能回写默认值。
  for (const [key, min, max, fallback] of [
    ...['', 'B'].flatMap(suffix => [
      ['miniGuideSize' + suffix, 40, 65535, suffix ? 10000 : 180],
      ['nearbyGuideSize' + suffix, 200, 65535, suffix ? 1440 : 560],
      ...['miniGuideX', 'miniGuideY', 'nearbyGuideX', 'nearbyGuideY'].map(key => [key + suffix, -65535, 65535, 0]),
    ]),
    ['miniSpawnRadius', 15, 150, 50],
    ['miniGuideOpacity', 20, 100, 80],
    ['keyHighlightSec', 1, 60, 12],
    ['raidShotWindowSec', 1, 10, 5],
  ]) {
    if (!Object.hasOwn(settings, key)) continue;
    const n = settings[key];
    settings[key] = Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  }
  if (Object.hasOwn(settings, 'miniGuidePosition') &&
      !['top', 'bottom', 'left', 'right', 'center'].includes(settings.miniGuidePosition)) settings.miniGuidePosition = 'center';
  if (Object.hasOwn(settings, 'nearbyGuidePosition') &&
      !['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].includes(settings.nearbyGuidePosition)) settings.nearbyGuidePosition = 'bottom-right';
  for (const key of ['miniGuidePositionB', 'nearbyGuidePositionB']) {
    const positions = key.startsWith('mini') ? ['top', 'bottom', 'left', 'right'] : ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    if (Object.hasOwn(settings, key) && !positions.includes(settings[key])) settings[key] = 'center';
  }
  return settings;
}

module.exports = { stripRetiredSettings };
