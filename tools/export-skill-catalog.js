'use strict';
// 仅手动更新资料时读取一个目录页。正文、任务和设施均取自本机公开静态表，运行客户端无需联网。
const fs = require('node:fs');
const path = require('node:path');
const { wikiFetch } = require('./lib/wiki-fetch');
const { startingSkills, skills } = require('../renderer/common/progress-data');
const { tasks } = require('../data/quests-dump.json');
const { hideout } = require('../data/market-dump.json');
const source = 'https://www.eftarkov.com/skill';

function parseIndex(html) {
  const byName = new Map(startingSkills.map(id => [skills[id], id]));
  const entries = {};
  const links = new Set();
  for (const section of html.split(/<section\b/).slice(1)) {
    const category = section.match(/\bdata-skill-category="(physical|mental|practical|combat)"/)?.[1];
    if (!category) continue;
    for (const [tag] of section.matchAll(/<a\b[^>]*\bclass="skill-list-card"[^>]*>/g)) {
      const wikiId = tag.match(/href="\/skill\/([0-9a-f]{24})"/)?.[1];
      const [name, ...keywords] = (tag.match(/data-skill-name="([^"]+)"/)?.[1] || '').trim().split(/\s+/);
      const id = byName.get(name);
      if (!id || !wikiId || keywords.pop() !== wikiId || links.has(wikiId) || entries[id])
        throw Error('技能名称、ID 或链接异常，请核对目录 ' + name);
      entries[id] = { category, wikiId, keywords:keywords.join(' ') };
      links.add(wikiId);
    }
  }
  const missing = startingSkills.filter(id => !entries[id]);
  if (missing.length) throw Error('技能目录不完整，保留原快照。缺少 ' + missing.join('、'));
  return entries;
}

function enrich(entries, database) {
  const read = file => JSON.parse(fs.readFileSync(path.join(database, file), 'utf8'));
  const zh = read('locales/global/ch.json');
  const descriptions = new Map(Object.entries(zh).filter(([key]) => /Description$/i.test(key))
    .map(([key, text]) => [key.toLowerCase(), text]));
  for (const [id, entry] of Object.entries(entries)) {
    entry.description = descriptions.get(id.toLowerCase() + 'description')?.trim();
    if (!entry.description) throw Error('缺少技能说明 ' + id);
  }
  const quests = read('templates/quests.json');
  for (const task of tasks) {
    const quest = quests[task.id];
    if (!quest) continue;
    // 其他版本的任务目标可能改过。只有目标 ID 一致时才展示具体等级。
    for (const c of quest.conditions.AvailableForFinish || []) {
      if (c.conditionType !== 'Skill' || c.compareMethod !== '>=' || !entries[c.target] || !Number.isInteger(c.value)) continue;
      if (task.objectives.some(o => o.type === 'skill' && !o.optional && o.id === c.id))
        (entries[c.target].requirements ??= []).push({ taskId:task.id, level:c.value });
    }
    for (const r of quest.rewards.Success || []) {
      if (r.type !== 'Skill' || !entries[r.target] || r.isHidden || !(r.value > 0) || r.availableInGameEditions?.length) continue;
      if (r.gameMode?.length && !['regular','pve','pvp-season'].every(mode => r.gameMode.includes(mode))) continue;
      const rewards = entries[r.target].rewards ??= [];
      if (!rewards.includes(task.id)) rewards.push(task.id);
    }
  }
  const boosts = {};
  for (const area of read('hideout/areas.json')) {
    const module = hideout.modules.find(m => m.id === area._id)?.normalizedName;
    if (!module) continue;
    for (const [stage, row] of Object.entries(area.stages)) {
      for (const r of row.requirements) {
        if (r.type !== 'Skill' || !entries[r.skillName]) continue;
        (entries[r.skillName].facilities ??= []).push({ module, stage:Number(stage), level:r.skillLevel });
      }
      for (const b of row.bonuses) {
        if (b.type !== 'SkillGroupLevelingBoost') continue;
        const group = boosts[b.skillType.toLowerCase()] ??= [];
        // 易碎墙分阶段累积惩罚，拆除时抵消之前的减益，不能把末级的补偿当作额外增益。
        if (group.some(e => e.module === module)) continue;
        group.push({ module, stage:Number(stage), percent:b.value });
      }
    }
  }
  return { skillRecords:entries, skillBoosts:boosts };
}

async function exportSkills() {
  const response = await wikiFetch(source);
  if (!response.ok) throw Error('中文 Wiki 返回 ' + response.status);
  const catalog = enrich(parseIndex(await response.text()),
    path.resolve(process.argv[2] || path.join(__dirname, '../../SPT/SPT_Runtime/SPT_Data/database')));
  const code = '// 由 tools/export-skill-catalog.js 导出。分类和条目索引来自 ' + source + '，说明和关联数据来自 SPT。\n' +
    Object.entries(catalog).map(([name, data]) => 'export const ' + name + ' = ' + JSON.stringify(data, null, 2) + ';\n').join('');
  fs.writeFileSync(path.join(__dirname, '../renderer/common/skill-records.js'), code);
  console.log('已导出技能', Object.keys(catalog.skillRecords).length);
}
if (require.main === module) exportSkills().catch(e => { console.error(e.message); process.exitCode = 1; });
module.exports = { parseIndex };
