import { lootContainerName } from './loot-names.js';

const STORE = 'sunmap.loot.v1.';
const MODES = ['mix', 'only', 'off'];
const validId = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
export const lootStoreKey = mode => STORE + (['pve', 'pvps'].includes(mode) ? mode : 'regular');
export function readLootTracking(mode, storage = localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(lootStoreKey(mode)));
    if (saved && Array.isArray(saved.items)) return {
      items: saved.items.filter(i => validId(i?.id) && typeof i.name === 'string'),
      route: MODES.includes(saved.route) ? saved.route : 'mix',
    };
  } catch { /* 旧设置损坏时可直接重新勾选。 */ }
  return { items: [], route:'mix' };
}

export function setLootTracking(mode, { id, name, track, route }, storage = localStorage) {
  const saved = readLootTracking(mode, storage);
  if (validId(id) && typeof track === 'boolean') {
    saved.items = saved.items.filter(i => i.id !== id);
    if (track) saved.items.push({ id, name: String(name).slice(0, 120) });
  }
  if (MODES.includes(route)) saved.route = route;
  storage.setItem(lootStoreKey(mode), JSON.stringify(saved));
  return saved;
}

let loading;
export function loadLootSources() {
  // 仅在展开获取渠道，或本档已有追踪时解压。主进程不承担索引构建和同步读盘。
  if (!loading) loading = fetch('app://data/loot-sources.json.gz').then(async r => {
    if (!r.ok) throw new Error('物资索引不可用');
    const data = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
    if (data.schema !== 1 || !Array.isArray(data.maps)) throw new Error('物资索引版本不兼容');
    return data.maps;
  }).catch(error => { loading = null; throw error; });
  return loading;
}

export function lootMapsFor(maps, id, current) {
  const available = maps.filter(m => m.rows[id]);
  const active = available.find(m => m.id === current);
  return active ? [active, ...available.filter(m => m !== active)] : available;
}

export function lootGroups(map, id) {
  if (!map?.rows[id]) return [];
  const [loose, ...boxes] = map.rows[id];
  const groups = new Map();
  function add(key, group, name, points) {
    if (!groups.has(key)) groups.set(key, { key, group, name, points:[] });
    groups.get(key).points.push(...points);
  }
  for (const index of boxes) {
    const { group, name, points } = map.containers[index];
    add(group || name.replace(/\s/g, ''), group, lootContainerName(group?.slice(5), name),
      points.map(([x,y,z]) => ({ x, y, z })));
  }
  for (const index of map.groups[loose] || []) {
    const [x,y,z,area] = map.points[index];
    const name = map.areas[area];
    add('loose:' + (name || ''), 'loose', name ? name + '附近' : '其他散落点', [{ x:x/10, y:y/10, z:z/10 }]);
  }
  const rows = [...groups.values()];
  // 有些新容器沿用同一名称，但地图没有收录这些具体模板的位置。
  return rows.filter(row => row.points.length || !rows.some(r => r.points.length && r.name === row.name))
    .sort((a,b) => b.points.length - a.points.length);
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export async function mountLootSources(host, { id, name, mode }) {
  host.hidden = true;
  host.classList.add('loot-sources');
  if (!document.getElementById('loot-source-style')) {
    const link = el('link');
    link.id = 'loot-source-style';
    link.rel = 'stylesheet';
    link.href = new URL('./loot-sources.css', import.meta.url).href;
    document.head.appendChild(link);
  }
  const api = window.api;
  try {
    const [index, state] = await Promise.all([loadLootSources(), api.getState()]);
    const maps = lootMapsFor(index, id, state?.mapId);
    if (!maps.length) return false;
    const title = el('div', null, 'loot-source-title');
    const select = el('select');
    select.setAttribute('aria-label', '选择搜刮地图');
    for (const m of maps) select.add(new Option(m.name + (m.id === state?.mapId ? ' · 当前地图' : ''), m.id));
    const track = el('input'), tracking = el('label');
    track.type = 'checkbox';
    track.checked = readLootTracking(mode).items.some(i => i.id === id);
    track.onchange = () => {
      try { setLootTracking(mode, { id, name, track:track.checked }); }
      catch { track.checked = !track.checked; notice.textContent = '未能保存追踪，请重试'; }
    };
    tracking.append(track, '追踪刷点');
    tracking.title = '在顺路路线中加入此物品，换图后继续追踪。可在路线栏切换为只走刷点。';
    title.append(el('strong', '战局搜刮'), select, tracking);
    const body = el('div'), notice = el('small');
    const draw = () => {
      body.replaceChildren();
      const map = maps.find(m => m.id === select.value);
      const groups = lootGroups(map, id);
      for (const loose of [false, true]) {
        const entries = groups.filter(g => (g.group === 'loose') === loose && g.points.length);
        if (!entries.length) continue;
        const tags = el('div', null, 'loot-source-tags');
        for (const entry of entries) {
          const button = el('button', entry.name + ' · ' + entry.points.length);
          button.type = 'button';
          button.dataset.lootGroup = entry.group;
          button.title = '在' + map.name + '高亮' + entry.name + '的候选位置';
          button.onclick = async () => {
            try {
              const active = await api.getState();
              const origin = active?.mapId === map.id ? active.position : null;
              const distance = p => Math.hypot(p.x - origin.x, p.z - origin.z);
              const target = origin ? entry.points.reduce((a,b) => distance(a) <= distance(b) ? a : b) : entry.points[0];
              const ok = await api.gotoMap({ id:map.id, x:target.x, z:target.z, loot:{ id, name, key:entry.key } });
              if (!ok) throw new Error();
            } catch { notice.textContent = '地图定位失败，请重新选择地图'; }
          };
          tags.append(button);
        }
        if (entries.length > 8) {
          const more = el('details');
          more.append(el('summary', '其余 ' + (entries.length - 8) + ' 处'));
          const rest = el('div', null, 'loot-source-tags');
          rest.append(...[...tags.children].slice(8));
          more.append(rest);
          body.append(el('b', loose ? '散落区域' : '可搜容器'), tags, more);
        } else body.append(el('b', loose ? '散落区域' : '可搜容器'), tags);
      }
      const missing = groups.filter(g => !g.points.length);
      if (missing.length) body.append(el('small', '暂无坐标 · ' + missing.map(g=>g.name).join('、')));
      notice.textContent = groups.some(g => g.points.length) ? '数字是候选位置数，点击在地图查看。物资随机刷新。' : '';
    };
    select.onchange = draw;
    draw();
    host.replaceChildren(title, body, notice);
    host.hidden = false;
    return true;
  } catch (error) {
    console.warn('[资料库] 战局搜刮', error);
    host.hidden = false;
    host.textContent = '战局搜刮暂不可用';
    return true;
  }
}
