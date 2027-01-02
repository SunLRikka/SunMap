import { atlasFloorData } from './atlas-floor-data.js';
import { layerName } from './atlas-math.js';
import { groundHeight } from './atlas-ground.js';
import { pointInPolygon } from './point-in-polygon.js';

function sample(data, cells, { x, z }) {
  const { xmin, xmax, zmin, zmax, width, height } = data;
  const col = Math.floor((x - xmin) * width / (xmax - xmin));
  const row = Math.floor((zmax - z) * height / (zmax - zmin));
  // 视野中心落在窗外时优先取相邻格，不把远处建筑的高度当作眼前这栋的层高。
  for (const [i, j] of [[0,0],[0,1],[0,-1],[1,0],[-1,0]]) {
    const u = col+i, v = row+j;
    if (u >= 0 && v >= 0 && u < width && v < height) {
      const value = cells[v*width+u];
      if (value != null) return value / 20;
    }
  }
  return null;
}

// 一个切面作用于全图。只在切层或主动重算时采样，平移时不让房顶反复出现。
export function floorSection(map, id, at, ground, tower) {
  const data = atlasFloorData[map];
  const first = data.levels.findIndex(([key]) => key === 'first');
  const idx = data.levels.findIndex(([key]) => key === id);
  if (idx < 0) throw Error('未收录的楼层');
  const heights = data.levels.map(([, , , cells]) => sample(data, cells, at));
  const terrain = groundHeight(ground, at.x, at.z);
  if (Number.isFinite(terrain) && (heights[first] == null || Math.abs(heights[first]-terrain) < .65)) {
    heights[first] = terrain;
  }
  heights[first] ??= data.levels[first][1] / 20;
  // 储备站岗哨只有几米宽，采样格常取到楼下的地面。精确平台只在自身轮廓内生效。
  const reference = tower ? data.levels.findIndex(([key])=>key === 'l2') : first;
  if (tower) heights[reference] = tower.elevation;
  // 陡坡上下的楼层可能属于不同房屋。相邻楼层采样不连续时，给出可微调的层高估计。
  for (const dir of [-1, 1]) {
    for (let i = reference+dir; i >= 0 && i < heights.length; i += dir) {
      const previous = heights[i-dir];
      if (heights[i] == null) heights[i] = data.levels[i][1] / 20;
      const gap = dir * (heights[i] - previous);
      if (gap < 1.65 || gap > 9) heights[i] = previous + dir * 3;
    }
  }
  const elevation = heights[idx];
  // 避开上一层楼板本身，薄层甲板尤其容易把下一层顶棚一起露出来。
  const ceiling = Math.min(elevation + data.levels[idx][2], (heights[idx+1] ?? Infinity) - .35);
  return { elevation, ceiling: Math.round(ceiling * 20) / 20 };
}

export function atlasLevels(view, map, previous) {
  const data = atlasFloorData[map];
  const first = data.levels.findIndex(([id]) => id === 'first');
  const items = data.levels.map(([id], i) => ({ id, key:id, name:i < first ? '地下'+(first-i)+'层' : (i-first+1)+'层' }));
  const toId = value => value === 'auto' || items.some(row => row.id === value)
    ? value : layerName(items, value, map);
  let selected = toId(previous ?? view.floor ?? 'auto') || 'auto', revision = 0;
  const towers = map === 'reserve' ? (view.detail?.freeDoors || []).filter(p=>p.doorSection?.tower)
    .map(({doorSection:{tower}})=>({ elevation:tower.elevation,
      deck:tower.deck.map(ring=>ring.map(([x,y])=>({x,y}))) })) : [];
  const towerAt = pos => towers.find(t=>t.deck.some(ring=>pointInPolygon(ring,pos.x,pos.z)));
  function floorAt(pos) {
    if (!pos || !Number.isFinite(pos.y)) return null;
    const tower = towerAt(pos);
    if (tower && pos.y >= tower.elevation-.3 && pos.y < tower.elevation+3) return 'l2';
    let best = -Infinity, floor = null;
    for (const [id, , , cells] of data.levels) {
      const y = sample(data, cells, pos);
      if (y != null && y <= pos.y + .7 && y > best) { best = y; floor = id; }
    }
    return floor;
  }
  function resolve() {
    return selected !== 'auto' ? selected : floorAt(view.player) || 'first';
  }
  return {
    items, floorAt, get selected() { return selected; }, get revision() { return revision; },
    get active() { return resolve(); },
    get label() { return items.find(row => row.id === resolve())?.name; },
    get layer() {
      const active = resolve();
      return view.floors?.find(row => toId(row.key) === active)?.key;
    },
    select(key) {
      const id = toId(key);
      if (!id) return false;
      selected = id;
      revision++;
      view.invalidate();
      return true;
    },
    section(ground) {
      const at = view.proj.unproject(view.view.cx, view.view.cy);
      return floorSection(map, resolve(), at, ground, towerAt(at));
    }
  };
}
