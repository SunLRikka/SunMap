'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { directoryHealth, screenshotKey } = require('./game-input-health');
const { parseScreenshotFilename } = require('./parsers');
const { SESSION_DIR_RE } = require('./constants');

const MAX_BYTES = 1024 * 1024;
const RECENT = 30 * 86400000;
const result = (status, message, fields = {}) => ({status,message,...fields});

// 检测只需要当前绑定。限制实际读取字节数，不能仅依赖打开文件前的大小，也不把配置内容带进错误信息。
async function readSmallFile(file) {
  const handle = await fs.open(file,'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES) return null;
    const buffer = Buffer.alloc(stat.size+1);
    let n = 0;
    while (n < buffer.length) {
      const {bytesRead} = await handle.read(buffer,n,buffer.length-n,n);
      if (!bytesRead) break;
      n += bytesRead;
    }
    return n === stat.size ? buffer.toString('utf8',0,n).replace(/^\uFEFF/,'') : null;
  } finally { await handle.close(); }
}

function parseScreenshotBinding(settings) {
  if (!Array.isArray(settings?.keyBindings)) return result('invalid','无法识别游戏键位配置，请手动捕获。');
  const actions = settings.keyBindings.filter(v=>v?.keyName==='MakeScreenshot');
  const ambiguous = () => result('ambiguous','游戏截图键有多个绑定，请手动捕获要使用的按键。');
  if (actions.length > 1) return ambiguous();
  const action = actions[0];
  if (!action) return result('missing','未找到游戏截图键设置，请手动捕获。');
  if (action.pressType !== 'Press') return result('gesture','截图动作不是单击，请在游戏内核对按键方式。');
  if (!Array.isArray(action.variants) || action.variants.some(v=>!Array.isArray(v?.keyCode)))
    return result('invalid','无法识别截图键绑定，请手动捕获。');
  const bindings = action.variants.map(v=>v.keyCode).filter(keys=>keys.length);
  if (!bindings.length) return result('unset','游戏截图键未绑定。');
  if (bindings.length > 1) return ambiguous();
  if (bindings[0].length > 1) return result('combination','游戏使用组合键截图，当前仅支持单键。');
  const raw = bindings[0][0];
  const digits = typeof raw === 'string' && /^(Alpha|Keypad)(\d)$/.exec(raw);
  const code = typeof raw === 'string' && (/^[A-Z]$/i.test(raw) ? 'Key'+raw.toUpperCase()
    : digits ? (digits[1]==='Alpha'?'Digit':'Numpad')+digits[2]
    : raw === 'Print' ? 'PrintScreen' : raw);
  const key = screenshotKey(code);
  if (!key || key.includes('+')) return result('unsupported','暂不支持该截图键，请手动捕获。');
  return result('ok','已读取游戏保存的键位。游戏可能尚未应用，请核对后确认。',{key});
}

async function readScreenshotBinding(appData) {
  try {
    const contents = await readSmallFile(path.join(appData,'Battlestate Games','Escape from Tarkov','Settings','Control.ini'));
    if (contents == null) return result('invalid','游戏键位文件过大或正在写入，请稍后重试。');
    return parseScreenshotBinding(JSON.parse(contents));
  } catch (error) {
    if (error.code === 'ENOENT') return result('missing','未找到 Control.ini，请先在游戏内保存键位或手动捕获。');
    if (error instanceof SyntaxError) return result('invalid','游戏键位文件格式异常，请手动捕获。');
    return result('unreadable','无法读取游戏键位文件，请检查权限或手动捕获。');
  }
}

function steamLibraryPaths(text) {
  const libraries = new Set();
  for (const m of String(text || '').matchAll(/^\s*"(?:path|\d+)"\s+"([^"]+)"/gmi)) {
    const root = m[1].replaceAll('\\\\','\\');
    if (/^[A-Z]:[\\/]/i.test(root)) libraries.add(root);
  }
  return [...libraries];
}

async function steamGameRoots(installations) {
  const libraries = new Set(installations.filter(Boolean));
  await Promise.all([...libraries].map(async root=>{
    const file = path.join(root,'steamapps','libraryfolders.vdf');
    const text = await readSmallFile(file).catch(()=>null);
    for (const lib of steamLibraryPaths(text)) libraries.add(lib);
  }));
  return [...libraries].map(lib=>path.join(lib,'steamapps','common','Escape from Tarkov'));
}

