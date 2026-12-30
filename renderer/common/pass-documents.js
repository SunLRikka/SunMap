// S1 与 S2 的分类名相同。旧图例开关、旧物品 ID 和同 key 的活动图都不能复用。
export const PASS_GROUPS = ['test', 'pmc', 'medical', 'employee', 'finances', 'project', 'blueprints', 'technical']
  .map(type => 'season2:' + type);

// 视频只补充本图的搜寻路线，标题数字、旧赛季位置均不能作为当前文件的坐标或类型。
const videos = new Map([
  ['factory', 'BV1jB25ziE9M'],
  ['ground-zero', 'BV18N2HzGEnk'],
  ['customs', 'BV1UP1fzCE1k'],
  ['woods', 'BV1dg2uzJEeZ'],
  ['reserve', 'BV1GR2TzkEiS'],
]);

export function passVideo(mapKey) {
  const id = videos.get(mapKey);
  return id ? 'https://www.bilibili.com/video/' + id : null;
}

export function passPoints(data, detail) {
  const map = data?.maps?.[detail.id];
  if (data?.season !== 2 || map?.key !== detail.key || !Array.isArray(map?.points)) return [];
  const seen = new Set();
  const points = [];
  for (const p of map.points) {
    const kind = data.types?.[p?.itemId];
    if (!kind || kind.itemId !== p.itemId || kind.type !== p.type || !PASS_GROUPS.includes('season2:' + p.type)
      || !kind.name?.includes('第二赛季') || !p.uuid || seen.has(p.uuid) || ![p.x, p.y, p.z].every(Number.isFinite)) continue;
    seen.add(p.uuid);
    points.push({ ...p, kind });
  }
  return points;
}

export async function loadMapsWithPass() {
  const [maps, pass] = await Promise.all([
    fetch('app://data/maps-dump.json').then(r => r.json()),
    fetch('app://data/season-2.json').then(r => r.json()).catch(() => null),
  ]);
  for (const { detail } of maps.maps) detail.passDocuments = passPoints(pass, detail);
  return maps;
}
