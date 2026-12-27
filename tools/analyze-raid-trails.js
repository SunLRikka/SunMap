'use strict';

// 离线复盘，不触碰游戏设置、日志或原图。只输出汇总，不输出账号、战局标识和文件名。
// node tools/analyze-raid-trails.js "<游戏 Logs 目录>" "<Screenshots 目录>" [--hud] [--field]
// --hud 需 Python 和 Pillow。原图不支持、HUD 隐藏或截图损坏时，只统计坐标。
// --field 按距离、朝向和高度筛选值得核图的容器与文件。只输出已收录点位和计数。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parseLogLine, parseScreenshotFilename } = require('../src/parsers');
const { quaternionToEuler } = require('../src/projection');
const { SESSION_DIR_RE, RAIDCODE_TO_MAPID, RAIDCODE_TO_MAPKEY } = require('../src/constants');
const { travelSeconds } = require('../renderer/common/travel-time');

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round = n => Number(n.toFixed(2));
function distribution(values) {
  values.sort((a, b) => a - b);
  const q = p => {
    const i = (values.length - 1) * p;
    const lo = Math.floor(i), hi = Math.ceil(i);
    return round(values[lo] + (values[hi] - values[lo]) * (i - lo));
  };
  return values.length ? { n: values.length, p25: q(.25), median: q(.5), p75: q(.75) } : { n: 0 };
}

function splitRaids(events, shots) {
  let code, identity, current, mode;
  const raids = [];
  for (const e of [...events, ...shots].sort((a, b) => a.ts - b.ts)) {
    if (e.type === 'session-mode') mode = e.mode;
    if (['session', 'profile-selected', 'matching-start', 'matching-completed', 'transit', 'scene-preset'].includes(e.type)) {
      current = identity = code = null;
      if (e.type === 'session') mode = null;
    }
    if (e.type === 'network-game-create' || e.type === 'reconnect') {
      // 读档期间不连线，只有完整编号才能将两次进场计作同一局。
      current = null;
      identity = e.raidIdentity?.sid;
    }
    if (e.raidCode) code = e.raidCode;
    if (e.type === 'game-started') {
      const map = RAIDCODE_TO_MAPID[code] || RAIDCODE_TO_MAPKEY[code];
      current = map ? { map, mode, identity, start: e.ts, points: [] } : null;
      if (current) raids.push(current);
    }
    if (current && e.type === 'shot' && e.ts - current.start < 7200000) current.points.push(e);
  }
  return raids.filter(r => r.points.length);
}

function samples(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dt = (b.ts - a.ts) / 1000, meters = distance(a, b);
    // 6～10 秒采样留两秒抖动。漏帧和重连中间走了什么无法判断，禁止补直线。
    if (!(dt >= .2 && dt <= 12 && meters / dt <= 10)) continue;
    const ds = Number.isFinite(a.stamina) && Number.isFinite(b.stamina) ? (b.stamina - a.stamina) / dt : null;
    out.push({ a, b, dt, meters, speed: meters / dt, ds });
  }
  return out;
}

function journeys(steps) {
  const trips = [];
  // 每段独立，起点之后连续移动至少一分钟，直线距离占折线的 85% 以上。
  for (let i = 0; i < steps.length; i++) {
    let length = 0, seconds = 0;
    for (let j = i; j < steps.length; j++) {
      const step = steps[j];
      if (step.speed < 1 || (j > i && steps[j - 1].b !== step.a)) break;
      length += step.meters;
      seconds += step.dt;
      if (seconds < 60) continue;
      const meters = distance(steps[i].a, step.b);
      if (meters >= length * .85) {
        // 估时只能使用出发前的样本，不能偷看之后一分钟的速度。
        const prev = steps[i - 1];
        const speed = prev?.b === steps[i].a ? prev.speed : 0;
        trips.push({ meters, seconds, speed });
        i = j;
      }
      break;
    }
  }
  return trips;
}

