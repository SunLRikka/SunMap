'use strict';

// node tools/walk-evidence.js [--logs <Logs>] [--shots <Screenshots>] [--watch] [--recheck]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { parseArgs } = require('node:util');
const { execFileSync } = require('node:child_process');
const { defaultScreenshotDir } = require('../src/screenshot-path');
const { SESSION_DIR_RE, RAIDCODE_TO_MAPID, RAIDCODE_TO_MAPKEY } = require('../src/constants');
const { parseLogLine, parseScreenshotFilename } = require('../src/parsers');
const { splitRaids } = require('./analyze-raid-trails');
const { anonymous, shotTime, sampledPath, buildWalkEvidence } = require('../src/walk-evidence');
const { decodeWalkRows } = require('../renderer/common/indoor-route');
const maps = require('../src/maps-data');
const root = path.resolve(__dirname,'..');
const output = path.join(root,'tmp-walk-evidence');
const codes = new Map([...Object.keys(RAIDCODE_TO_MAPKEY), ...Object.keys(RAIDCODE_TO_MAPID)].map(c=>[c.toLowerCase(),c]));
const relevant = new Set(['matching-start','matching-completed','scene-preset','network-game-create',
  'reconnect','game-started','profile-selected','transit']);

function discoverLogs() {
  for (const library of ['SteamLibrary','steam']) for (const drive of 'CDEFGHI') {
    const dir = path.join(drive+':\\',library,'steamapps','common','Escape from Tarkov','build','Logs');
    if (fs.existsSync(dir)) return dir;
  }
  return ['C:\\Battlestate Games\\EFT\\Logs','C:\\Games\\Escape from Tarkov\\Logs'].find(dir=>fs.existsSync(dir));
}

function discoverShots() {
  // Windows「文档」可能重定向到其他盘，用户目录里还留着旧空目录。
  if (process.platform === 'win32') {
    try {
      const documents = execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
        '[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; [Environment]::GetFolderPath("MyDocuments")'],
      {windowsHide:true,timeout:5000,encoding:'utf8'}).trim();
      const shots = defaultScreenshotDir(documents);
      if (fs.existsSync(shots)) return shots;
    } catch {}
  }
  return defaultScreenshotDir();
}

function readLog(file) {
  const events = [];
  for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
    const e = parseLogLine(line);
    if (!relevant.has(e?.type) || !Number.isFinite(e.ts)) continue;
    const raidCode = codes.get(e.raidCode?.toLowerCase());
    const sid = e.raidIdentity?.sid;
    events.push({ type:e.type, ts:e.ts, raidCode, ...(sid && {raidIdentity:{sid:anonymous(sid)}}) });
  }
  return events;
}

function updateSources(cache, logs, shots) {
  let changedLogs = 0, newShots = 0;
  for (const dir of fs.readdirSync(logs,{withFileTypes:true})) {
    const name = SESSION_DIR_RE.exec(dir.name)?.[1];
    if (!dir.isDirectory() || !name) continue;
    const [y,m,d,h,min,s] = name.split(/[._-]/).map(Number);
    const session = new Date(y,m-1,d,h,min,s).getTime();
    const folder = path.join(logs,dir.name);
    for (const f of fs.readdirSync(folder,{withFileTypes:true})) {
      if (!f.isFile() || !/(?:^| )application(?:_\d+)?\.log$/i.test(f.name)) continue;
      const full = path.join(folder,f.name), key = anonymous([dir.name,f.name]);
      const stat = fs.statSync(full);
      const stamp = [stat.size,stat.mtimeMs].join('/');
      if (cache.logs[key]?.stamp === stamp) continue;
      cache.logs[key] = { stamp, session, events:readLog(full) };
      changedLogs++;
    }
  }
  for (const f of fs.readdirSync(shots,{withFileTypes:true})) {
    if (!f.isFile() || !/\.png$/i.test(f.name)) continue;
    const key = anonymous(f.name);
    if (cache.shots[key]) continue;
    const p = parseScreenshotFilename(f.name);
    if (!p || ![p.x,p.y,p.z].every(Number.isFinite)) continue;
    // 不打开图片，不保留原名、完整路径、姿态或日志原文。已提取的点不会随游戏截图清理消失。
    const ts = shotTime(f.name,fs.statSync(path.join(shots,f.name)).mtimeMs);
    if (ts == null) continue;
    cache.shots[key] = { type:'shot', ts, x:p.x, y:p.y, z:p.z };
    newShots++;
  }
  return { changedLogs, newShots };
}

