'use strict';

const snapshot = require('../data/lock-rooms.json');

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

module.exports = { attachLockRooms, matchDoor };
