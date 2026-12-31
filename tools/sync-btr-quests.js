'use strict';

// node tools/sync-btr-quests.js <SPT_Data/database> [--check]
// 中文 Wiki 补录保留坐标和原目标 ID。只接入同 ID、同商人的公开支线，内部剧情标志不产生可勾选任务。
const fs = require('node:fs');
const path = require('node:path');
const data = path.join(__dirname, '../data');
function syncBtrQuests(dump, overlay, guides, quests, en) {
  const driver = dump.traders.find(t => t.slug === 'btr-driver');
  if (!driver) throw Error('未找到 BTR 司机');
  const tasks = [...dump.tasks, ...overlay.tasks];
  const ids = new Set(tasks.map(t=>t.id));
  const applied = [];
  for (const task of overlay.tasks) {
    const { id } = task;
    const template = quests[id], guide = guides[id];
    if (template?.traderId !== driver.id || template.isStoryQuest || !guide) continue;
    if (guide.trader?.replace(/\s/g,'') !== driver.name.replace(/\s/g,'') ||
      dump.maps[template.location]?.name !== guide.map || guide.id !== id) {
      throw Error('任务的商人或地点不一致，需核对 ' + id);
    }
    const { AvailableForStart:start, AvailableForFinish:finish } = template.conditions;
    const maps = [template.location];
    const requires = new Set(task.requires);
    for (const c of start) {
      if (c.conditionType === 'Quest' && c.status?.length === 1 && c.status[0] === 4 && ids.has(c.target)
          && !quests[c.target]?.isStoryQuest) requires.add(c.target);
    }
    const objectives = {};
    const kills = finish.filter(c => c.counter?.conditions.some(p=>p.conditionType==='Kills'));
    const prior = overlay.patches?.[id] || {};
    for (const o of task.objectives) {
      if (/^和 BTR 司机|^返回 BTR 司机/.test(o.text)) objectives[o.id] = { type:'dialogue', maps };
      if (/消灭|击杀/.test(o.text) && kills.length === 1) {
        if (!Number.isSafeInteger(kills[0].value) || !o.text.includes(String(kills[0].value)))
          throw Error('击杀数量与 Wiki 目标不一致 ' + id);
        objectives[o.id] = { type:'shoot', maps, count:kills[0].value };
      }
    }
    overlay.patches ||= {};
    overlay.patches[id] = { ...prior, _note:'中文 Wiki 任务详情与 SPT 任务模板交叉核对',
      trader: driver.id, nameEn: en[template.name] || task.nameEn, maps, requires:[...requires],
      objectives:{...prior.objectives, ...objectives} };
    applied.push(task.name);
  }
  return applied;
}

if (require.main === module) {
  const db = path.resolve(process.argv[2]);
  const file = path.join(data,'quests-overlay.json');
  const original = fs.readFileSync(file,'utf8');
  const overlay = JSON.parse(original);
  const applied = syncBtrQuests(require('../data/quests-dump.json'), overlay, require('../data/task-guides.json').guides,
    require(path.join(db,'templates/quests.json')), require(path.join(db,'locales/global/en.json')));
  if (!applied.length) throw Error('没有匹配的司机补录任务');
  const next = JSON.stringify(overlay,null,1) + '\n';
  if (original !== next) {
    if (process.argv.includes('--check')) throw Error('BTR 补录数据需要更新');
    fs.writeFileSync(file, next);
  }
  console.log('已核对', applied.join('、'));
}
module.exports = { syncBtrQuests };
