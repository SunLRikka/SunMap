'use strict';
// node tools/audit-quest-spots.js [刷新包目录]，只读本地快照。按渲染层的加载顺序复现刷点和攻略编号。
const fs = require('node:fs');
const path = require('node:path');
const { applyQuestsOverlay } = require('../src/quests-data');
const { normalizeQuestMaps, questObjectiveModel } = require('../renderer/common/phase6-map-ui.js');
const { applyTaskWikiData } = require('../renderer/common/task-wiki-data.js');
const { orderGuideSpots, indexGuidePoints } = require('../renderer/common/quest-guide-points.js');
const { guideSpawnImages } = require('../renderer/common/nearby-spawn.js');
const { taskBriefGuide } = require('../renderer/common/quest-briefs.js');
const data = path.resolve(__dirname, '../data');

function indexedShots(html, task) {
  const children = [...html.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)].map(([, body]) => {
    const anchor = body.match(/<a\b([^>]*)>(.*?)<\/a>/s);
    const link = anchor && { textContent:anchor[2].replace(/<[^>]+>/g, ''),
      getAttribute(key) { return anchor[1].match(new RegExp(key + '="([^"]+)"'))?.[1]; } };
    const image = body.match(/data-shot="([\w-]+)"/);
    return { querySelector: selector => selector === 'img[data-shot]' ? image && {getAttribute: () => image[1]} :
        link?.getAttribute('data-map') && link,
      textContent:body.replace(/<[^>]+>/g, ''), shots:[...body.matchAll(/data-shot="([\w-]+)"/g)].map(m => m[1]) };
  });
  const out = new Map();
  for (const [block, { point }] of indexGuidePoints({ children }, questObjectiveModel(task))) {
    if (!out.has(point)) out.set(point, []);
    out.get(point).push(...block.shots);
  }
  return out;
}

function auditQuestSpots(dir = data) {
  const dump = JSON.parse(fs.readFileSync(path.resolve(dir, 'quests-dump.json'), 'utf8'));
  const { guides } = require('../data/task-guides.json');
  applyQuestsOverlay(dump, data);
  applyTaskWikiData(dump, require('../data/task-spawn-images.json'));
  normalizeQuestMaps(dump, require('../data/maps-dump.json').maps.map(m => m.detail));
  orderGuideSpots(dump.tasks, guides);
  const rows = [];
  for (const task of dump.tasks) {
    if (!task.objectives?.some(o => o.spots?.length)) continue;
    const html = (guides[task.id] || taskBriefGuide(task))?.guideHtml || '';
    const indexed = indexedShots(html, task);
    for (const o of task.objectives) for (const map of new Set(o.spots?.map(p => p.map))) {
      const group = o.spots.filter(p => p.map === map);
      for (const [index, p] of group.entries()) {
        const direct = p.imageUrls?.length ? p.imageUrls : p.imageUrl ? [p.imageUrl] : [];
        const images = direct.length ? direct : guideSpawnImages(html, map, o.text, index + 1, group.length, p.markerId, task);
        const ids = images.map(src => path.basename(src, '.webp'));
        const card = indexed.get(p) || [];
        const status = direct.length ? 'direct' : images.length ? 'guide' : card.length ? 'cardOnly'
          : html.includes('data-shot=') ? 'unmatched' : 'noPhotos';
        rows.push({ task:task.id, name:task.name, objective:o.id, type:o.type, map, ordinal:index + 1, count:group.length,
          xyz:[p.x,p.y,p.z], marker:p.markerId, status, ids, card,
          differs:!!(card.length && ids.length && !ids.some(id => card.includes(id))) });
      }
    }
  }
  const summary = subset => ({ tasks:new Set(subset.map(r => r.task)).size,
    objectives:new Set(subset.map(r => r.objective)).size, points:subset.length,
    covered:subset.filter(r => r.ids.length).length, differs:subset.filter(r => r.differs).length,
    byStatus:Object.fromEntries(Object.entries(Object.groupBy(subset, r => r.status)).map(([k, v]) => [k, v.length])) });
  return { all:summary(rows), multi:summary(rows.filter(r => r.count > 1)), single:summary(rows.filter(r => r.count === 1)), rows };
}

if (require.main === module) console.log(JSON.stringify(auditQuestSpots(process.argv[2]), null, 2));
module.exports = { auditQuestSpots };
