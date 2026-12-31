import { taskSpawnKey } from './fieldfix-contract.js';
import { loadLootSources, lootGroups, lootStoreKey, readLootTracking, setLootTracking } from './loot-sources.js';

const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z, a.y != null && b.y != null ? a.y-b.y : 0);

// 容器和散物都可能同时满足多件物品。路线只走一次，同一物理点的排查结果也应共用。
export function lootCandidates(map, items) {
  const byPoint = new Map();
  for (const { id, name } of items) {
    for (const group of lootGroups(map, id)) {
      for (const pos of group.points) {
        const key = taskSpawnKey(map.id, 'loot', group.group, pos);
        if (!byPoint.has(key)) byPoint.set(key, { ...pos, kind:'loot', mapId:map.id, spawnKey:key,
          source:group.group === 'loose' ? '散落物资' : group.name, itemNames:new Map() });
        byPoint.get(key).itemNames.set(id, name);
      }
    }
  }
  return [...byPoint.values()];
}

// 单个物品在街区可能有上千个候选点。滚动规划少量不同位置，优先走起点和任务途中，避免把整图塞给求解器。
export function planLootStops(candidates, start, tasks, decisions, limit = 6) {
  if (!start || !candidates.length) return [];
  const goals = tasks.slice(0,32);
  const best = [];
  const score = p => {
    const from = distance(start,p);
    let extra = from;
    for (const { target, direct } of goalsWithCosts) {
      extra = Math.min(extra, from + distance(p,target) - direct);
    }
    return extra + from * .2;
  };
  const goalsWithCosts = goals.map(target => ({ target, direct:distance(start,target) }));
  // 按物品轮流挑选，避免易找物品占满所有名额。
  const queues = new Map();
  for (const point of candidates) {
    if (decisions.has(point.spawnKey)) continue;
    const candidate = { point, cost:score(point) };
    for (const id of point.itemNames.keys()) {
      if (!queues.has(id)) queues.set(id, []);
      queues.get(id).push(candidate);
    }
  }
  for (const queue of queues.values()) queue.sort((a,b) => b.cost - a.cost);
  while (best.length < limit && queues.size) {
    for (const [id,queue] of queues) {
      while (queue.length) {
        const { point } = queue.pop();
        if (best.some(p => distance(p,point) < 4)) continue;
        const { itemNames, source, ...pos } = point;
        best.push({ ...pos, label:source + ' · ' + [...itemNames.values()].join('、') });
        break;
      }
      if (!queue.length) queues.delete(id);
      if (best.length >= limit) break;
    }
  }
  return best;
}

export function createLootRoute($, onChange) {
  const select = $('#route-loot');
  let activeMode, mapId, generation = 0, prefs, points = [];
  function load(id, mode, force = false) {
    if (!force && mode === activeMode && id === mapId) return;
    const token = ++generation;
    mapId = id;
    activeMode = mode;
    prefs = readLootTracking(mode);
    points = [];
    select.hidden = !prefs.items.length;
    select.value = prefs.route;
    select.title = '追踪 ' + prefs.items.map(i => i.name).join('、') + '。每次最多规划 6 个候选位置，排查后补充。';
    if (!id || !prefs.items.length) return;
    loadLootSources().then(maps => {
      if (generation !== token) return;
      const map = maps.find(m=>m.id===id);
      points = map ? lootCandidates(map, prefs.items) : [];
      onChange();
    }).catch(error => {
      if (generation === token) {
        select.title = '刷点索引暂不可用';
        console.warn('[顺路] 加载物资刷点失败', error);
      }
    });
  }
  window.addEventListener('storage', event => {
    if (event.key !== lootStoreKey(activeMode)) return;
    load(mapId, activeMode, true);
    onChange();
  });
  select.onchange = () => {
    prefs = setLootTracking(activeMode, { route:select.value });
    if (prefs.route !== 'off') $('#route-exit-only').checked = false;
    onChange(true);
  };
  return {
    load,
    plan(start, tasks, decisions, bypass) {
      const enabled = !!prefs?.items.length && prefs.route !== 'off' && !bypass;
      const only = enabled && prefs.route === 'only';
      $('#route-summary').classList.toggle('loot-only', only);
      return { only, stops:enabled ? planLootStops(points, start, only ? [] : tasks, decisions) : [] };
    },
  };
}
