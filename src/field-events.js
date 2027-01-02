'use strict';

const { createHash } = require('node:crypto');
const { parseScreenshotFilename } = require('./parsers');
const { quaternionToEuler } = require('./projection');
const { isMode } = require('./game-mode');

const currencies = new Map([
  ['5449016a4bdc2d6f028b456f', 'RUB'], ['5696686a4bdc2da3298b456a', 'USD'], ['569668774bdc2da2298b4568', 'EUR'],
]);
const digest = s => createHash('sha256').update(s).digest('hex').slice(0, 32);
const count = n => Number.isSafeInteger(n) && n > 0;

// 推送体可以跨多行，时间戳是游戏本地时间。截取日志尾部时丢弃不完整的第一条。
function* records(text) {
  const re = /^\uFEFF?(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?)\|[^|\r\n]*\|[^|\r\n]*\|[^|\r\n]*\|/gm;
  let m = re.exec(text);
  while (m) {
    const start = re.lastIndex, at = new Date(m[1].replace(' ', 'T')).getTime();
    m = re.exec(text);
    if (Number.isFinite(at)) yield { at, body: text.slice(start, m?.index ?? text.length) };
  }
}

function pushObject(body) {
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
}

// RagfairOfferSold 与收款邮件没有可靠的一一对应关系。永远只记有原币种明细的邮件。
function saleFromPush(push, season) {
  const m = push?.message;
  if (push?.type !== 'new_message' || m?.type !== 4 || typeof m._id !== 'string' || !m._id ||
      !count(m.dt) || !Number.isSafeInteger(m.dt * 1000) || !Array.isArray(m.items?.data)) return null;
  const { soldItem, itemCount } = m.systemData || {};
  if (!/^[a-f0-9]{24}$/i.test(soldItem) || !count(itemCount)) return null;
  let amount = 0, currency;
  for (const item of m.items.data) {
    const unit = currencies.get(item?._tpl), n = item?.upd?.StackObjectsCount;
    if (!unit || (currency && unit !== currency) || !count(n)) return null;
    currency = unit;
    amount += n;
  }
  if (!count(amount)) return null;
  const at = m.dt * 1000;
  const expiry = count(m.maxStorageTime) ? at + m.maxStorageTime * 1000 : null;
  return { id: digest('sale/' + m._id), itemId: soldItem, qty: itemCount, currency, amount, at,
    expiresAt: Number.isSafeInteger(expiry) ? expiry : null, season };
}

function networkEvent({ at, body }) {
  if (/^Timeout\b/.test(body)) return { at, timeout: true };
  if (!/^Statistics\b/.test(body)) return null;
  const stats = {};
  for (const key of ['rtt', 'lose', 'sent', 'received']) {
    const match = new RegExp('\\b' + key + '\\s*[:=]\\s*(-?\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?)', 'i').exec(body);
    const value = Number(match?.[1]);
    stats[key] = Number.isFinite(value) ? Math.max(0, value) : null;
  }
  return Object.values(stats).some(Number.isFinite) ? { at, stats } : null;
}

function validShotTime(name, at) {
  const m = /^(\d{4}-\d\d-\d\d)\[(\d\d)-(\d\d)\]/.exec(name);
  const minute = m && Date.parse(m[1] + 'T' + m[2] + ':' + m[3]);
  return Number.isFinite(at) && Number.isFinite(minute) && at >= minute - 2000 && at < minute + 65000;
}

function observation(name, at) {
  if (!validShotTime(name, at)) return null;
  const p = parseScreenshotFilename(name);
  if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) return null;
  return { x: p.x, y: p.y, z: p.z, yaw: p.quaternion?.every(Number.isFinite) ? quaternionToEuler(p.quaternion)[0] : null, at };
}

// 同一会话可能切档、换图或重连。只有成对出现的起止信号才能用来归档，回档不代表幸存。
function completedRaids(events, network, resolveMap, modeAt) {
  const raids = [];
  let mapId, role, active;
  for (const e of events.sort((a, b) => a.ts - b.ts)) {
    if (!Number.isFinite(e.ts)) continue;
    if (['profile-selected', 'matching-start', 'matching-completed', 'transit', 'scene-preset', 'session-mode', 'reconnect'].includes(e.type)) {
      if (active && ['profile-selected', 'transit'].includes(e.type) && e.ts > active.start && e.ts - active.start <= 7200000) {
        const range = network.filter(n => n.at >= active.start && n.at <= e.ts);
        const stats = range.findLast(n => n.stats)?.stats;
        const timeouts = range.filter(n => n.timeout).length;
        active.end = e.ts;
        if (e.type === 'transit') active.transit = true;
        active.network = stats || timeouts ? { ...stats, timeouts } : null;
        raids.push(active);
      }
      active = mapId = role = null;
    }
    if (e.raidCode) mapId = resolveMap(e.raidCode);
    if (e.raidRole === 'pmc' || e.raidRole === 'scav') role = e.raidRole;
    if (e.type === 'game-started' && mapId) {
      const mode = modeAt(e.ts);
      active = isMode(mode) ? { id: digest([mode, mapId, e.ts].join('/')), mode, mapId, role,
        start: e.ts, shots: [] } : null;
    }
  }
  return raids;
}

function assignShots(raids, shots) {
  const ordered = [...raids].sort((a, b) => a.start - b.start);
  const active = new Set();
  let i = 0;
  for (const p of shots.sort((a, b) => a.at - b.at)) {
    while (i < ordered.length && ordered[i].start <= p.at) active.add(ordered[i++]);
    for (const r of active) if (r.end <= p.at) active.delete(r);
    // 日志副本或时钟异常可能造成交叠，歧义帧不归局。
    if (active.size === 1) active.values().next().value.shots.push(p);
  }
}

module.exports = { records, pushObject, saleFromPush, networkEvent, validShotTime, observation, completedRaids, assignShots };
