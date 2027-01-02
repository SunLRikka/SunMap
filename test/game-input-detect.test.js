'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {parseScreenshotBinding,readScreenshotBinding,steamLibraryPaths,detectDirectory,scanGameInputs} = require('../src/game-input-detect');
const {checkScreenshotConflict} = require('../src/screenshot-conflict');

const binding = (...variants) => ({keyBindings:[{keyName:'MakeScreenshot',pressType:'Press',variants:variants.map(keyCode=>({keyCode}))}]});
async function fixture(t) {
  const base=path.resolve(__dirname,'../test-artifacts');
  await fs.mkdir(base,{recursive:true});
  const root=await fs.mkdtemp(path.join(base,'game-input-'));
  t.after(async()=>{
    assert.equal(path.dirname(root),base);
    await fs.rm(root,{recursive:true,force:true});
  });
  return root;
}

test('只接受单次按下的一个白名单按键，跳过空候选并保留组合、未知及多绑定原因',()=>{
  for(const [raw,key] of [['M','KeyM'],['Alpha7','Digit7'],['Keypad3','Numpad3'],['PrintScreen','PrintScreen'],['F1','F1'],['F12','F12']])
    assert.equal(parseScreenshotBinding(binding([raw],[])).key,key);
  const nonPress=binding(['M']);
  nonPress.keyBindings[0].pressType='DoubleClick';
  for (const [data,status] of [[binding(['M'],['P']),'ambiguous'],[binding(['LShift','M']),'combination'],
    [binding(['F13']),'unsupported'],[binding(['Shift+Digit2']),'unsupported'],[binding([],[]),'unset'],
    [binding(null),'invalid'],[nonPress,'gesture'],[{keyBindings:[]},'missing'],[{},'invalid']]) {
    const result=parseScreenshotBinding(data);
    assert.equal(result.status,status);
    assert.equal(result.key,undefined);
  }
});

test('限量只读 Control.ini，支持 BOM，异常响应不泄漏原文',async t=>{
  const root=await fixture(t);
  const folder=path.join(root,'Battlestate Games','Escape from Tarkov','Settings');
  await fs.mkdir(folder,{recursive:true});
  const file=path.join(folder,'Control.ini');
  assert.equal((await readScreenshotBinding(root)).status,'missing');
  const good='\uFEFF'+JSON.stringify({...binding(['M'],[]),unrelated:'private'});
  for(const [text,status] of [[good,'ok'],['{private','invalid'],['private'.repeat(160000),'invalid']]) {
    await fs.writeFile(file,text);
    const output=await readScreenshotBinding(root);
    assert.equal(output.status,status);
    assert.doesNotMatch(JSON.stringify(output),/private/);
    assert.equal(await fs.readFile(file,'utf8'),text);
  }
});

test('自定义 Steam 库与重定向文档，冲突候选只认唯一活跃目录，缺少按键时仍可发现目录',async t=>{
  const root=await fixture(t);
  const logs=path.join(root,'custom','steamapps','common','Escape from Tarkov','build','Logs');
  const chosen=path.join(root,'chosen','Logs');
  const shots=path.join(root,'redirected','Escape from Tarkov','Screenshots');
  const logFile=dir=>path.join(dir,'log_2027.1.2_8-10-34_build','2027.01.02 application_000.log');
  for(const dir of [logs,chosen]) await fs.mkdir(path.dirname(logFile(dir)),{recursive:true});
  await fs.mkdir(shots,{recursive:true});
  assert.equal((await detectDirectory('logs',[logs,chosen])).status,'ambiguous');
  await fs.writeFile(logFile(logs),'test');
  const now=Date.now();
  const recent=new Date(now-60000);
  await fs.utimes(logFile(logs),recent,recent);
  const log=await detectDirectory('logs',[logs,chosen,logs]);
  assert.equal(log.path,logs);
  assert.equal(log.evidence,'active');
  await fs.writeFile(logFile(chosen),'test');
  const justWritten=new Date(now+500);
  await fs.utimes(logFile(chosen),justWritten,justWritten);
  assert.equal((await detectDirectory('logs',[logs,chosen],now)).status,'ambiguous');
  assert.equal((await detectDirectory('logs',[logs,chosen],now-2000)).path,logs);
  const old=new Date(0);
  await fs.utimes(logFile(chosen),old,old);
  await fs.writeFile(path.join(shots,'other.png'),'x');
  assert.equal((await detectDirectory('shots',[shots])).evidence,'readable');
  await fs.writeFile(path.join(shots,'2026-09-07[23-05]_58.02, 1.75, 49.47_0.01518, 0.90924, -0.03197, 0.41476_15.47 (0).png'),'test');
  assert.deepEqual(steamLibraryPaths('"path" "D:\\\\Steam data"\n"label" "ignored"\n"3" "E:\\\\Games"'),['D:\\Steam data','E:\\Games']);
  const opts={settings:{logsPath:chosen},logsCandidates:[],shotCandidates:[shots],steam:[path.join(root,'custom')],appData:root};
  if (process.platform==='win32') {
    await fs.mkdir(path.join(root,'steam','steamapps'),{recursive:true});
    await fs.writeFile(path.join(root,'steam','steamapps','libraryfolders.vdf'),'"path" '+JSON.stringify(opts.steam[0]));
    opts.steam=[path.join(root,'steam')];
  }
  const found=await scanGameInputs(opts);
  assert.equal(found.key.status,'missing');
  assert.equal(found.shots.path,shots);
  assert.equal(found.shots.evidence,'active');
  assert.equal(found.logs.path,logs);
});

test('迟到检测仅应用未动的字段，截图键仅供确认，不触发自动截图、清理或覆盖冲突设置',async()=>{
  const {detectionChanges}=await import('../renderer/common/game-input-ui.js');
  const before={logs:'C:/old/Logs',shots:'',key:'KeyP'};
  const found={logs:{status:'ok',path:'D:/Logs'},shots:{status:'ok',path:'D:/Screenshots'},key:{status:'ok',key:'KeyM'}};
  const update=detectionChanges(found,before,{...before,logs:'E:/Logs'});
  assert.deepEqual(update.patch,{screenshotsPath:'D:/Screenshots'});
  assert.equal(update.key,'KeyM');
  assert.equal((await checkScreenshotConflict(update.key,{}, {},async()=> 'busy')).state,'busy');
  const failed=detectionChanges({...found,logs:{status:'missing'},shots:{status:'ambiguous'}},before,before,new Set(['key']));
  assert.deepEqual(failed.patch,{});
  assert.equal(failed.key,undefined);
  assert.equal(failed.messages.length,3);
});
