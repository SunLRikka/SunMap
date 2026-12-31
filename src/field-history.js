'use strict';

// 只在独立工作线程扫历史。只读截图文件名和时间，不解码图片，也不在主线程枚举游戏目录。
const fs = require('node:fs');
const path = require('node:path');
const { parentPort, workerData } = require('node:worker_threads');
const { SESSION_DIR_RE } = require('./constants');
const { parseLogLine } = require('./parsers');
const { createProfileTracker } = require('./raid-role');
const { readLogHead } = require('./quest-events');
const { modeFromSessionToken, modeFromGatewayHost } = require('./game-mode');
const { records, pushObject, saleFromPush, networkEvent, observation, completedRaids, assignShots } = require('./field-events');
const { travelProfile } = require('../renderer/common/travel-time');

function list(dir) {
  if (!dir) return [];
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

// 旧日志没有切档时间。如果出现多个档的网关，就无法安全地把整场会话分给其中一档。
function legacyMode(dir, files) {
  const modes = new Set();
  for (const file of files) {
    if (!file.isFile() || !/(?:^| )backend_\d+\.log$/i.test(file.name)) continue;
    const head = readLogHead(path.join(dir, file.name));
    for (const [, host] of head.matchAll(/https:\/\/(gw-[a-z0-9-]+\.escapefromtarkov\.com)\b/gi)) {
      modes.add(modeFromGatewayHost(host));
    }
  }
  return modes.size === 1 ? [...modes][0] : null;
}

function readHistory({ logs, shots, mapIds, scanSales, scanRaids, scanNetwork, readPositions }) {
  const sales = new Map(), raids = new Map(), snapshots = [];
  const dirs = list(logs).filter(d => d.isDirectory() && SESSION_DIR_RE.test(d.name));
  const resolveMap = code => mapIds[String(code).toLowerCase()] || null;
  let partial = false;
  for (const d of dirs) {
    const dir = path.join(logs, d.name);
    const version = SESSION_DIR_RE.exec(d.name)[2];
    const season = /^1\.4\./.test(version) ? 2 : /^1\.3\./.test(version) ? 1 : null;
    const events = [], net = [], pending = [], timeline = [];
    let track = createProfileTracker(), incomplete = false;
    const files = list(dir).sort((a,b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    for (const entry of files) {
      if (!entry.isFile()) continue;
      const type = entry.name.match(/(?:^| )(application|push-notifications|network-connection)_\d+\.log$/i)?.[1]?.toLowerCase();
      if (!(type === 'application' && (scanRaids || scanSales) || type === 'push-notifications' && scanSales ||
        type === 'network-connection' && scanNetwork)) continue;
      const file = path.join(dir, entry.name);
      let text;
      try {
        if (fs.statSync(file).size > 32 * 1024 * 1024) {
          partial = true;
          if (type === 'application') incomplete = true;
          continue;
        }
        text = fs.readFileSync(file, 'utf8');
      } catch {
        partial = true;
        if (type === 'application') incomplete = true;
        continue;
      }
      if (type === 'application') {
        for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
          if (!scanRaids && !line.includes('Session mode:')) continue;
          const e = parseLogLine(line);
          if (e?.type === 'session-mode' && Number.isFinite(e.ts)) {
            const mode = modeFromSessionToken(e.mode);
            if (mode !== timeline.at(-1)?.mode) track = createProfileTracker();
            timeline.push({ ts: e.ts, mode });
          }
          track(line, e);
          if (e) events.push(e);
        }
      } else if (type === 'push-notifications') {
        for (const { at, body } of records(text)) {
          if (!body.includes('soldItem')) continue;
          const sale = saleFromPush(pushObject(body), season);
          if (!sale) continue;
          pending.push({ sale, at });
        }
      } else {
        for (const row of records(text)) {
          const event = networkEvent(row);
          if (event) net.push(event);
        }
      }
    }
    // 任务时间线只看日志头尾、按秒取整，并会用首档回填早期事件。这里必须保留同秒切档的先后。
    // 缺失整段应用日志时无法排除中途换档，不能把前一档沿用到后面的成交和截图。
    if (incomplete) continue;
    if (!timeline.length) timeline.push({ ts: 0, mode: legacyMode(dir, files) });
    timeline.sort((a, b) => a.ts - b.ts);
    const modeFor = at => timeline.findLast(e => e.ts <= at)?.mode;
    for (const { sale, at } of pending) {
      const mode = modeFor(at);
      if (mode && !sales.has(sale.id)) sales.set(sale.id, { ...sale, mode });
    }
    net.sort((a,b) => a.at - b.at);
    for (const raid of completedRaids(events, net, resolveMap, modeFor)) raids.set(raid.id, raid);
  }
  const matches = [...raids.values()].sort((a, b) => b.end - a.end);
  if (readPositions && matches.length) {
    for (const f of list(shots)) {
      if (!f.isFile() || !/^\d{4}-\d\d-\d\d\[/.test(f.name)) continue;
      try {
        const shot = observation(f.name, fs.statSync(path.join(shots, f.name)).mtimeMs);
        if (shot) snapshots.push(shot);
      } catch { partial = true; }
    }
    assignShots(matches, snapshots);
  }
  const profiles = {};
  for (const mode of new Set(matches.map(r => r.mode))) {
    const eligible = matches.filter(r => r.mode === mode && r.role === 'pmc' && r.shots.length);
    const profile = travelProfile(eligible);
    // 每张地图独立过相同的样本门槛，仅传速度摘要，切图不用重读截图目录。
    if (profile) {
      const byMap = new Map();
      for (const raid of eligible) {
        if (!byMap.has(raid.mapId)) byMap.set(raid.mapId, []);
        byMap.get(raid.mapId).push(raid);
      }
      profile.byMap = Object.fromEntries([...byMap].map(([id,rs])=>[id,travelProfile(rs)]).filter(([,p])=>p));
    }
    profiles[mode] = profile;
  }
  return { available: dirs.length > 0, partial, sales: [...sales.values()].sort((a,b) => b.at - a.at), raids: matches, profiles };
}

if (parentPort && workerData?.fieldHistory) parentPort.postMessage(readHistory(workerData));
module.exports = { readHistory };
