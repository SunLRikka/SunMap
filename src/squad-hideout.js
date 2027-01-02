'use strict';

const { filterHideoutNeeds } = require('./ocr-needs');
const { hideoutName } = require('./hideout-names');

// 仅分享未建成设施的材料缺口。先抵扣带√需求，再按等级抵扣普通需求，不能重复使用同一份库存。
// 未录入的材料无法确定缺口，单独标为升级所需数量，不发送库存。等级由共享入口按房间能力另附。
function hideoutShortages(mode, index, levels, inventory) {
  if (!index || !inventory) return null;
  const rows = [];
  for (const [id, list] of index) {
    const stock = inventory[id];
    let total = stock?.total || 0;
    let fir = Math.min(total, stock?.fir || 0);
    const pending = filterHideoutNeeds(list, levels).sort((a,b) => Number(!!b.fir) - Number(!!a.fir) || a.level - b.level);
    for (const need of pending) {
      const used = Math.min(need.count, need.fir ? fir : total);
      total -= used;
      if (need.fir) fir -= used;
      if (need.count > used) rows.push([id, need.module, need.level, need.count - used, !!need.fir, !!stock]);
    }
  }
  return rows.length ? { mode, rows } : null;
}

function trackedPeers(room, members) {
  if (!room || !Array.isArray(members)) return room;
  const ids = new Set(members);
  return { ...room, peers: (room.peers || []).filter(p => ids.has('peer:' + p.id)) };
}

function peerHideoutDemands(itemId, mode, room, snapshots, display) {
  if (!display?.peerHideout || room?.status !== 'online' || !snapshots) return [];
  const rows = [];
  for (const peer of room.peers || []) {
    const snapshot = snapshots.get(peer.id);
    if (!snapshot || snapshot.mode !== mode) continue;
    for (const [id,moduleId,level,count,fir,known] of snapshot.rows) {
      if (id !== itemId) continue;
      rows.push({ kind: 'hideout', category: 'peerHideout', peer: true, moduleId, level, count, fir, known,
        text: (peer.nick || '队友') + ' · ' + hideoutName(moduleId) + ' Lv' + level });
    }
  }
  return rows;
}
module.exports = { hideoutShortages, trackedPeers, peerHideoutDemands };
