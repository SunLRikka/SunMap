
'use strict';
// 只获取缺口的候选资料，供维护者核对后随版本发布。离线客户端不会访问 Wiki。
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { parseTask } = require('./fetch-task-guides');

function targets() {
  const { dinner } = require('../data/holiday-2026.json');
  const { tasks } = require('../data/task-briefs.json');
  return [...Object.entries(tasks).map(([id, t]) => ({ id, name: t.original, updated: t.updatedAt })),
    { id: dinner.id, name: 'Christmas Dinner' }];
}

function extract(lang, html, task) {
  if (lang === 'zh') {
    if (!html.includes('task-detail-main')) return null;
    const g = parseTask(html, task.id);
    if (!g.name || !g.sections.some(s => s.title === '任务目标')) return null;
    return { name: g.name, updatedAt: g.updatedAt, changed: !task.updated || task.updated !== g.updatedAt,
      objectives: g.sections.find(s => s.title === '任务目标').text, hints: g.hints,
      guide: g.guideText, images: g.shots, items: g.itemRequirements };
  }
  const plain = value => String(value).replace(/<[^>]*>/g, ' ').replace(/&(?:#39|#039|apos);/g, "'")
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const title = plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '');
  if (title.toLowerCase() !== task.name.toLowerCase()) return null;
  const result = { name: title };
  for (const block of html.split(/<h2\b[^>]*>/i).slice(1)) {
    const [heading, body] = block.split(/<\/h2>/i);
    const key = plain(heading).replace(/\[?\s*edit(?: source)?\s*\]?/gi, '').trim().toLowerCase();
    if (body && ['objectives', 'requirements', 'rewards'].includes(key)) {
      result[key] = [...body.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m => plain(m[1])).filter(Boolean);
    }
  }
  return result.objectives?.length ? result : null;
}

const { wikiFetch } = require('./lib/wiki-fetch');
function requestPage(url, options) {
  return new URL(url).hostname === 'www.eftarkov.com' ? wikiFetch(url, options) : fetch(url, options);
}

async function check(tasks, request = requestPage, wait = sleep) {
  const stopped = new Set();
  const results = [];
  // 定时巡检轮换抽样，避免反复请求列表头。每站每轮最多两页。
  for (const task of tasks.slice(0, 2)) {
    const urls = { zh: 'https://www.eftarkov.com/task/' + task.id,
      en: 'https://escapefromtarkov.fandom.com/wiki/' + encodeURIComponent(task.name.replaceAll(' ', '_')) };
    for (const [lang, url] of Object.entries(urls)) {
      if (stopped.has(lang)) continue;
      if (results.length) await wait(30000);
      const row = { id: task.id, lang, url };
      results.push(row);
      try {
        const res = await request(url, { redirect: 'manual', signal: AbortSignal.timeout(20000),
          headers: { 'User-Agent': 'SunMap wiki check (+https://github.com/SunLRikka/SunMap)' } });
        row.status = res.status;
        if (res.status === 200) {
          const html = await res.text();
          if (/overload\s+limit/i.test(html)) {
            stopped.add(lang);
            row.note = '站点限流，已停止';
            continue;
          }
          row.content = extract(lang, html, task);
          if (!row.content) row.note = '未找到可核实的目标';
        } else {
          await res.body?.cancel();
          if (res.status >= 500 || [401, 403, 429].includes(res.status)) stopped.add(lang);
        }
      } catch (error) {
        stopped.add(lang);
        row.note = error.message;
      }
    }
  }
  return results;
}

function batch(tasks, now = new Date()) {
  // 周二、周五各一批，按 UTC 周次连续轮换。
  const week = Math.floor((now.getTime() - Date.UTC(2026, 0, 5)) / (7 * 86400000));
  const start = (week * 4 + ([5,6,0].includes(now.getUTCDay()) ? 2 : 0)) % tasks.length;
  return tasks.slice(start).concat(tasks.slice(0, start)).slice(0, 2);
}
if (require.main === module) check(batch(targets())).then(results => {
  const out = path.resolve(__dirname, '../output/wiki-check');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'tasks.json'), JSON.stringify(results, null, 2));
  for (const r of results) console.log(r.lang, r.id, r.status || r.note, r.content?.name || '无新资料', r.content?.changed ? '待核对' : '');
}).catch(e => { console.error(e); process.exitCode = 1; });

module.exports = { targets, extract, check, batch };
