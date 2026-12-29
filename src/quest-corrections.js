'use strict';

// 游戏和中文 Wiki 的「卫生标准」已包含上交、藏匿和可选探索。
// 旧库仍另发一次上交任务。只排除这个旧 ID，不能按「- 2」合并其他任务，也不改玩家存档。
const retiredSanitary = '596a204686f774576d4c95de';
const gasAnalyzer = '590a3efd86f77437d351a25b';

function currentQuest(task) {
  return task?.id !== retiredSanitary;
}

function correctTaskNeeds(dump) {
  for (const mode of Object.values(dump.modes || {})) {
    const rows = mode[gasAnalyzer];
    if (!Array.isArray(rows)) continue;
    // 旧物品需求只有商人和任务名。带 ID 的新记录以 ID 为准。
    mode[gasAnalyzer] = rows.filter(row => row.questId ? row.questId !== retiredSanitary :
      !(row.traderName === 'Therapist' && /^卫生标准\s*[-－–—]\s*2$/.test(row.name)));
  }
  return dump;
}

module.exports = { currentQuest, correctTaskNeeds };
