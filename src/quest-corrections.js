'use strict';

// 游戏和中文 Wiki 的「卫生标准」已包含上交、藏匿和可选探索。
// 旧库仍另发一次上交任务。只排除这个旧 ID，不能按「- 2」合并其他任务，也不改玩家存档。
const retiredSanitary = '596a204686f774576d4c95de';
const gasAnalyzer = '590a3efd86f77437d351a25b';

function currentQuest(task) {
  return task?.id !== retiredSanitary;
}

// 「同事」的同局限制只写在中文 Wiki 攻略中。其余以明确标注同场的目标为准，
// 不能把普通的“幸存撤离”或允许跨局的“一命完成”一概当作换局重置。
function sameRaidRule(task) {
  const colleagues = task.id === '5edab736cc183c769d778bc2';
  const goals = (task.objectives || []).filter(o => !o.optional && o.id);
  if (!goals.length || (!colleagues && !goals.some(o =>
    /单局内|同场战局|单场战局|单次战局|同一场战斗中完成/.test(o.text)))) return null;
  const transfer = goals.some(o => /使用转移功能/.test(o.text));
  const exit = goals.find(o => (o.type === 'extract' && !/转移/.test(o.text)) || /撤离点离开实验室/.test(o.text));
  let hint = '同一局内完成所有必选目标，未完成的进度换局重置。';
  if (colleagues) hint = '同一局内到齐疗养院、码头和别墅，顺序不限，最后须幸存撤离。';
  else if (task.id === '66aa58245ab22944110db6e9') hint = '同一局内侦察并转移到塔科夫街区，再从街区幸存撤离或继续转移。';
  else if (transfer) hint = '同一局内按任务要求转移，过图保留进度，重新开局后重置未完成的进度。';
  else if (exit) hint = '同一局内完成必选目标后，按要求撤离。未完成的进度换局重置。';
  return { transfer, exitId: exit?.id, hint };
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

module.exports = { currentQuest, correctTaskNeeds, sameRaidRule };
