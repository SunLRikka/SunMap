'use strict';

// 离线汇总。可传入本地任务模板和缓存的 Wiki 详情 HTML，不在这里发起请求。
// node tools/quest-squad.js --templates=.../templates/quests.json .../task-*.html
const fs = require('node:fs');
const path = require('node:path');
const snapshot = path.resolve(__dirname, '../data/quest-squad.json');

// 整页 CSS 也写有 task-team-shared-icon。只识别目标行内实际渲染的标记，
// 而且要在攻略清洗掉 class、aria-label 等属性之前读取。
function wikiObjectives(html) {
  const rows = [];
  for (const [, li] of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    if (!/class="[^"]*\btask-objective-index\b/.test(li)) continue;
    const body = li.match(/<div class="flex-1">\s*<div>([\s\S]*?)<\/div>/)?.[1];
    if (!body) return null;
    rows.push({
      text: body.replace(/<[^>]*>/g, '').trim(),
      shared: /<[^>]+(?:class="[^"]*\btask-team-shared-icon\b|(?:data-team-tooltip|aria-label)="该项任务进度将由所有小队成员共享")/.test(body),
    });
  }
  // 旧版页面没有小队图标功能，缺少图标不能作为否定证据。
  return rows.length && (rows.some(row => row.shared) || html.includes('.task-team-shared-icon')) ? rows : null;
}

function wikiSharedIds(task, rows) {
  if (!rows?.length) return null;
  const norm = text => String(text).replace(/\s+/g, '').replace(/\d+(名|个|只|次)$/, '');
  const ids = new Set();
  for (const row of rows.filter(r => r.shared)) {
    let matches = task.objectives.filter(o => norm(o.text) === norm(row.text));
    // 补录任务可能已润色译名。仅当击杀类型和数量能唯一确定目标时才回填，不能按行号套用。
    if (!matches.length && /击杀|消灭/.test(row.text)) {
      const count = Number(row.text.match(/(\d+)\s*(?:名|只|次)/)?.[1]);
      matches = task.objectives.filter(o => o.type === 'shoot' && o.count === count);
    }
    if (matches.length !== 1 || ids.has(matches[0].id)) return null;
    ids.add(matches[0].id);
  }
  return [...ids].sort();
}

function templateProgress(task, template) {
  const counters = (template?.conditions?.AvailableForFinish || []).filter(o => o.conditionType === 'CounterCreator');
  const isKill = k => k.counter?.conditions?.some(c => c.conditionType === 'Kills');
  const shared = [], unknown = [];
  for (const o of task.objectives.filter(o => o.type === 'shoot')) {
    let matches = counters.filter(k => k.id === o.id);
    // 中文 Wiki 补录使用「任务 ID-序号」。只有同一任务内唯一的同数量目标才可对齐。
    if (!matches.length && o.id.startsWith(task.id + '-') &&
        task.objectives.filter(a => a.type === 'shoot' && a.count === o.count).length === 1) {
      matches = counters.filter(k => isKill(k) && k.value === o.count);
    }
    const match = matches.length === 1 ? matches[0] : null;
    // 「大都会之谜」复用了 50 杀的旧 ID，但新版 10 杀已取消共享。数量不符时留待核对。
    if (match?.value === o.count && match?.isNotGroupProgress === true) continue;
    if (match?.value === o.count && match?.isNotGroupProgress === false && isKill(match)) shared.push(o.id);
    else unknown.push(o.id);
  }
  return { shared: shared.sort(), unknown };
}

function updateSquad(tasks, pages, templates) {
  const index = JSON.parse(fs.readFileSync(snapshot, 'utf8'));
  const gaps = [];
  if (templates) index.templates = {};
  for (const task of tasks) {
    if (pages.has(task.id)) {
      const shared = wikiSharedIds(task, pages.get(task.id));
      if (shared) index.wiki[task.id] = shared;
      else if (pages.get(task.id)) console.warn('[共享] 目标无法唯一匹配，保留原记录', task.id);
    }
    if (index.wiki[task.id]) {
      delete index.templates[task.id];
    } else if (templates) {
      const { shared, unknown } = templateProgress(task, templates[task.id]);
      if (shared.length) index.templates[task.id] = shared;
      if (unknown.length) gaps.push({ id: task.id, name: task.name, objectives: unknown });
    }
  }
  if (templates && !Object.keys(index.templates).length) throw Error('没有匹配到共享目标，保留原快照');
  const sorted = obj => Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
  for (const key of ['wiki', 'templates']) index[key] = sorted(index[key]);
  // 每行一条任务，复核时可以直接按 ID 看差异。
  const json = JSON.stringify(index, null, 2).replace(/\[\n      [^\]]+\]/g, array => JSON.stringify(JSON.parse(array)));
  fs.writeFileSync(snapshot, json + '\n');
  return gaps;
}

if (require.main === module) {
  const { tasks } = require('../src/quests-data').load(path.resolve(__dirname, '../data/quests-dump.json'));
  const pages = new Map();
  let templates;
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--templates=')) {
      templates = JSON.parse(fs.readFileSync(arg.slice('--templates='.length), 'utf8'));
      continue;
    }
    const html = fs.readFileSync(arg, 'utf8');
    const id = html.match(/id="task-complete-btn"\s+data-task-id="([a-f0-9]{24})"/)?.[1];
    if (id) pages.set(id, wikiObjectives(html));
  }
  const gaps = updateSquad(tasks, pages, templates);
  if (templates) {
    const out = path.resolve(__dirname, '../output/quest-squad');
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'gaps.json'), JSON.stringify(gaps, null, 2) + '\n');
    console.log('已检查 %d 条任务，%d 条仍有目标缺少共享依据', tasks.length, gaps.length);
  }
}

module.exports = { wikiObjectives, wikiSharedIds, templateProgress, updateSquad };
