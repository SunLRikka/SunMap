'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {createHash}=require('node:crypto');
const {createFieldGallery,parseManifest}=require('../src/field-gallery');
const {galleryPhoto,bindFieldGallery}=require('../renderer/common/field-gallery');
const main=fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
const digest=data=>createHash('sha256').update(data).digest('hex');
const png=fs.readFileSync(path.join(__dirname,'../renderer/guide.png'));
const other=fs.readFileSync(path.join(__dirname,'../renderer/mascots/photo.png'));
const entry=(data=png,pointId='woods-2026-tree')=>({mapId:'a'.repeat(24),pointId,x:-22,y:-14.7,z:163.2,
  title:'森林 · 圣诞树',file:'images/'+pointId+'.png',bytes:data.length,sha256:digest(data)});
const json=images=>Buffer.from(JSON.stringify({schema:1,images}));
const upstream='https://raw.githubusercontent.com/SunLRikka/SunMap-Field/main/';
function fixture(t) {
  const base=path.join(__dirname,'../build');
  fs.mkdirSync(base,{recursive:true});
  const root=fs.mkdtempSync(path.join(base,'field-gallery-client-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const calls=[],files=new Map([['manifest.json',json([entry()])],[entry().file,png]]);
  const request=async (url,options)=>{
    assert.ok(url.startsWith(upstream));
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    const rel=url.slice(upstream.length);
    calls.push(rel);
    const data=files.get(rel);
    return data instanceof Response?data:data?new Response(data):new Response(null,{status:404});
  };
  return {root,dir:path.join(root,'field-gallery'),calls,files,request,service:createFieldGallery(root,request)};
}

test('未安装与启动无网络，下载完按需读取，更新跳过已校验原图，删除不影响私人截图',async t=>{
  const {service,root,dir,calls,request}=fixture(t);
  assert.equal((await service.action('status')).installed,false);
  assert.equal(await service.serve('invalid.png'),null);
  assert.equal((await service.action({url:'https://other'})).ok,false);
  assert.equal(fs.existsSync(dir),false);
  assert.deepEqual(calls,[]);
  const state=await service.action('install');
  assert.equal(state.ok,true);
  assert.equal(state.bytes,png.length);
  const name=digest(png)+'.png';
  assert.equal(state.images[0].src,'app://data/field-gallery/'+name);
  assert.deepEqual(await service.serve(name),png);
  const fresh=createFieldGallery(root,request);
  assert.deepEqual(await fresh.action('status'),state);
  assert.equal((await fresh.action('update')).ok,true);
  assert.deepEqual(calls,['manifest.json',entry().file,'manifest.json']);
  fs.writeFileSync(path.join(dir,'screenshot.png'),'user');
  assert.equal((await service.action('remove')).installed,false);
  assert.deepEqual(fs.readdirSync(dir),['screenshot.png']);
  assert.equal(await service.serve(name),null);
  assert.equal((await service.action('remove')).ok,true);
});

test('更新包不完整、摘要不符、下载超限时旧库可用，不残留未发布新图',async t=>{
  const {service,files,dir}=fixture(t);
  const state=await service.action('install');
  const before=fs.readdirSync(dir).sort();
  const v2=entry(other),missing=entry(png,'second-tree');
  missing.sha256='0'.repeat(64);
  files.set('manifest.json',json([v2,missing]));
  files.set(v2.file,other);
  for (const bad of [null,png,new Response(png,{headers:{'content-length':png.length+1}}),Buffer.alloc(png.length+1)]) {
    files.set(missing.file,bad);
    assert.equal((await service.action('update')).ok,false);
    assert.deepEqual(await service.action('status'),state);
    assert.deepEqual(fs.readdirSync(dir).sort(),before);
    assert.deepEqual(await service.serve(digest(png)+'.png'),png);
  }
  files.set('manifest.json',json([v2]));
  assert.equal((await service.action('update')).ok,true);
  assert.equal(await service.serve(digest(png)+'.png'),null);
  assert.deepEqual(await service.serve(digest(other)+'.png'),other);
});

test('损坏的本地图片不响应，重新安装可修复，禁止读取清单外和跨目录路径',async t=>{
  const {service,dir}=fixture(t);
  await service.action('install');
  const name=digest(png)+'.png';
  const broken=Buffer.from(png);
  broken[100]^=1;
  fs.writeFileSync(path.join(dir,name),broken);
  assert.equal(await service.serve(name),null);
  for (const file of ['../'+name,'x/'+name, 'manifest.json','a'.repeat(64)+'.svg']) assert.equal(await service.serve(file),null);
  assert.equal((await service.action('update')).ok,true);
  assert.deepEqual(await service.serve(name),png);
  fs.writeFileSync(path.join(dir,'manifest.json'),'{');
  assert.equal((await service.action('status')).ok,false);
  assert.equal(await service.serve(name),null);
  assert.equal((await service.action('install')).ok,true);
});

test('清单必须是可信相对图片路径、唯一点位、有限数值和合规尺寸',()=>{
  for (const patch of [{file:'https://example.com/1.png'},{file:'images/../../secret.png'},{file:'images/x.svg'},
      {file:'images/a%2fb.png'},{file:'images/d.png?private'},{file:'images/C:/secret.jpg'},{title:'\n'},{bytes:0},
      {bytes:25*1024*1024+1},{mapId:'x'},{pointId:'_test'},{x:null},{y:1e15},{z:'1'},{sha256:'bad'}]) {
    assert.throws(()=>parseManifest(json([{...entry(),...patch}])));
  }
  assert.throws(()=>parseManifest(json([entry(),entry()])));
  assert.throws(()=>parseManifest(json([])));
  assert.throws(()=>parseManifest(Buffer.alloc(512*1024+1)));
  assert.throws(()=>parseManifest(Buffer.from('{"schema":2,"images":[]}')));
  const marker={fieldPointId:entry().pointId};
  const wrong={...entry(),mapId:'b'.repeat(24)};
  assert.equal(galleryPhoto(marker,entry().mapId,[wrong]),null);
  assert.equal(galleryPhoto(marker,entry().mapId,[wrong,entry()]).mapId,entry().mapId);
  for(const patch of [{legacyImage:'s1'},{fieldPhoto:'existing'},{wikiDetails:{images:['upstream']}}]) {
    assert.equal(galleryPhoto({...marker,...patch},entry().mapId,[entry()]),null);
  }
});

test('更新期间拒绝并发删除和重复下载，不会重复写入',async t=>{
  const {root,request}=fixture(t);
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  const service=createFieldGallery(root,async (...args)=>{await pending;return request(...args);});
  const task=service.action('install');
  assert.equal((await service.action('remove')).ok,false);
  assert.equal((await service.action('install')).ok,false);
  release();
  assert.equal((await task).ok,true);
});

test('关于页展开只读本地，手动安装、更新和删除分别调用唯一操作',async()=>{
  const node=()=>({addEventListener(name,fn){this[name]=fn;}});
  const install=node(),remove=node(),status=node();
  const group={...node(),open:false,querySelector:selector=>({
    '#field-gallery-install':install,'#field-gallery-remove':remove,'#field-gallery-status':status
  })[selector]};
  const calls=[];
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  bindFieldGallery(group,{async fieldGallery(action) {
    calls.push(action);
    return {installed:['install','update'].includes(action),images:[entry()],bytes:png.length};
  }});
  group.toggle();
  assert.deepEqual(calls,[]);
  group.open=true;
  group.toggle();
  await settle();
  assert.deepEqual(calls,['status']);
  assert.equal(remove.hidden,true);
  install.click();
  assert.equal(install.disabled,true);
  install.click();
  await settle();
  assert.equal(install.textContent,'更新图库');
  assert.match(status.textContent,/已安装 1 张/);
  install.click();
  await settle();
  remove.click();
  await settle();
  assert.deepEqual(calls,['status','install','update','remove']);
  assert.equal(install.textContent,'安装图库');
  assert.equal(remove.hidden,true);
  assert.match(status.textContent,/已删除/);
});

test('IPC 仅主地图能管理图库，大地图只查状态，app 协议只发校验过的图',async t=>{
  const {service,root}=fixture(t);
  const mainWin={webContents:{mainFrame:{url:'app://renderer/map.html'}}};
  const bigmapWin={webContents:{mainFrame:{url:'app://renderer/map.html?bigmap=1'}}};
  const context={fieldGallery:service,mainWin,bigmapWin,REPO_ROOT:root,URL,Response,path,
    ipcMain:{handle:(_,fn)=>{context.ipc=fn;}}, protocol:{handle:(_,fn)=>{context.request=fn;}}};
  const start=main.indexOf("ipcMain.handle('field:gallery'");
  vm.runInNewContext(main.slice(start,main.indexOf("ipcMain.handle('field:open'",start)),context);
  const pos=main.indexOf("protocol.handle('app'");
  vm.runInNewContext(main.slice(pos,main.indexOf('\n  });',pos)+5),context);
  const event=win=>({sender:win.webContents,senderFrame:win.webContents.mainFrame});
  assert.equal(await context.ipc({...event(mainWin),senderFrame:{}},'install'),null);
  assert.equal(await context.ipc(event(bigmapWin),'install'),null);
  const installed=await context.ipc(event(mainWin),'install');
  assert.equal((await context.ipc(event(bigmapWin),'status')).installed,true);
  const url=installed.images[0].src;
  const result=await context.request({url});
  assert.equal(result.headers.get('content-type'),'image/png');
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),png);
  assert.equal((await context.request({url:'app://data/field-gallery/manifest.json'})).status,404);
  assert.equal((await context.request({url,method:'POST'})).status,403);
  await context.ipc(event(mainWin),'remove');
  assert.equal((await context.request({url})).status,404);
});