function navigation(detail) {
  const file = path.join(root,'data','navigation',detail.key+'.gz');
  if (maps.isVariantMap(detail) || !fs.existsSync(file)) return () => null;
  const bytes = zlib.gunzipSync(fs.readFileSync(file));
  const rows = decodeWalkRows(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  return sampledPath(detail, rows);
}

function writeJson(file, data) {
  const tmp = file+'.'+process.pid+'.tmp';
  try {
    fs.writeFileSync(tmp,JSON.stringify(data)+'\n',{mode:0o600});
    fs.renameSync(tmp,file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

function collect({logs,shots,out=output,recheck=false}) {
  if (!logs || !fs.statSync(logs,{throwIfNoEntry:false})?.isDirectory()) throw Error('未找到游戏日志，请指定 --logs');
  if (!shots || !fs.statSync(shots,{throwIfNoEntry:false})?.isDirectory()) throw Error('未找到截图目录，请指定 --shots');
  const cacheFile = path.join(out,'cache.json'), reportFile = path.join(out,'walks.json');
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile,'utf8')) : { schema:1, logs:{}, shots:{}, paths:{} };
  if (cache.schema!==1) throw Error('无法识别本地行走证据缓存');
  const changes = updateSources(cache,logs,shots);
  if (!recheck && !changes.changedLogs && !changes.newShots && fs.existsSync(reportFile)) {
    return { ...changes, ...cache.stats };
  }
  const events = [], sessions = new Set();
  for (const log of Object.values(cache.logs)) {
    if (!sessions.has(log.session)) events.push({type:'session',ts:log.session});
    sessions.add(log.session);
    events.push(...log.events);
  }
  const points = Object.values(cache.shots);
  const raids = splitRaids(events,points);
  maps.load(path.join(root,'data','maps-dump.json'));
  const paths = {};
  const report = buildWalkEvidence(raids, key=>maps.getById(key)||maps.getByKey(key), detail=>{
    let solve;
    return (a,b) => {
      const key = anonymous([detail.id,a.x,a.y,a.z,b.x,b.y,b.z]);
      if (!recheck && Object.hasOwn(cache.paths,key)) return paths[key]=cache.paths[key];
      solve ||= navigation(detail);
      const path = solve(a,b);
      return paths[key] = path && path.map(({x,y,z})=>({x,y,z}));
    };
  });
  cache.paths = paths;
  report.stats.unassigned = points.length-report.stats.points-report.stats.invalid;
  report.stats.maps = report.maps.length;
  cache.stats = report.stats;
  fs.mkdirSync(out,{recursive:true});
  writeJson(reportFile,report);
  writeJson(cacheFile,cache);
  return { ...changes, ...cache.stats };
}

if (require.main === module) {
  const { values } = parseArgs({options:{logs:{type:'string'},shots:{type:'string'},
    watch:{type:'boolean'},recheck:{type:'boolean'}}});
  const options = { logs:values.logs || discoverLogs(), shots:values.shots || discoverShots(), recheck:values.recheck };
  let initial = true;
  const run = () => {
    try {
      const summary = collect(options);
      if (initial || summary.newShots || summary.changedLogs) console.log(JSON.stringify(summary));
      initial = options.recheck = false;
    } catch (err) {
      console.error(err.code || (err.message.startsWith('未找到') ? err.message : '行走证据提取失败，请检查本地缓存和数据版本'));
      if (!values.watch) process.exitCode = 1;
    }
  };
  run();
  if (values.watch) setInterval(run,60000);
}
module.exports = { collect, updateSources };
