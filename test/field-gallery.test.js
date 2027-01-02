'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {anonymous}=require('../src/walk-evidence');
const {build,candidates,validateImage}=require('../tools/build-field-gallery');

function fixture(t) {
  const root=path.resolve(__dirname,'../build');
  fs.mkdirSync(root,{recursive:true});
  const dir=fs.mkdtempSync(path.join(root,'field-gallery-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const name='2026-01-01[10-00]_4.02, 1.75, 49.47_0.00000, 0.00000, 0.00000, 1.00000_15.47.png';
  const token=anonymous(name),pointId='customs-2026-tree',mapId='b'.repeat(24);
  const png=fs.readFileSync(path.join(__dirname,'../renderer/guide.png'));
  fs.writeFileSync(path.join(dir,name),png);
  const xyz={x:4.02,y:1.75,z:49.47};
  const cache={shots:{[token]:{type:'shot',ts:4000,...xyz}},logs:{private:{session:1000,events:[
    {type:'scene-preset',ts:2000,raidCode:'bigmap'},{type:'game-started',ts:3000}]}}};
  const part=anonymous([anonymous([mapId,3000]),3000]);
  const observed=[{...xyz,ms:1000}];
  const walks={maps:[{id:mapId,key:'customs',floors:[{parts:[{part,observed}]}]}]};
  const note={id:pointId,kind:'holiday',position:{...xyz,z:56}};
  const notes={maps:{[mapId]:{fieldNotes:[note]}}};
  const selected={pointId,token,title:'海关 · 游乐场',sha256:createHash('sha256').update(png).digest('hex')};
  return {read:()=>candidates(cache,walks,notes,dir),note,observed,dir,out:path.join(dir,'public'),selected,png};
}

test('仅选实测、在视角内、无图且无待核范围的点，排除推断路径和近似坐标',t=>{
  const {read,note,observed}=fixture(t);
  assert.equal(read().length,1);
  note.radius=15;
  assert.deepEqual(read(),[]);
  delete note.radius;
  note.photo='existing';
  assert.deepEqual(read(),[]);
  delete note.photo;
  note.position.z=40;
  assert.deepEqual(read(),[]);
  note.position.z=56;
  observed[0].x+=.001;
  assert.deepEqual(read(),[]);
  observed.length=0;
  assert.deepEqual(read(),[]);
});

test('输出仅有公开点位和原图校验值，不泄露私有索引和文件名，重复构建不覆盖其他文件',t=>{
  const {read,dir,out,selected,png}=fixture(t), rows=read();
  const run=()=>build([selected],rows,dir,out);
  const result=run();
  assert.deepEqual(result,run());
  const [image]=result.images;
  assert.deepEqual(Object.keys(image).sort(),['bytes','file','mapId','pointId','sha256','title','x','y','z']);
  assert.doesNotMatch(JSON.stringify(result),/private|2026-01-01|\\|token/);
  assert.equal(image.file,'images/customs-2026-tree.png');
  assert.deepEqual(fs.readFileSync(path.join(out,image.file)),png);
  assert.equal(image.bytes,png.length);
  assert.equal(image.sha256,selected.sha256);
  fs.writeFileSync(path.join(out,'extra'),'private');
  assert.throws(run,/额外文件/);
  assert.equal(fs.readFileSync(path.join(out,'extra'),'utf8'),'private');
});

test('阻止含隐私元数据、超限、错图和未经复核的文件',t=>{
  const {read,dir,out,selected,png}=fixture(t);
  const bad=Buffer.from(png);
  bad.write('eXIf',12);
  assert.throws(()=>validateImage(bad),/元数据/);
  assert.throws(()=>validateImage(Buffer.concat([png,Buffer.from('secret')])),/结构/);
  assert.throws(()=>validateImage(Buffer.alloc(25*1024*1024+1)),/大小/);
  assert.throws(()=>build([{...selected,title:'http://secret'}],read(),dir,out),/中文/);
  assert.throws(()=>build([{...selected,sha256:'x'}],read(),dir,out),/原图/);
  assert.throws(()=>build([selected,selected],read(),dir,out),/点位/);
  assert.equal(fs.existsSync(out),false);
});