// 只看文件名、大小和修改时间，不打开游戏截图与战局日志。空目录能用于新安装，但不能据此认定监听正常。
async function lastActivity(kind,dir) {
  const files = await fs.readdir(dir,{withFileTypes:true});
  let candidates;
  if (kind === 'logs') {
    const latest = files.filter(f=>f.isDirectory() && SESSION_DIR_RE.test(f.name)).map(f=>({
      name:f.name, time:SESSION_DIR_RE.exec(f.name)[1].split(/\D/).map(n=>n.padStart(2,'0')).join(''),
    })).sort((a,b)=>b.time.localeCompare(a.time)).slice(0,8);
    candidates = (await Promise.all(latest.map(async ({name})=>{
      const root = path.join(dir,name);
      const logs = await fs.readdir(root,{withFileTypes:true}).catch(()=>[]);
      return logs.filter(f=>f.isFile() && /(?:^| )application(?:_\d+)?\.log$/i.test(f.name)).map(f=>path.join(root,f.name));
    }))).flat();
  } else {
    candidates = files.filter(f=>f.isFile() && parseScreenshotFilename(f.name)).map(f=>f.name)
      .sort().reverse().slice(0,12).map(name=>path.join(dir,name));
  }
  const stamps = await Promise.all(candidates.map(async file=>{
    const info = await fs.stat(file).catch(()=>null);
    return info?.size ? info.mtimeMs : 0;
  }));
  return Math.max(0,...stamps);
}

async function detectDirectory(kind, paths, now) {
  const unique = new Map();
  for (const dir of paths) {
    if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir)) continue;
    const resolved = path.resolve(dir);
    if (path.basename(resolved).toLowerCase() !== (kind==='logs'?'logs':'screenshots')) continue;
    unique.set(resolved.toLowerCase(),resolved);
  }
  const checked = await Promise.all([...unique.values()].map(async dir=>{
    const health = await directoryHealth(dir);
    if (health.status !== 'ok') return health;
    try { return {...health,at:await lastActivity(kind,dir)}; }
    catch { return {...health,status:'unreadable'}; }
  }));
  const readable = checked.filter(c=>c.status==='ok');
  if (!readable.length) return checked.some(c=>c.status==='unreadable')
    ? result('unreadable','目录无法读取，请检查访问权限或手动选择。')
    : result('missing','未找到目录，请手动选择。');
  // 扫描期间游戏可能还在写入。结束后再取时间，兼容 Windows 文件时间与系统时钟的秒内差异。
  now ??= Date.now();
  const active = readable.filter(c=>c.at>0 && c.at<=now+1000 && now-c.at<=RECENT);
  const chosen = active.length===1 ? active[0] : readable.length===1 ? readable[0] : null;
  if (!chosen) return result('ambiguous','发现 '+readable.length+' 个可读目录，无法唯一判断，请手动选择。');
  const type = kind === 'logs' ? '游戏运行日志' : '含坐标截图';
  const evidence = active.length ? 'active' : chosen.at ? 'historic' : 'readable';
  return result('ok','目录可读，'+(active.length ? '近 30 天有' : '近 30 天未发现')+type+'。',{path:chosen.path,evidence});
}

async function scanGameInputs({logsCandidates=[],shotCandidates=[],steam=[],settings={},appData} = {}) {
  const roots = await steamGameRoots(steam);
  const [logs,shots,key] = await Promise.all([
    detectDirectory('logs',[settings.logsPath,...logsCandidates,...roots.flatMap(root=>[path.join(root,'build','Logs'),path.join(root,'Logs')])]),
    detectDirectory('shots',[settings.screenshotsPath,...shotCandidates,...roots.flatMap(root=>[path.join(root,'build','Screenshots'),path.join(root,'Screenshots')])]),
    readScreenshotBinding(appData),
  ]);
  return {logs,shots,key};
}

module.exports = { parseScreenshotBinding,readScreenshotBinding,steamLibraryPaths,detectDirectory,scanGameInputs };
