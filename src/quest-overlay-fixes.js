'use strict';

// 旧网页补录对击杀、上交和放置一律填 1。只取带单位的明确数量，避免把宿舍号、口径、等级当成件数。
function overlayObjectiveCount(text) {
  const amount = /(?:^|[^\d.,，])([1-9]\d{0,2}(?:[,，]\d{3})+|[1-9]\d*)\s*(?:名|个|只|次|把|美元|卢布|欧元)\s*(?:而不死亡)?\s*$/.exec(text)
    || /(?:击杀|消灭)\s*([1-9]\d*)\s*(?:名|只)/.exec(text);
  if (!amount) return 1;
  const count = Number(amount[1].replace(/[,，]/g, ''));
  return Number.isSafeInteger(count) && count > 0 ? count : 1;
}

function overlayAnyMap(text) {
  return /^\s*在?任意地图/.test(text);
}

function correctQuestObjectives(task) {
  for (const o of task.objectives || []) {
    if (!o?.text) continue;
    if (task._eftarkov) {
      if (o.count === 1) o.count = overlayObjectiveCount(o.text);
      // 分阶段任务还包含指定地图的撤离、转移目标。它们的地图不能限制另一个任意图击杀目标。
      if (o.maps?.length && overlayAnyMap(o.text)) o.maps = [];
    }
    // 「成功的关键」第二本的取得和上交绑定相同任务道具，只有上交的中文序号重复。
    if (task.id === '5ae4498786f7744bde357695' && o.id === '5ae9c10686f774703201f146' &&
        o.item === '5ae9a4fc86f7746e381e1753' && o.text === '上交服装设计手册（一）') {
      o.text = '上交服装设计手册（二）';
    }
    // 「情报之源」的北方载具属于海岸线，灯塔对应另一项通往军事基地的路。
    if (task.id === '63966faeea19ac7ed845db2c' && o.id === '6a87327649a8cc114421ca8c' &&
        o.maps?.length === 1 && o.maps[0] === '5704e554d2720bac5b8b456e' &&
        o.text === '在灯塔幸存，并通过“通往北方的路”载具撤离点撤离') o.text = '在海岸线幸存，并通过“通往北方的路”载具撤离点撤离';
  }
}

module.exports = { overlayObjectiveCount, overlayAnyMap, correctQuestObjectives };
