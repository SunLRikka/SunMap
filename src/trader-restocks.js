'use strict';

const { TRADER_IDS } = require('../renderer/common/player-state');
const { DEFAULT_LEAD, MAX_LEAD, DEFAULT_VOLUME, validSound, validVolume } = require('../renderer/common/restock-contract');
const { isMode, UPSTREAM_MODE } = require('./game-mode');
const IDS = Object.values(TRADER_IDS);
const MIN = 60000;
const HOUR = 60 * MIN;

// 只记上游下一次补货。各商人的间隔会变化，过时后不能按上次间隔无限滚动。
function readTimes(source, at) {
  const times = {};
  for (const trader of Object.values(source?.traders || source || {})) {
    if (!IDS.includes(trader?.id)) continue;
    const n = Date.parse(trader.resetTime);
    if (n > at && n < at + 48 * HOUR) times[trader.id] = n;
  }
  return times;
}

function createTraderRestocks({ getSettings, save, send, notify, now = Date.now, fetchImpl = (...args) => fetch(...args), log = () => {} }) {
  const records = mode => {
    if (!isMode(mode)) throw new Error('无效的商人模式');
    return (getSettings().traderRestocks ||= {})[mode] ||= { fetchedAt:0, traders:{} };
  };
  const inFlight = new Map();
  let timer, current, stopped = false;
  function get(mode) {
    const at = now();
    const record = records(mode);
    const traders = {};
    for (const id of IDS) {
      const t = record.traders[id];
      traders[id] = { enabled:t?.enabled === true, leadMinutes:t?.leadMinutes ?? DEFAULT_LEAD,
        sound:validSound(t?.sound) ? t.sound : 'default', nextAt:t?.nextAt > at ? t.nextAt : null };
    }
    return {mode, fetchedAt:record.fetchedAt, traders, volume:validVolume(record.volume) ? record.volume : DEFAULT_VOLUME};
  }
  function update(mode, patch, volume) {
    const record = records(mode);
    const entries = Object.entries(patch || {});
    if ((volume !== undefined && !validVolume(volume)) || (!entries.length && volume === undefined) ||
      !entries.every(([id,t]) => IDS.includes(id) && typeof t?.enabled === 'boolean' &&
      (t.sound === undefined || validSound(t.sound)) &&
      Number.isInteger(t.leadMinutes) && t.leadMinutes >= 0 && t.leadMinutes <= MAX_LEAD)) {
      throw new Error('请核对商人与提醒时间');
    }
    if (volume !== undefined) record.volume = volume;
    for (const [id,{enabled,leadMinutes,sound}] of entries) {
      const row = record.traders[id] ||= {};
      Object.assign(row, {enabled,leadMinutes});
      if (sound !== undefined) row.sound = sound;
    }
    return changed(mode);
  }
  function changed(mode) {
    save();
    const view = get(mode);
    send(view);
    if (current === mode) tick();
    return view;
  }
  function accept(mode, source, at) {
    const record = records(mode);
    if (!Number.isFinite(at) || at <= record.fetchedAt || at > now()+MIN) return false;
    const times = readTimes(source,at);
    if (!Object.keys(times).length) return false;
    if (current === mode) tick(); // 到点时新一批时间可能先于本地定时器到达。
    for (const [id,nextAt] of Object.entries(times)) {
      const t = record.traders[id] ||= {};
      // 秒级校时仍属于原批次，避免同一批补货提醒两次。
      if (t.alertedAt && Math.abs(t.alertedAt - nextAt) < 2*MIN) t.alertedAt = nextAt;
      t.nextAt = nextAt;
    }
    record.fetchedAt = at;
    changed(mode);
    return true;
  }
  function tick() {
    clearTimeout(timer);
    if (stopped || !current) return;
    const at = now();
    const due = [];
    let wait = MIN;
    for (const [id,t] of Object.entries(records(current).traders)) {
      if (!IDS.includes(id) || !t.enabled || !Number.isFinite(t.nextAt) || t.alertedAt === t.nextAt || t.nextAt < at - MIN) continue;
      const delta = t.nextAt - (t.leadMinutes ?? DEFAULT_LEAD) * MIN - at;
      if (delta > 0) { wait = Math.min(wait,delta); continue; }
      t.alertedAt = t.nextAt;
      due.push({id, nextAt:t.nextAt, remaining:Math.max(0,Math.ceil((t.nextAt-at)/MIN))});
    }
    if (due.length) {
      save();
      try { notify(current,due); } catch (e) { log(e.message); }
    }
    timer = setTimeout(tick,wait);
    timer.unref?.();
  }
  function select(mode) {
    if (!isMode(mode)) return;
    current = mode;
    tick();
  }
  // 只有关闭行情同步或其连续失败时需要单独查询。失败同样遵守一小时冷却。
  async function sync(mode) {
    if (stopped || !isMode(mode) || inFlight.has(mode)) return;
    const record = records(mode);
    const at = now();
    if (at - Math.max(record.fetchedAt || 0,record.attempt || 0) < HOUR) return;
    record.attempt = at;
    save();
    const controller = new AbortController();
    inFlight.set(mode,controller);
    const timeout = setTimeout(()=>controller.abort(),15000);
    try {
      const response = await fetchImpl('https://json.tarkov.dev/' + UPSTREAM_MODE[mode] + '/traders', {signal:controller.signal});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const json = await response.json();
      if (!stopped) accept(mode, json.data || json, at);
    } catch (e) { if (!stopped) log(e.message); }
    finally { clearTimeout(timeout); inFlight.delete(mode); }
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    for (const controller of inFlight.values()) controller.abort();
  }
  return { get, update, accept, select, sync, stop, tick };
}

module.exports = { createTraderRestocks, readTimes };
