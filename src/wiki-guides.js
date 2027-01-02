'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { alignKeyGuide } = require('./key-guides');
const { alignCameraGuide } = require('./camera-guides');
const { validPoint } = require('./wiki-guide-schema');
const { prepareSwitches, attachSwitchGuide } = require('./map-switches');
const { combinedTitle, isSpawnTitle } = require('./key-spawns');

const normalize = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s·-]/g, '');
// 部分别名只在这一张图上等价。仍须距离交叉验证，不能只凭最近的点绑定。
const exitName = s => normalize(s).replace('合作撤离点', '合作撤离').replace('检查点', '检查站')
  .replace('走私者的地堡', '走私者地堡').replace('医疗区电梯', '医疗电梯').replace('仓库密闭门', '库房密闭门')
  .replace('zb1013', 'zb013').replace(/\?$/, '');
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function withWikiSource(guide, mapId) {
  const id = /^[a-f0-9]{24}$/i;
  if (guide.wikiZh || !id.test(mapId)) return guide;
  const seasonal = guide.modeMasks?.[guide.faction] === 4;
  const marker = id.test(guide.id) ? (seasonal ? '?mode=season&marker=' : '?marker=') + guide.id : '';
  return { ...guide, wikiZh: 'https://www.eftarkov.com/map/' + mapId + marker };
}

// Keep the game geometry, conditions, switches and extract IDs. Only attach an
// illustrated guide when we can distinguish it from adjacent exits on this map.
function attachMapGuides(detail, guides) {
  if (!detail) return;
  prepareSwitches(detail);
  if (!Array.isArray(guides)) return;
  const loose = new Map((detail.lootLoose || []).map(m => [m.id, m]));
  const locks = new Map();
  for (const lock of detail.locks || []) {
    if (!lock.key?.id || !lock.position) continue;
    if (!locks.has(lock.key.id)) locks.set(lock.key.id, []);
    locks.get(lock.key.id).push(lock);
  }
  const exits = [...(detail.extracts || []), ...(detail.transits || [])].filter(e => e.position);
  detail.wikiGuides = [];
  for (const guide of guides) {
    if (!validPoint(guide)) continue;
    const g = guide.kind === 'key' ? alignKeyGuide(withWikiSource(guide, detail.id), detail.id)
      : alignCameraGuide(withWikiSource(guide, detail.id), detail.id);
    if (attachSwitchGuide(detail, g)) continue;
    // 中文 Wiki 把门和钥匙刷新点放在同一页。门图按钥匙 ID 和近邻配对，保留游戏门坐标。
    const mixed = combinedTitle(g.name);
    if ((g.kind === 'other' || mixed) && !isSpawnTitle(g.name)) {
      const candidates = (g.items || []).flatMap(item => locks.get(item.id) || [])
        .filter(l => distance(l.position, g.position) <= 5 && Math.abs(l.position.y - g.position.y) <= 2.6)
        .sort((a, b) => distance(a.position, g.position) - distance(b.position, g.position));
      const lock = candidates[0];
      if (lock && (!lock.wikiDetails || distance(lock.position, g.position) < distance(lock.position, lock.wikiDetails.position))) {
        lock.wikiDetails = { ...g, kind: 'lock' };
      }
      if (mixed || lock) {
        const old = loose.get('wiki:' + g.id);
        if (old) old.wikiKind = 'lock';
        continue;
      }
    }
    if (g.kind === 'extract') {
      // 海岸线的 UN 检查站共用游戏坐标，Wiki 却给两方各标了一张不同的图。
      // Klimov 大街的攻略钉在发射信号弹的位置，长条形撤离区应同时核对边界。
      const candidates = exits.filter(e => (distance(e.position, g.position) < 70 ||
        e.outline?.some(point => distance(point, g.position) < 70)) &&
        (!g.faction || g.faction === 'shared' || e.faction === g.faction || e.faction === 'shared') &&
        [e.name || e.description, ...(e.aliases || [])].some(name => exitName(name) === exitName(g.name)));
      if (candidates.length) {
        for (const e of candidates) {
          if (!e.wikiDetails || distance(e.position, g.position) < distance(e.position, e.wikiDetails.position)) {
            e.wikiDetails = g;
            const names = [...Object.values(g.sideNames || {}), ...Object.values(g.seasonNames || {})];
            if (names.length) e.aliases = [...new Set([...(e.aliases || []), ...names])];
          }
        }
        continue;
      }
      // 独立赛季出口只有经离线校准的 Wiki 点位，没有游戏触发区轮廓。
      if (g.modeMasks?.[g.faction] === 4 && g.faction) {
        (detail.extracts ??= []).push({ id: 'wiki:' + g.id, name: g.name, faction: g.faction,
          position: g.position, wikiFloorLayer: g.wikiFloorLayer, wikiDetails: g });
        continue;
      }
    }
    const id = `wiki:${g.id}`;
    const old = loose.get(id);
    if (old || g.kind === 'key' || g.kind === 'doll') {
      const item = old || { id, source: 'eftarkov.com', name: g.name };
      Object.assign(item, { position: g.position, wikiFloorLayer: g.wikiFloorLayer, wikiKind: g.kind,
        items: g.items?.length ? g.items : item.items, wikiDetails: { ...item.wikiDetails, ...g } });
      if (g.wikiHeightEstimated === false) item.wikiHeightEstimated = false;
      if (!old) (detail.lootLoose ??= []).push(item);
      continue;
    }
    detail.wikiGuides.push(g);
  }
}

function loadGuides(maps, dataRoot) {
  const file = path.join(dataRoot, 'wiki-guides.json');
  if (!fs.existsSync(file)) return;
  const { maps: guides } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bossFile = path.join(dataRoot, 'wiki-boss-ranges.json');
  const bossRanges = fs.existsSync(bossFile) ? JSON.parse(fs.readFileSync(bossFile, 'utf8')).maps : {};
  for (const { detail } of maps) {
    if (!detail) continue;
    const ranges = (bossRanges[detail.id] || []).filter(guide => validPoint(guide) && guide.bossKeys?.length)
      .map(guide => withWikiSource(guide, detail.id));
    const ids = new Set(ranges.map(guide => guide.id));
    attachMapGuides(detail, guides?.[detail.id]?.filter(guide => !ids.has(guide.id)));
    if (ranges.length) detail.wikiBossRanges = ranges;
  }
}
module.exports = { attachMapGuides, loadGuides };