function longestRun(groups) {
  let best = null;
  for (const steps of groups) {
    let run, last;
    for (const s of steps) {
      if (s.speed < 4.75 || !(s.ds < 0)) { last = null; continue; }
      if (last !== s.a) run = { seconds: 0, meters: 0, fromPct: round(s.a.stamina * 100), intervals: 0 };
      last = s.b;
      run.seconds += s.dt;
      run.meters += s.meters;
      run.intervals++;
      if (!best || run.seconds > best.seconds) best = { ...run, toPct: round(last.stamina * 100) };
    }
  }
  return best && { ...best, seconds: round(best.seconds), meters: round(best.meters) };
}

function summarize(raids) {
  const groups = raids.map(r => samples(r.points));
  const steps = groups.flat(), trips = groups.flatMap(journeys);
  const sprint = steps.filter(s => s.dt >= 3 && s.speed >= 4.75 && s.ds < 0 && s.b.stamina > .04);
  const recovery = steps.filter(s => s.dt >= 4 && s.speed >= 2.3 && s.speed <= 2.8 &&
    s.ds > .001 && s.b.stamina > .1 && s.b.stamina < .98);
  const resting = steps.filter(s => s.dt >= 4 && s.speed < .5 &&
    s.ds > .001 && s.b.stamina > .1 && s.b.stamina < .98);
  const errors = estimate => distribution(trips.map(t => Math.abs(estimate(t.meters, t.speed) - t.seconds)));
  function totals(list) {
    const seconds = list.reduce((sum, s) => sum + s.dt, 0);
    const meters = list.reduce((sum, s) => sum + s.meters, 0);
    const slow = list.filter(s => s.speed < .5).reduce((sum, s) => sum + s.dt, 0);
    return { intervals: list.length, meters: round(meters), seconds: round(seconds),
      mps: seconds ? round(meters / seconds) : null, lowDisplacementPct: seconds ? round(slow / seconds * 100) : null };
  }
  return {
    segments: raids.length, raids: new Set(raids.map(r => r.identity || r)).size,
    positioned: raids.reduce((n, r) => n + r.points.length, 0),
    staminaReadings: raids.reduce((n, r) => n + r.points.filter(p => Number.isFinite(p.stamina)).length, 0),
    sampleSeconds: distribution(steps.map(s => s.dt)),
    total: totals(steps), moving: totals(steps.filter(s => s.speed >= 1)),
    maps: Object.fromEntries([...new Set(raids.map(r => r.map))].map(map =>
      [map, totals(groups.filter((_, i) => raids[i].map === map).flat())])),
    sprintMps: distribution(sprint.map(s => s.speed)),
    longestObservedRun: longestRun(groups),
    projectedSprintSeconds: distribution(sprint.map(s => -1 / s.ds)),
    projectedSprintMeters: distribution(sprint.map(s => -s.speed / s.ds)),
    walkingRecoveryPctPerSec: distribution(recovery.map(s => 100 * s.ds)),
    lowDisplacementRecoveryPctPerSec: distribution(resting.map(s => 100 * s.ds)),
    sustainedMps: distribution(trips.map(t => t.meters / t.seconds)),
    previousEtaErrorSec: errors((d, v) => d / (v > .2 ? v : 4.5)), etaErrorSec: errors(travelSeconds),
  };
}

