// S1 与 S2 的分类名相同。旧图例开关、旧物品 ID 和同 key 的活动图都不能复用。
export const PASS_GROUPS = ['test', 'pmc', 'medical', 'employee', 'finances', 'project', 'blueprints', 'technical']
  .map(type => 'season2:' + type);
export const DOCUMENT_GROUPS = PASS_GROUPS.flatMap(id=>[id.replace('season2:', 'season1:'),id]);

export function passRowParents(host,items,folds) {
  const families = new Map(), parents = new Map();
  for (const item of items) {
    if (!item.passFamily) continue;
    if (!families.has(item.passFamily)) {
      const group = document.createElement('details');
      group.className = 'legend-quest-kind legend-pass-family';
      group.dataset.family = item.passFamily;
      group.open = !folds.isClosed('documents',item.passFamily);
      const title = document.createElement('summary');
      title.textContent = item.familyLabel;
      title.onclick = e=>{ e.preventDefault(); group.open=folds.toggle('documents',item.passFamily); };
      group.append(title);
      host.append(group);
      families.set(item.passFamily,group);
    }
    parents.set(item.id,families.get(item.passFamily));
  }
  return parents;
}

// 视频只补充本图的搜寻路线，标题数字、旧赛季位置均不能作为当前文件的坐标或类型。
const videos = new Map([
  ['factory', 'BV1jB25ziE9M'],
  ['ground-zero', 'BV18N2HzGEnk'],
  ['customs', 'BV1UP1fzCE1k'],
  ['woods', 'BV1dg2uzJEeZ'],
  ['reserve', 'BV1GR2TzkEiS'],
  ['shoreline','BV1Bs2hzJEY5'],
]);

export function passVideo(mapKey) {
  const id = videos.get(mapKey);
  return id ? 'https://www.bilibili.com/video/' + id : null;
}

// 站点只支持整张地图的链接。S2 迷宫目前仍全是未确认的上季点，不以实景入口推荐。
const photoMaps = new Map([
  ...['factory','ground-zero','customs','woods','reserve','shoreline','interchange','lighthouse','icebreaker'].map(k=>[k,k]),
  ['streets-of-tarkov','streets'], ['the-lab','lab'],
]);
export function passPhotoMap(mapKey) {
  const id = photoMaps.get(mapKey);
  return id ? 'https://tarkovdocsmap.com/zh/maps/' + id : null;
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

// 文件类型会跨季变更，旧点只保留位置。按三维邻近去重，以免上下层被压成一个点。
export function legacyPassPoints(archive, detail, current, images = new Map(), overlapping = []) {
  const map = archive?.maps?.[detail.id];
  if (archive?.season !== 1 || !current?.length || map?.key !== detail.key || !Array.isArray(map.points)) return [];
  const [[a,b],[c,d]] = detail.bounds;
  const points = [];
  const pairs = [];
  const nearby = (p, q) => Math.abs(p.y - q.y) <= 1.5 && Math.hypot(p.x - q.x, p.z - q.z) <= 1.5;
  for (const p of map.points) {
    const type = archive.types?.[p?.itemId];
    if (!type || type.type !== p.type || !p.uuid || ![p.x,p.y,p.z].every(Number.isFinite) ||
        (a-p.x)*(c-p.x) > 0 || (b-p.z)*(d-p.z) > 0) continue;
    // 仅引用归档中的本地原图，不能拿社区提供的任意 URL 填图。
    const image = /^[a-f\d]{32}$/.test(p.uuid) && p.imageLocal === 'season-images/' + p.uuid + '.webp'
      ? 'app://data/' + p.imageLocal : null;
    const matches = current.filter(q => nearby(p,q));
    if (matches.length) {
      // 同地不同赛季可能换了文件。只有当前季相邻图标全部关闭时才画旧点。
      if (type.itemId === p.itemId && DOCUMENT_GROUPS.includes('season1:'+p.type) && !overlapping.some(o=>o.uuid===p.uuid)) {
        overlapping.push({x:p.x,y:p.y,z:p.z,uuid:p.uuid,legacyItem:type,image,
          coveredBy:[...new Set(matches.map(q=>'season2:'+q.type))]});
      }
      if (image) for (const q of matches) {
        const distance = Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
        if (distance <= 1) pairs.push({ p, q, image, distance });
      }
      continue;
    }
    if (!points.some(q => q.uuid === p.uuid || nearby(p,q))) {
      points.push({ x:p.x, y:p.y, z:p.z, uuid:p.uuid,
        ...(type.itemId === p.itemId && { legacyItem:type }), ...(image && { image }) });
    }
  }
  // 一张旧图只给互为唯一最近邻的 S2 点看。类型跨季可能变化，图上物资不能作为本季依据。
  for (const pair of pairs) {
    if (pairs.some(o => o !== pair && (o.p === pair.p || o.q === pair.q) && o.distance <= pair.distance)) continue;
    images.set(pair.q.uuid, pair.image);
  }
  return points;
}

export async function loadMapsWithPass() {
  const [maps, pass, archive] = await Promise.all([
    fetch('app://data/maps-dump.json').then(r => r.json()),
    fetch('app://data/season-2.json').then(r => r.json()).catch(() => null),
    fetch('app://data/season-documents.json').then(r => r.json()).catch(() => null),
  ]);
  for (const { detail } of maps.maps) {
    const images = new Map();
    detail.passDocuments = passPoints(pass, detail);
    detail.passOverlaps = [];
    detail.passReferences = legacyPassPoints(archive, detail, detail.passDocuments, images, detail.passOverlaps);
    for (const doc of detail.passDocuments) if (images.has(doc.uuid)) {
      doc.referenceImage = images.get(doc.uuid);
      const old = archive.maps[detail.id].points.find(p=>'app://data/' + p.imageLocal === doc.referenceImage);
      const kind = old && archive.types?.[old.itemId];
      if (kind && kind.itemId === old.itemId && kind.type === old.type) doc.legacyItem = kind;
    }
  }
  return maps;
}
