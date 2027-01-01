import { buildingAt } from './floor-names.js';
import { routeFloorKey } from './radar-navigation.js';

const valid = p => [p?.x, p?.y, p?.z].every(Number.isFinite);
const car = /(?:car|vehicle)[ _-]?(?:door|trunk)|\btrunk\b|车门|后备箱|车尾箱|汽车钥匙/i;
const indoor = /室内|房间|办公室|宿舍|公寓|仓库|库房|楼内|楼上|楼下|楼梯|地下室|地下掩体|地堡|一楼|二楼|三楼|四楼|商店|店内|餐厅|厨房|卧室|套房|病房|机房|实验室|走廊|舱室|控制室|手术室|广播室|教室|洗手间|厕所|小屋|木屋/;
const outdoors = /室外|户外|屋顶|楼顶|露天|门外|外墙|车门|后备箱|车尾箱|车厢|车内|卡车|汽车残骸|无人机/;

export function entranceCandidates(detail, doors = []) {
  const candidates = [];
  // 中心区银行的收银机在地图和场景中都标为 Door。场景记录只有 keyId，两个来源一起排除。
  const registers = new Set((detail.locks || []).filter(l =>
    /收银机|现金收纳机|cash[ _-]?register/i.test([l.key?.name, l.key?.normalizedName].join(' '))).map(l => l.key?.id));
  function add(p, keyId) {
    if (!valid(p) || (keyId && registers.has(keyId))) return;
    const { x, y, z } = p;
    candidates.push({ x, y, z, floor: routeFloorKey(detail, p), building: buildingAt(detail, p),
      ...(Number.isFinite(p.yaw) && Number.isInteger(p.componentId) && Number.isInteger(p.level) &&
        { portal: { yaw:p.yaw, level:p.level, componentId:p.componentId } }),
      ...(keyId ? { source: 'auto-lock', keyId } : { source: 'auto-spt-door' }) });
  }
  for (const l of detail.locks || []) {
    if (l.lockType !== 'door' || !l.key?.id || l.interactive === false || l.isCarDoor ||
        car.test([l.name, l.type, l.key.name, l.key.normalizedName].join(' '))) continue;
    add(l.position, l.key.id);
  }
  for (const d of doors) {
    if (!d.interactive || d.isCarDoor || car.test([d.type, d.name, d.lockType].join(' ')) ||
        !['Door', 'KeycardDoor', 'WorldInteractiveObject', 'SlidingDoor'].includes(d.component)) continue;
    if (d.requiresKey && d.keyId) add(d, d.keyId);
    else if (d.requiresKey === false && !d.keyId && ['open', 'shut'].includes(d.state) && d.component !== 'KeycardDoor') add(d);
  }
  return candidates;
}

// 室内有房间边界或任务语义作证才推断。无楼层多边形的图也要限高，避免匹配楼上楼下。
export function matchEntrance(detail, candidates, objective, point) {
  if (point?.entrancePoint || !valid(point) || point.indoor === false || objective.indoor === false ||
      ['shoot', 'mark'].includes(objective.type)) return null;
  const passage = detail.roomPassages?.find(p => p.objective === objective.id && p.at[0] === point.x &&
    p.at[1] === point.y && p.at[2] === point.z);
  if (passage) {
    const [x,y,z] = passage.entrance;
    return {x,y,z,source:'scene-passage',label:passage.name};
  }
  const text = [objective.text, point.label].join(' ');
  // 「危机四伏塔科夫」只在门口踩点，不能把玩家引向阔剑所在房间的门内。
  if (outdoors.test(text) || /找到阔剑地雷/.test(text)) return null;
  const required = (objective.requiredKeys || []).flat();
  const building = buildingAt(detail, point);
  if (!required.length && !point.indoor && !objective.indoor && !building && !indoor.test(text) &&
      !['the-lab', 'the-labyrinth', 'icebreaker'].includes(detail.key)) return null;
  const floor = routeFloorKey(detail, point);
  let best = null, distance = Infinity;
  for (const door of candidates) {
    if (door.floor !== floor || Math.abs(door.y - point.y) > 2.3) continue;
    if (building && door.building && door.building !== building) continue;
    if (required.length && !required.includes(door.keyId)) continue;
    // 明确指定的钥匙允许更大的房间。无指定钥匙时，别用走廊尽头的锁替代身旁的普通门。
    const meters = Math.hypot(door.x - point.x, door.z - point.z);
    if (meters > (required.length ? 18 : door.keyId ? 5 : 8)) continue;
    if (best && (best.keyId && !door.keyId || !!best.keyId === !!door.keyId && meters >= distance)) continue;
    best = door;
    distance = meters;
  }
  if (!best) return null;
  const { x, y, z, source, keyId } = best;
  return { x, y, z, source, ...(best.portal && { portal:best.portal }), ...(keyId && { keyId }),
    ...(keyId && objective.requiredKeys?.length > 0 && { requiredKeys: objective.requiredKeys }) };
}

// 只装饰本次载入的任务副本。截图、手测坐标和本机入口均不写回快照。
export function attachEntrances(tasks, maps, snapshot) {
  const byMap = new Map(maps.map(({ detail }) => [detail.id, {
    detail, candidates: entranceCandidates(detail, snapshot?.maps?.[detail.id]),
  }]));
  for (const task of tasks) for (const objective of task.objectives || []) {
    // 救援行动的「找到科学家」是可选踩点。办公室和硬盘在楼上，取钥匙要去一楼的尸体容器。
    if (objective.id === '6575a64d3fc09bdfb38b713d') {
      const map = byMap.get(objective.zones?.[0]?.map)?.detail;
      const body = map?.lootContainers?.find(c => c.lootContainer?.normalizedName === 'lab-technician-body');
      const lock = map?.locks?.find(l => l.key?.id === '658199aa38c79576a2569e13');
      if (valid(body?.position) && valid(lock?.position)) {
        objective.keyPickup = { keyId:lock.key.id, point:body.position, door:lock.position,
          label:'一楼科学家尸体取钥匙', visitId:'6575a62a62028c6d5cb43cb7', insideId:'65817fbbb454159976c91917' };
      }
    }
    for (const field of ['spots', 'zones']) {
      if (!objective?.[field]?.length) continue;
      objective[field] = objective[field].map(p => {
        const map = byMap.get(p.map);
        const entrancePoint = map && matchEntrance(map.detail, map.candidates, objective, p);
        return entrancePoint ? { ...p, entrancePoint } : p;
      });
    }
  }
}

export function carriedKeys(records) {
  const keys = new Set();
  for (const value of records || []) {
    if (value.startsWith('k:')) for (const id of value.slice(2).split('|')) keys.add(id);
  }
  return keys;
}

export function entranceState(point, keys) {
  if (point?.source !== 'auto-lock') return point;
  // Kiba 内外门分别占一行，两行都勾选后才可进店。每行内的替代钥匙满足一种即可。
  const missing = point.requiredKeys?.some(group => group.length && !group.some(id => keys.has(id)));
  return { ...point, locked: !keys.has(point.keyId) || !!missing };
}
