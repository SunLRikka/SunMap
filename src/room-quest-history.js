'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { createSettingsWriter } = require('./settings-writer');
const { sanitizeQuestIds } = require('./room-client');
const { isMode } = require('./game-mode');
const { normNick, sanitizeQuestPlan, sanitizeHideoutNeeds } = require('../server/protocol');

// 房间凭据不进历史文件。模式只能按本机收到共享时的角色判断，协议没有队友的档位。
function roomIdentity(cfg) {
  if (!cfg?.server || !cfg.roomKey || !cfg.peerId) return null;
  const { host, port, secure } = cfg.server;
  return JSON.stringify([host.toLowerCase(), port, secure, cfg.roomKey, cfg.peerId]);
}

function validPeer(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id) &&
    !['constructor', 'prototype', '__proto__'].includes(id);
}

// 只留已接任务与共享时已隐藏的目标。不能把位置、撤离点、携带物或线路写入离线名单。
function snapshot(scope, mode, peer, at) {
  const quests = sanitizeQuestIds(peer.quests);
  if (!quests?.length || !validPeer(peer.id) || !isMode(mode) || !Number.isSafeInteger(at) || at <= 0) return null;
  return { scope, mode, id: peer.id, nick: normNick(peer.nick), at, quests,
    ...(typeof peer.memberMark === 'string' && /^[0-9A-Z\p{Script=Han}]$/u.test(peer.memberMark) &&
      { memberMark:peer.memberMark }),
    hidden: sanitizeQuestPlan({ hidden: peer.hidden })?.hidden || [] };
}

async function loadRoomQuestHistory(file, modeOf, log) {
  let rows = [], facilities = [];
  function facilityRecord(scope, peer, needs, at) {
    const data = sanitizeHideoutNeeds(needs);
    if (!data || !validPeer(peer?.id) || !Number.isSafeInteger(at) || at <= 0 || !/^[a-f0-9]{64}$/.test(scope)) return null;
    return {scope, id:peer.id, nick:normNick(peer.nick), at, ...data};
  }
  try {
    const stored = JSON.parse(await fs.promises.readFile(file, 'utf8'));
    if (stored.version === 1 && Array.isArray(stored.rows)) {
      rows = stored.rows.slice(0, 160).filter(r => /^[a-f0-9]{64}$/.test(r?.scope))
        .map(r => snapshot(r.scope, r.mode, r, r.at)).filter(Boolean);
      if (Array.isArray(stored.facilities)) facilities = stored.facilities.slice(0, 64)
        .map(r => facilityRecord(r?.scope, r, r, r?.at)).filter(Boolean);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') log('[房间任务] 未能读取本地快照');
  }
  const writer = createSettingsWriter({ file, log, serialize: () => JSON.stringify({ version: 1, rows, facilities }) });
  let priorIdentity, scope;
  function scopeOf(cfg) {
    const identity = roomIdentity(cfg);
    if (identity !== priorIdentity) {
      priorIdentity = identity;
      scope = identity && createHash('sha256').update(identity).digest('hex');
    }
    return scope;
  }
  function remove(matches) {
    const kept = rows.filter(r => !matches(r));
    if (kept.length === rows.length) return false;
    rows = kept;
    writer.request();
    return true;
  }
  function receive(cfg, peer, at) {
    const scope = scopeOf(cfg), mode = modeOf();
    if (!scope || !peer || !validPeer(peer.id) || peer.id === cfg.peerId) return;
    // 明确关闭共享对同一房间全部档位生效。单纯清空已接项只影响当前档。
    const withdrawn = peer.sharing?.tasks === false;
    if (!withdrawn && !isMode(mode)) return;
    const next = !withdrawn && snapshot(scope, mode, { ...peer, hidden: peer.plan?.hidden }, at);
    remove(r => r.scope === scope && r.id === peer.id && (withdrawn || r.mode === mode));
    if (next) {
      rows.unshift(next);
      if (rows.length > 160) rows.length = 160;
      writer.request();
    }
  }
  function offline(cfg, peers) {
    const scope = scopeOf(cfg), mode = modeOf();
    if (!scope) return [];
    return rows.filter(r => r.scope === scope && r.mode === mode && !peers.some(p => p.id === r.id));
  }
  function forget(cfg, peers, request) {
    // 防止切房或重连后，旧菜单仍能清掉另一份刚更新的共享。
    const row = offline(cfg, peers).find(r => r.id === request?.id && r.scope === request.scope &&
      r.mode === request.mode && r.at === request.at);
    return !!row && remove(r => r === row);
  }
  // 离房只清实时缓存。收到明确撤回时，删除同一房间该成员各模式的快照。
  function receiveHideout(cfg, peer, needs, at) {
    const scope = scopeOf(cfg);
    if (!scope || !peer || peer.id === cfg.peerId) return;
    const row = facilityRecord(scope,peer,needs,at);
    if (!row && needs !== null) return;
    const kept = facilities.filter(r => r.scope !== scope || r.id !== peer.id || (row && r.mode !== row.mode));
    if (!row && kept.length === facilities.length) return;
    if (row) kept.unshift(row);
    facilities = kept.slice(0,64);
    writer.request();
  }
  function offlineHideouts(cfg, peers) {
    const scope = scopeOf(cfg), mode = modeOf();
    return facilities.filter(r => r.scope === scope && r.mode === mode && !peers.some(p => p.id === r.id));
  }
  function forgetHideout(cfg, peers, request) {
    const row = offlineHideouts(cfg,peers).find(r => r.id === request?.id && r.scope === request.scope &&
      r.mode === request.mode && r.at === request.at);
    if (!row) return false;
    facilities = facilities.filter(r => r !== row);
    writer.request();
    return true;
  }
  return { receive, offline, forget, scopeOf, receiveHideout, offlineHideouts, forgetHideout, flush: writer.flush };
}

module.exports = { loadRoomQuestHistory };
