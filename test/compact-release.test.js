'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');
const { compactImage, compactText, colorError } = require('../tools/compact-release');
const { walk, writeZip } = require('../tools/make-release-zip');
const { readZipEntries, extractEntry } = require('../src/update-apply');
const { BLOCK } = require('../src/update-compression');
const { buildDelta } = require('../tools/make-release-delta');
const { digest, restoreZip } = require('../src/update-delta');

test('发布瘦身保留攻略、点位和 Wiki 仍在引用的历史图', () => {
  const skipped = require('../tools/compact-release').unusedTaskShots();
  const {shots} = require('../tools/audit-map-assets').taskImages(require('../data/task-guides.json'),
    require('../data/task-spawn-images.json'), require('../data/task-briefs.json'));
  const wiki = JSON.stringify(require('../data/wiki-guides.json'));
  assert.ok(skipped.length > 0);
  for (const name of skipped) {
    assert.ok(!shots.has(name) && !wiki.includes(name.slice(0,-5)), name);
  }
});

test('发布图保留尺寸、透明度和色差上限，攻略截图、OCR 和无损特例保留原文件', async () => {
  const name = 'data/item-art/2a69cac7b721bdfb3491745b.webp';
  const raw = fs.readFileSync(path.join(__dirname,'..', name));
  const packed = await compactImage(name,raw);
  assert.ok(packed.length < raw.length);
  const read = buf => sharp(buf).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const a = await read(raw), b = await read(packed);
  assert.deepEqual(a.info,b.info);
  assert.ok(colorError(a.data,b.data) <= 4);
  b.data[3] ^= 1;
  assert.equal(colorError(a.data,b.data),Infinity);
  for (const file of ['data/item-icons/x-grid.webp','data/task-shots/test.webp',
    'data/item-art/635a758bfefc88a93f021b8a.webp','data/item-art/6a91b5142f7e57600b0a4ccc.webp']) {
    assert.equal(await compactImage(file,raw),raw);
  }
  assert.equal(await compactImage(name,packed),packed);
});

test('发布文本压缩保留中文、转义、超长数字、接口名和合法注释', async () => {
  const entry = Buffer.from('{\n "a": 90071992547409931, "x" : "字  符\\\" 串" }');
  assert.equal((await compactText('a.json',entry)).toString(),'{"a":90071992547409931,"x":"字  符\\\" 串"}');
  const script = Buffer.from('/*! license */\n// private note\nexport function showMessage() { return "队友已接"; }');
  const out = (await compactText('main.js',script)).toString();
  assert.match(out,/license/);
  assert.doesNotMatch(out,/private note/);
  const mod = await import('data:text/javascript;base64,'+Buffer.from(out).toString('base64'));
  assert.equal(mod.showMessage(),'队友已接');
});

test('分块压缩 ZIP 可直接解压，3.9.7 复用原始区间，3.9.8 起可复用相同的运行库块', async t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'sunmap-deflate-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const root = path.join(dir,'base'), target = path.join(dir,'target');
  const zip = path.join(dir,'app.zip');
  const block = Buffer.alloc(4*BLOCK+77);
  for (let n=0;n<block.length;n++) block[n]=n%239;
  for (const dest of [root,target]) {
    fs.mkdirSync(dest);
    fs.writeFileSync(path.join(dest,'SunMap.exe'),block);
    fs.writeFileSync(path.join(dest,'small.dll'),block.subarray(0,BLOCK));
  }
  block[BLOCK+123]^=1;
  fs.writeFileSync(path.join(target,'SunMap.exe'),block);
  writeZip(walk(target),zip);
  const original = fs.readFileSync(zip);
  const exe = readZipEntries(original).find(f=>f.name==='SunMap.exe');
  assert.equal(exe.method,8);
  assert.ok(exe.compSize < exe.size/2);
  assert.deepEqual(extractEntry(original,exe),block);
  let previous;
  for(const from of ['3.9.7','3.9.8']){
    const delta = path.join(dir,from+'.delta'), dest=path.join(dir,from+'.zip');
    const m = buildDelta(root,zip,from,'3.9.9',delta);
    assert.equal(m.format,from==='3.9.7' ? 1 : 2);
    const args = {root,from,to:m.to,delta,dest,size:m.size,sha256:m.sha256};
    await restoreZip(args);
    assert.equal(digest(fs.readFileSync(dest)),digest(original));
    if(m.format===1) {
      previous=fs.statSync(delta).size;
      assert.ok(m.ops.every(op=>op.length===3));
    } else {
      assert.ok(fs.statSync(delta).size<previous);
      assert.equal(m.ops.filter(op=>op.length===5).length,4);
      const bytes = fs.readFileSync(delta);
      const op = m.ops.find(op=>op.length===5);
      op[2]=BLOCK+1;
      const json=Buffer.from(JSON.stringify(m));
      assert.equal(json.length,bytes.readUInt32LE(0));
      json.copy(bytes,4);
      fs.writeFileSync(delta,bytes);
      const bad=dest+'.invalid';
      await assert.rejects(restoreZip({...args,dest:bad}),/delta-range/);
      assert.ok(!fs.existsSync(bad+'.rebuilding'));
    }
  }
  fs.writeFileSync(path.join(target,'SunMap.exe'),Buffer.alloc(block.length,17));
  writeZip(walk(target),zip);
  assert.equal(buildDelta(root,zip,'3.9.8','3.9.9',path.join(dir,'reject')),null);
});
