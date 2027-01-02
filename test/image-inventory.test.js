'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { libraryIcons,fillMissing } = require('../tools/fetch-library-icons');
const { inventory,markdown } = require('../tools/audit-images');
const root=path.resolve(__dirname,'..');

function fixture(t) {
  const dir=path.join(root,'build');
  fs.mkdirSync(dir,{recursive:true});
  const repo=fs.mkdtempSync(path.join(dir,'icon-audit-'));
  t.after(()=>fs.rmSync(repo,{recursive:true,force:true}));
  const entries=libraryIcons(['a','b','c'].map(id=>({id:id.repeat(24),name:id})),[]);
  const fixture=libraryIcons().find(x=>x.url && fs.existsSync(path.join(root,'data',x.dir,x.file)));
  return {repo,entries,bytes:fs.readFileSync(path.join(root,'data',fixture.dir,fixture.file))};
}
test('全资源清单可离线复算，固定路径、共享图与透明瓦片分开处理',async t=>{
  t.mock.method(global,'fetch',()=>assert.fail('离线检查不得访问外网'));
  const data=await inventory();
  assert.equal(markdown(data),fs.readFileSync(path.join(root,'docs','image-inventory.md'),'utf8').replaceAll('\r\n','\n'));
  assert.ok(data.rows.find(r=>r.dir==='tiles').excluded>0);
  const traits=data.rows.find(r=>r.dir==='trait-icons');
  assert.equal(traits.total,require('../data/traits-dump.json').traits.length);
  assert.ok(data.missing.filter(x=>x.dir==='trait-icons').every(x=>x.id && x.name));
  assert.equal(global.fetch.mock.callCount(),0);
});
test('一次默认只补一张，404 让位给下一项，成功不覆盖，异常保留本地资料', async t=>{
  const {repo,entries,bytes}=fixture(t);
  const calls=[];
  const request=async url=>{
    calls.push(url);
    return calls.length===1 ? new Response(null,{status:404}) : new Response(bytes);
  };
  const first=await fillMissing({repo,entries,request});
  assert.equal(first.failed.length,1);
  assert.equal(calls.length,1);
  const next=await fillMissing({repo,entries,request,limit:2});
  assert.deepEqual(calls,entries.map(x=>x.url));
  assert.deepEqual(next.added,entries.slice(1).map(x=>x.file));
  const file=path.join(repo,'data',entries[1].dir,entries[1].file);
  assert.ok(fs.readFileSync(file).equals(bytes));
  fs.writeFileSync(file,'用户补入');
  assert.equal((await fillMissing({repo,entries,request})).pending,0);
  assert.equal(fs.readFileSync(file,'utf8'),'用户补入');
  assert.equal(calls.length,3);
});
test('共享限流立即停，禁止无上限补图、无效格式和不可信 ID',async t=>{
  const {repo,entries}=fixture(t);
  let calls=0;
  const request=async ()=>{ calls++; throw Object.assign(Error('暂停'),{wikiPaused:true}); };
  await assert.rejects(fillMissing({repo,entries,limit:2,request}),/暂停/);
  await assert.rejects(fillMissing({repo,entries,limit:3,request}),/单次/);
  assert.equal(calls,1);
  assert.throws(()=>libraryIcons([{id:'../hidden'}],[]),/无效/);
  const invalid=await fillMissing({repo,entries,limit:2,request:async()=>new Response('html')});
  assert.equal(invalid.failed.length,1);
  assert.equal(fs.existsSync(path.join(repo,'data')),false);
});
