'use strict';

// The game can write loading and matching lines again before publishing the
// network identity. Hold those lines while a raid is active.
function createRaidContinuity() {
  let active = false;
  let connectingAt = null;
  let loadingMap = null;
  let retryAt = null;
  let identity = {};
  let sessionChanged = false;
  let reconnectAt = null;
  let reconnectConfirmed = false;
  let pendingMatch = null;
  let pendingScene = null;
  let startedAt = null;

  function clear() {
    active = false;
    connectingAt = null;
    loadingMap = null;
    retryAt = null;
    identity = {};
    sessionChanged = false;
    reconnectAt = null;
    reconnectConfirmed = false;
    pendingMatch = null;
    pendingScene = null;
    startedAt = null;
  }

  function nextRaid(event) {
    const match = pendingMatch;
    const scene = pendingScene;
    clear();
    return [{ type: 'profile-selected', ts: event.ts }, match, scene, event].filter(Boolean);
  }

  return {
    sessionChanged() {
      sessionChanged = active || retryAt !== null || Boolean(identity.sid && Number.isFinite(connectingAt));
      return sessionChanged;
    },

    feed: function feed(event) {
      const { type, ts, raidIdentity } = event;
      const reconnecting = reconnectAt !== null && (!Number.isFinite(ts) || ts - reconnectAt <= 90_000);
      const connection = type === 'network-game-create' || type === 'reconnect';
      if (active && Number.isFinite(startedAt) && Number.isFinite(ts) && ts < startedAt) return [];

      // 1.4 海关在第一次 Create 之前就可能 Reconnecting aborted，随后连续两次读档。
      // 只保住当前加载中的计划，不用地图名恢复历史备份。拿到 Sid 后仍按完整编号判定。
      if (type === 'reconnect-aborted') {
        if (!active && !identity.sid && loadingMap && Number.isFinite(ts)) retryAt ??= ts;
        return [];
      }
      if (retryAt !== null) {
        if (ts < retryAt) return [];
        const changed = type === 'matching-start' ||
          (event.raidCode && event.raidCode.toLowerCase() !== loadingMap.toLowerCase());
        if (changed || ts - retryAt > 180_000) {
          clear();
          const next = feed(event);
          return type === 'profile-selected' ? next : [{ type: 'profile-selected', ts }, ...next];
        }
        if ((type === 'profile-selected' && event.profileLoaded) || type === 'session-mode') return [];
        if (connection || type === 'game-spawned' || type === 'game-started') {
          retryAt = null;
          sessionChanged = false;
        }
      }
      if (!active && type === 'scene-preset' && event.raidCode) loadingMap = event.raidCode;
      if (type === 'matching-start') loadingMap = null;

      // 街区加载失败时还没有 GameSpawned。游戏会先回读主档，再用同一 Sid 发 Create。
      // 只在短暂的加载阶段忽略这种回读，真正的退出事件、新匹配和不同战局照常清理。
      if (!active && identity.sid && Number.isFinite(connectingAt)) {
        const age = ts - connectingAt;
        if (type === 'profile-selected' && event.profileLoaded && age >= 0 && age <= 180000) return [];
        if (type === 'matching-start' || (connection && raidIdentity?.sid && identity.sid !== raidIdentity.sid)) {
          const events = nextRaid(event);
          if (connection) { identity = raidIdentity; connectingAt = ts; }
          return events;
        }
      }
      if (active && connection) {
        const field = ['sid', 'shortId'].find(key => identity[key] && raidIdentity?.[key]);
        const same = field && identity[field] === raidIdentity[field];
        if (same || (!field && (type === 'reconnect' || reconnecting))) {
          identity = { ...identity, ...raidIdentity };
          if (type === 'reconnect') reconnectAt = Number.isFinite(ts) ? ts : Date.now();
          if (type === 'reconnect' && (field || raidIdentity)) reconnectConfirmed = true;
          if (field || raidIdentity) sessionChanged = false;
          pendingMatch = pendingScene = null;
          return event.raidRole ? [{ type: 'raid-role', raidRole: event.raidRole, ts }] : [];
        }
        if (field || pendingMatch || pendingScene) {
          const events = nextRaid(event);
          identity = raidIdentity || {};
          connectingAt = ts;
          return events;
        }
        identity = { ...identity, ...raidIdentity };
        return event.raidRole ? [{ type: 'raid-role', raidRole: event.raidRole, ts }] : [];
      }

      if (active && (type === 'matching-start' || type === 'matching-completed')) {
        if (!pendingMatch || type === 'matching-completed') pendingMatch = event;
        return [];
      }
      if (active && type === 'scene-preset') {
        pendingScene = event;
        return [];
      }
      if (active && (sessionChanged || reconnecting) && type === 'session-mode') return [];
      if (active && type === 'profile-selected' && (sessionChanged || (reconnecting && !reconnectConfirmed))) return [];
      const enteredRaid = type === 'game-spawned' || type === 'game-started';
      if (active && enteredRaid && !reconnecting && (pendingMatch || pendingScene)) {
        const events = nextRaid(event);
        active = true;
        startedAt = ts;
        return events;
      }
      if (active && reconnecting && type === 'game-spawned') return [];
      if (type === 'game-started') {
        reconnectAt = null;
        reconnectConfirmed = false;
        sessionChanged = false;
        pendingMatch = pendingScene = null;
      }
      if (enteredRaid) {
        if (!active) startedAt = ts;
        active = true;
      }
      if (connection && raidIdentity) {
        identity = { ...identity, ...raidIdentity };
        connectingAt = ts;
      }
      if (type === 'profile-selected' || type === 'transit') clear();
      return [event];
    },
  };
}

module.exports = { createRaidContinuity };
