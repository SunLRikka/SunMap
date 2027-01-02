'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { records, pushObject } = require('./field-events');

const CANCEL = new Set(['groupMatchAbort', 'groupMatchWasRemoved', 'userMatchOver']);
const BOUNDARIES = new Set(['session-mode','profile-selected','matching-completed','scene-preset','network-game-create',
  'game-started','reconnect','transit','matching-cancelled']);
const TTL = 10 * 60 * 1000;

// 预选只提供地图候选，不代表实际开始战局。Scav 或无法确认的选图也会覆盖旧预告。
function previewEvent(text, lookup, now) {
  let latest;
  for (const { at, body } of records(text)) {
    if (at + TTL <= now || at > now + 2000 || !/groupMatch|userMatchOver/.test(body)) continue;
    const x = pushObject(body);
    if (!x || !(CANCEL.has(x.type) || x.type === 'groupMatchRaidSettings') || at < latest?.at) continue;
    const s = x.type === 'groupMatchRaidSettings' && x.raidSettings;
    const map = s && /^pmc$/i.test(s.side) && typeof s.location === 'string' && lookup(s.location);
    latest = { at, preview: map?.id ? { mapId: map.id, name: map.name, id: at, until: at + TTL } : null };
  }
  return latest;
}

async function recentPush(dir, now, lookup, fingerprints = new Map()) {
  let latest;
  const files = await fs.readdir(dir, { withFileTypes:true });
  for (const f of files) {
    if (!f.isFile() || !/(?:^| )push-notifications_\d+\.log$/i.test(f.name)) continue;
    const file = path.join(dir,f.name);
    const stat = await fs.stat(file);
    if (stat.mtimeMs < now - TTL || stat.size < 1) continue;
    const signature = stat.mtimeMs + '/' + stat.size;
    if (fingerprints.get(file) === signature) continue;
    const handle = await fs.open(file, 'r');
    try {
      const size = Math.min(192 * 1024, stat.size);
      const { bytesRead, buffer } = await handle.read(Buffer.alloc(size), 0, size, stat.size-size);
      const event = previewEvent(buffer.toString('utf8',0,bytesRead), lookup, now);
      fingerprints.set(file, signature);
      if (event && (!latest || event.at >= latest.at)) latest = event;
    } finally { await handle.close(); }
  }
  return latest;
}

function createSquadPreview({context, lookup, publish, read = recentPush, now = Date.now}) {
  let active = null, seen = now() - 1, source, pending = false, revision = 0;
  const fingerprints = new Map();
  // 开启、切档、切会话时不能回放旧组队通知。只读这次启动后发生的选图。
  function reset() {
    ++revision;
    seen = now() - 1;
    fingerprints.clear();
    set(null);
  }
  function set(value) {
    if (value?.id === active?.id && value?.mapId === active?.mapId) return;
    active = value;
    publish(value);
  }
  function boundary(event) {
    if (!BOUNDARIES.has(event.type) || !Number.isFinite(event.ts)) return;
    seen = Math.max(seen, event.ts);
    if (active?.id <= seen) set(null);
  }
  async function tick() {
    const dir = context();
    if (dir !== source) {
      if (source) reset();
      source = dir;
    }
    if (active && active.until <= now()) set(null);
    if (pending || !dir) return;
    pending = true;
    try {
      const version = revision;
      const signal = await read(dir,now(),lookup,fingerprints);
      if (revision !== version || context() !== dir || !signal || signal.at < seen || signal.at === seen && signal.preview) return;
      seen = signal.at;
      if (!signal.preview || signal.preview.until > now()) set(signal.preview);
    } catch { fingerprints.clear(); set(null); }
    finally { pending = false; }
  }
  return { tick, boundary, reset };
}

// 只切换正在看的地图，不触发开局提醒。重选同图时，不能把玩家刚选好的楼层、位置一起清掉。
function mapChoicePatch(map, state, source) {
  if (!map) return {};
  return { mapId: map.id, mapKey: map.key, lastMapSource: source,
    ...(map.id !== state.mapId && { floor: 'auto', trail: [], position: null,
      quaternion: null, headingDeg: null, positionAt: null, lastFile: null }) };
}

// 确认进图仍由游戏日志负责。不能复用进图事件，否则会触发开局提醒并清空队友状态。
function squadMapPatch(preview, state, mode, lookup, now = Date.now()) {
  if (!preview || preview.mode !== mode || preview.until <= now || state.raidActive ||
      state.preflight?.until > now || state.mapId === preview.mapId) return {};
  return mapChoicePatch(lookup(preview.mapId), state, 'squad');
}

module.exports = { previewEvent, recentPush, createSquadPreview, squadMapPatch, mapChoicePatch };
