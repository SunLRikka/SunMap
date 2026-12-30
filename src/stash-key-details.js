'use strict';

const buildings = require('../data/item-labels/buildings.json');
const { taskDemands } = require('./item-demand');

// 门锁使用已过滤车尾箱误挂的索引。只描述同层门边的候选散物，不把邻室物资当作开门必得。
function stashKeyDetails(id, { usage, mapsData, items, mode, tasks, locations }) {
  const related = taskDemands(tasks, id, [], { mode, done:new Set(), completed:new Set(), submitted:{} })
    .filter(r => r.category === 'key' || r.opensDoor).map(r => r.name);
  const locks = usage.filter(u => Number.isFinite(u.x) && Number.isFinite(u.z)).map(u => {
    const map = mapsData.getById(u.mapId);
    const door = map?.locks?.find(l => l.key?.id === id && l.position?.x === u.x && l.position?.z === u.z);
    const loot = new Set();
    if (Number.isFinite(door?.position?.y)) for (const point of map.lootLoose || []) {
      const p = point.position;
      if (!point.highValue || !p || !(Math.abs(p.y - door.position.y) < 2 && Math.hypot(p.x - u.x, p.z - u.z) <= 5)) continue;
      for (const { id: itemId } of point.items || []) {
        const item = items.get(itemId);
        if (item) loot.add(item);
      }
    }
    const value = item => item.p?.[mode]?.last || item.p?.[mode]?.base || 0;
    const nearby = [...loot].sort((a,b) => value(b) - value(a)).slice(0,3).map(i => i.name);
    return { ...u, nearby };
  });
  // Wiki 的 locations 只有地图与楼层，points 是刷钥匙的位置，不能用来代替锁。
  const maps = [...new Set([...locks.map(u => u.mapName), ...(locations || []).map(l => l.map)].filter(Boolean))];
  return { building: buildings[id] || '', related, locks, maps };
}

module.exports = { stashKeyDetails };
