'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const maps = require('../src/maps-data');
const { reviewCandidates, feedbackPoint, attachReviewTasks } = require('../renderer/common/field-review');
const { pointValidator } = require('../renderer/common/field-review-points');
const { photoKey, photoArchive } = require('../renderer/common/field-photos');
const { resolveBossSpawns } = require('../renderer/common/map-view');
const { classifyInteraction } = require('../src/field-interaction');
const { tooltipBox, ocrMetricsFor } = require('../src/ocr-metrics');
const { rememberedMembers } = require('../renderer/common/quest-members');

test('合并实际地图后，立交桥挑衅保留四个任务点，不计入 Tagilla 及 BOSS 图例', () => {
  maps.load(require.resolve('../data/maps-dump.json'));
  const detail = maps.getByKey('interchange');
  assert.equal(detail.wikiGuides.filter(g=>g.kind==='task' && g.name==='挑衅').length,4);
  const bosses = resolveBossSpawns(detail).map(p=>p.boss.normalizedName).sort();
  assert.deepEqual(bosses,['killa','killa','tagilla']);
  assert.deepEqual(resolveBossSpawns({...detail,wikiBossRanges:[]}).map(p=>p.locName).sort(),['Killa','Killa','Tagilla']);
  for (const {detail} of maps.get().maps) {
    assert.ok(!resolveBossSpawns(detail).some(p=>/挑衅|猎人之路/.test(p.boss?.name)));
  }
  assert.equal(resolveBossSpawns({bossPoints:[{name:'新增首领',x:5,z:6}]}).length,1);
});

test('附近未命名门、锁、任务与圣诞树采用各自半径和高差，包含有效门 ID 及首帧索引', () => {
  const id='a'.repeat(24), p={x:0,y:0,z:0};
  const detail={id,freeDoors:[{...p,id:'door1',x:6},{...p,id:'door2',y:2}],
    locks:[{position:p}],fieldNotes:[{kind:'holiday',position:{...p,x:24,y:5},id:'tree',name:'圣诞树'}]};
  attachReviewTasks({maps:[{detail}]},[{name:'任务',id:'q',objectives:[{id:'o',text:'目标',zones:[{...p,map:id}]}]}]);
  const raid={mapId:id,shots:[{...p,x:-50},{...p,at:1000},{...p,at:11000}]};
  const rows=reviewCandidates(raid,detail);
  assert.deepEqual(rows.map(x=>x.kind).sort(),['door','holiday','lock','quest']);
  const door=rows.find(x=>x.kind==='door');
  assert.equal(door.doorId,'door1');
  assert.match(door.name,/未命名/);
  assert.equal(door.first,1);
  assert.deepEqual(door.indices,[1,2]);
  assert.ok(door.adjacent);
  const task=rows.find(x=>x.kind==='quest');
  assert.equal(task.taskId,'q');
  assert.equal(task.part,'zone');
  const gap=reviewCandidates({...raid,shots:[{...p,at:500},...raid.shots]},detail).find(x=>x.kind==='door');
  assert.equal(gap.first,0);
  assert.equal(gap.adjacentFirst,2);
  const validate=pointValidator(new Map([[id,detail]]));
  for (const row of rows) {
    const point=feedbackPoint(id,row.kind,row.point,'seen');
    assert.ok(validate(point));
    assert.equal(validate({...point,x:point.x+2}),null);
    assert.notEqual(photoKey('regular',point),photoKey('pve',point));
  }
});

test('回顾 OCR 按中央交互词分类，不推断已拾取', () => {
  assert.match(classifyInteraction('搜 索'),/容器/);
  assert.match(classifyInteraction('拾取 / TAKE'),/可拾取/);
  assert.match(classifyInteraction('开门 [F]'),/互动/);
  assert.match(classifyInteraction('任意任务文字'),/未读到/);
});

test('导出 ZIP 可由标准库读取，清单与 JPEG 一一对应，不含本机元数据', async () => {
  const point=feedbackPoint('a'.repeat(24),'door',{x:1.02,y:4,z:3},'seen');
  const zip=await photoArchive([1,2].map(x=>({point:{...point,x},image:new Blob([Buffer.from([255,216,x,255,217])]),path:'private',revision:'local'})));
  const bytes=await zip.arrayBuffer();
  const entries=await new Promise((resolve,reject)=>{
    require('yauzl').fromBuffer(Buffer.from(bytes),{lazyEntries:true},(err,reader)=>{
      if(err) return reject(err);
      const files={};
      reader.on('error',reject);
      reader.on('end',()=>resolve(files));
      reader.on('entry',e=>reader.openReadStream(e,(err,stream)=>{
        if(err) return reject(err);
        const chunks=[];
        stream.on('data',v=>chunks.push(v)).on('error',reject).on('end',()=>{
          files[e.fileName]=Buffer.concat(chunks); reader.readEntry();
        });
      }));
      reader.readEntry();
    });
  });
  assert.deepEqual(Object.keys(entries),['photo-1.jpg','photo-2.jpg','points.json']);
  const manifest=JSON.parse(entries['points.json']);
  assert.equal(manifest.format,'sunmap-evidence-v1');
  for (const p of manifest.points) assert.equal(entries[p.image][2],p.x);
  assert.doesNotMatch(JSON.stringify(manifest),/private|revision|path/);
  await assert.rejects(photoArchive([]));
});

test('F3 大小跟随物理高度，边角贴边截取不跨到相邻显示器', () => {
  for (const height of [1080,1440,2160]) {
    const metrics=ocrMetricsFor(height);
    const display={x:-2560,y:-400,width:2560,height};
    for (const x of [-2560,-1400,-1]) for (const y of [-400,0,height-401]) {
      const [l,t,w,h]=tooltipBox({x,y},display,metrics);
      assert.ok(l>=display.x && t>=display.y && l+w<=0 && t+h<=height-400);
      assert.ok(x>=l && x<l+w && y>=t && y<t+h);
      assert.equal(w,2*metrics.w);
    }
  }
});

test('稳定队友 ID 退出再加入仍被排除，新成员和本人按原选择处理', () => {
  const members=['self','peer:a','peer:b','peer:c'].map(id=>({id}));
  assert.equal(rememberedMembers([],members),null);
  assert.deepEqual(rememberedMembers(['peer:b'],members),['self','peer:a','peer:c']);
  assert.deepEqual(rememberedMembers(['peer:b','self'],members.slice().reverse()),['peer:c','peer:a']);
});