// 站在箱前不代表打开过。仅列出待查看的候选，不能据此推断刷新率或掉落物。
function fieldCandidates(raids, lookup, season) {
  const byMap = new Map();
  for (const raid of raids) {
    if (!byMap.has(raid.map)) {
      const map = lookup(raid.map);
      const list = (map?.lootContainers || []).map(c => ({
        group: 'loot:' + c.lootContainer?.normalizedName, name: c.lootContainer?.name, position: c.position,
      }));
      if (map && season?.season === 2) {
        for (const p of season.maps[map.id]?.points || []) {
          const { x, y, z } = p;
          list.push({ group: 'season:' + p.type, name: season.types[p.itemId]?.name, position: { x, y, z } });
        }
      }
      byMap.set(raid.map, list.filter(c => c.position && [c.position.x, c.position.y, c.position.z].every(Number.isFinite)));
    }
    for (const p of raid.points) {
      if (p.quaternion?.length !== 4 || !p.quaternion.every(Number.isFinite) || !Number.isFinite(p.y)) continue;
      const yaw = quaternionToEuler(p.quaternion)[0] * Math.PI / 180;
      for (const c of byMap.get(raid.map)) {
        const dx = c.position.x - p.x, dz = c.position.z - p.z;
        if (Math.abs(c.position.y - p.y) > 1.8 || Math.abs(dx) > 2.2 || Math.abs(dz) > 2.2) continue;
        const meters = Math.hypot(dx, dz);
        // 近到脚边时朝向误差很大。社区赛季文件坐标还可能记录的是拾取站位（森林机头实测差约 0.9 米）。
        const near = c.group.startsWith('season:') ? 1 : .6;
        if (!(meters <= 2.2) || (meters > near && Math.cos(Math.atan2(dx, dz) - yaw) < Math.SQRT1_2)) continue;
        (c.visits ||= new Set()).add(raid.identity || raid);
        c.frames = (c.frames || 0) + 1;
      }
    }
  }
  return [...byMap].flatMap(([map, list]) => list.filter(c => c.visits)
    .map(({ visits, ...c }) => ({ map, ...c, raids: visits.size })))
    .sort((a, b) => b.raids - a.raids || b.frames - a.frames);
}

function readBatch(logs, dir, hud = false) {
  const shots = [];
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!file.isFile()) continue;
    const p = parseScreenshotFilename(file.name);
    if (!p || ![p.x, p.y, p.z].every(Number.isFinite)) continue;
    const ts = fs.statSync(path.join(dir, file.name)).mtimeMs;
    const stamp = /^(\d{4}-\d\d-\d\d)\[(\d\d)-(\d\d)\]/.exec(file.name);
    // 复制文件时修改时间可能被改写，不能拿今天的时间去对昨天的局。
    if (!stamp || Math.abs(ts - Date.parse(stamp[1] + 'T' + stamp[2] + ':' + stamp[3])) > 65000) continue;
    shots.push({ ...p, type: 'shot', ts });
  }
  if (!shots.length) return [];
  const first = shots.reduce((v, p) => Math.min(v, p.ts), Infinity);
  const last = shots.reduce((v, p) => Math.max(v, p.ts), -Infinity);
  const events = [];
  for (const session of fs.readdirSync(logs, { withFileTypes: true })) {
    const name = SESSION_DIR_RE.exec(session.name)?.[1];
    if (!session.isDirectory() || !name) continue;
    const [y, m, d, h, minute, s] = name.split(/[._-]/).map(Number);
    const ts = new Date(y, m - 1, d, h, minute, s).getTime();
    if (ts > last) continue;
    events.push({ type: 'session', ts });
    const folder = path.join(logs, session.name);
    for (const file of fs.readdirSync(folder).filter(f => /application_\d+\.log$/i.test(f))) {
      const full = path.join(folder, file);
      if (fs.statSync(full).mtimeMs < first) continue;
      for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
        const e = parseLogLine(line);
        if (Number.isFinite(e?.ts)) events.push(e);
      }
    }
  }
  const raids = splitRaids(events, shots);
  if (hud) {
    const points = raids.flatMap(r => r.points);
    const input = JSON.stringify(points.map(p => path.join(dir, p.file)));
    const bars = JSON.parse(execFileSync('python', [path.join(__dirname, 'raid-stamina.py')], { input, maxBuffer: 16 << 20 }));
    points.forEach((p, i) => { p.stamina = bars[i]; });
  }
  return raids;
}

if (require.main === module) {
  const [logs, dir, ...flags] = process.argv.slice(2);
  if (!logs || !dir) throw new Error('node tools/analyze-raid-trails.js <Logs> <Screenshots> [--hud] [--field]');
  const raids = readBatch(logs, dir, flags.includes('--hud'));
  const result = summarize(raids);
  if (flags.includes('--field')) {
    const maps = require('../src/maps-data');
    maps.load(path.join(__dirname, '../data/maps-dump.json'));
    result.fieldCandidates = fieldCandidates(raids, key => maps.getById(key) || maps.getByKey(key), require('../data/season-2.json'));
  }
  console.log(JSON.stringify(result, null, 2));
}
module.exports = { splitRaids, samples, journeys, summarize, readBatch, fieldCandidates };
