'use strict';

const snapshot = require('../data/lock-rooms.json');
const sections = require('../data/door-sections.json');
const gaps = require('../data/door-gaps.json');
const { floorAtPoint } = require('../renderer/common/floor-names');

// 门扇只参与绘图。交互点、导航边和任务条件继续使用各自核对过的坐标。
function doorSection(detail, door, point = door) {
  const row = sections.maps[detail.id]?.[door.level + '/' + door.component];
  const at = [point.x,point.y,point.z];
  const section = row && row.at.every((v,i)=>v === at[i]) ? row : null;
  const gap = gaps.maps[detail.id]?.[at.join(',')];
  const edge = section?.edge || door.edge;
  if (!gap || !edge || gap.source?.join() !== edge.join()) return section;
  const layer = floorAtPoint(detail.layers,point.x,point.z,point.y);
  if (gap.floor !== (layer?.svgLayer || layer?.name || detail.svgLayer)) return section;
  return { ...section, gap:gap.edge };
}

// 用原始三维坐标和钥匙 ID 双重校验。上游调整锁点后应重新导出，不能让旧门洞接管新门。
function matchDoor(detail, door) {
  const [x, y, z] = door.at;
  return detail.locks?.find(l => (l.key?.id === door.key || l.key?.id === door.originalKey) &&
    l.position?.x === x && l.position.y === y && l.position.z === z);
}

function attachLockRooms(maps) {
  for (const { detail } of maps) {
    const data = snapshot.maps[detail.id];
    if (!data) continue;
    if (data.passages) detail.roomPassages = data.passages;
    const byComponent = new Map();
    for (const door of data.doors) {
      const lock = matchDoor(detail, door);
      if (!lock) continue;
      const section = doorSection(detail, door, lock.position);
      if (section) lock.doorSection = section;
      if (door.correctedKey && lock.key.id === door.originalKey) lock.key = { ...door.correctedKey };
      if (!door.centre) continue;
      const [x, z] = door.centre;
      lock.abstractDoor = { x, z, edge: door.edge, rooms: [] };
      byComponent.set(door.level + '/' + door.component, lock.abstractDoor);
    }
    for (const { level, component, ring, openings } of Object.values(data.plans)) {
      byComponent.get(level + '/' + component)?.rooms.push({ ring, openings });
    }
  }
}

module.exports = { attachLockRooms, matchDoor, doorSection };
