'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const loader = import('../renderer/common/atlas-load.js');

test('进度通知抛错也要等在途区块完成，重试不重复加载', async () => {
  const { loadBatch } = await loader;
  const gate = Promise.withResolvers(), calls = [];
  let first = true;
  const run = loadBatch([1, 2], { signal: new AbortController().signal,
    async load(item) { calls.push(item); if (item === 2) await gate.promise; },
    progress({ done }) { if (done === 1 && first) { first = false; throw Error('progress'); } },
  });
  const failed = assert.rejects(run(), /progress/);
  await new Promise(resolve => setImmediate(resolve));
  const retry = run();
  gate.resolve();
  await failed;
  assert.equal(await retry, false);
  assert.equal(await run(), true);
  assert.deepEqual(calls, [1, 2]);
});

test('超过 16 个区块仍全量并发，自动重试后只补缺块，最后一道门控制呈现', async () => {
  const {loadBatch,sceneSectors} = await loader;
  const sectors = Array.from({length:23},(_,i)=>({id:'s_0_'+i}));
  const trace = [], counts = new Map();
  let active=0, peak=0, fixed=false;
  const run = loadBatch(sceneSectors({sectors}),{
    signal:new AbortController().signal, progress:s=>trace.push(s), retryDelay:1,
    async load(item) {
      peak=Math.max(peak,++active);
      await new Promise(r=>setImmediate(r));
      active--;
      const n=(counts.get(item.id)||0)+1;
      counts.set(item.id,n);
      if ((item.id==='s_0_1' && !fixed) || (item.id==='s_0_2' && n===1)) throw Error('offline');
    }
  });
  assert.equal(await run(),false);
  assert.equal(peak,4);
  assert.equal(trace.at(-1).done,22);
  assert.equal(trace.at(-1).failed,1);
  assert.equal(counts.get('s_0_1'),3);
  fixed=true;
  assert.equal(await run(),true);
  assert.equal(trace.at(-1).done,23);
  assert.equal(counts.get('s_0_1'),4);
  assert.equal(counts.get('s_0_2'),2);
  assert.equal(counts.get('s_0_3'),1);
  assert.equal(sceneSectors({stats:{}}).length,1);
  assert.throws(()=>sceneSectors({sectors:[{id:'s_0_1'},{id:'s_0_1'}]}));
});

test('切图中止任务后拒绝交付，即使已发请求随后返回也不报就绪', async () => {
  const {loadBatch}=await loader;
  const controller=new AbortController(),seen=[];
  const run=loadBatch([1,2,3,4,5],{signal:controller.signal,progress:p=>seen.push(p.done),
    load:async item=>{assert.equal(item,1);controller.abort();}});
  assert.equal(await run(),false);
  assert.deepEqual(seen,[0]);
});

test('街区卫星模式在加载中、无本地瓦片或图源失败时始终隐藏抽象 SVG，恢复抽象图时重新显示',async t=>{
  const {atlasMode}=await import('../renderer/common/atlas-mode.js');
  const dom={style:{},dataset:{}};
  global.document={querySelector:()=>({})};
  global.window={addEventListener(){}};
  t.after(()=>{delete global.window;delete global.document;});
  const view={detail:{id:'streets',key:'streets-of-tarkov'},svg:dom,el:dom,invalidate(){},tiles:null};
  const noop=()=>{};
  const mode=atlasMode(view,()=>({keep3D:true}),noop,noop,noop);
  mode.prepare2D('tiles');
  assert.equal(dom.style.visibility,'hidden');
  const pending=mode.show('tiles');
  assert.equal(dom.style.visibility,'hidden');
  await pending; // Node 没有浏览器 Worker，走实际的图源失败路径。
  assert.equal(mode.mode,'tiles');
  assert.equal(dom.style.visibility,'hidden');
  await mode.show('svg');
  assert.equal(dom.style.visibility,'');
  view.tiles={};
  await mode.show('tiles',false);
  assert.equal(dom.style.visibility,'');
});

test('森林材质使用上游裁剪值和树冠色，实体地形不裁剪，转移方向随地图旋转',async()=>{
  const {surfaceStyle}=await import('../renderer/common/atlas-gl.js');
  const {connectionLabel}=await import('../renderer/common/map-view.js');
  const leaf=surfaceStyle({shader:'Nature/SpeedTreeEFT',color:[.84,1,.82,1],cut:.22});
  assert.equal(leaf.alpha,.22);
  assert.deepEqual(leaf.color,[.84,1,.82]);
  assert.equal(surfaceStyle({role:'opaque',cut:.5}).alpha,0);
  const px={x:99,y:50},bounds={minX:0,minY:0,width:100,height:100};
  assert.equal(connectionLabel('前往海关',{transit:'前往海关'},px,bounds),'→ 往海关');
  assert.equal(connectionLabel('前往海关',{transit:'前往海关'},px,bounds,Math.PI),'← 往海关');
  assert.equal(connectionLabel('车辆',{extractName:'车辆'},px,bounds),'车辆');
});

test('同一玩家的任务、位置、标注和轨迹归在队伍内，切换本队不改原始数据或 ID',async()=>{
  const {teamLayers,otherTeamIds}=await import('../renderer/common/team-layers.js');
  const room={status:'online',caps:['room-team'],self:{id:'me',nick:'本人'},peers:[{id:'a',teamName:'北队'},{id:'b'}]};
  const groups=['pos','trail','anno'].map(k=>({id:'g-room-'+k,items:room.peers.map(p=>({id:'peer:'+k+':'+p.id,label:p.id}))}));
  groups.unshift({id:'g-quest',items:[{id:'quest:mine'},{id:'quest:peer:a',ownerId:'a',ownerName:'甲'}]});
  const result=teamLayers(groups,room,false);
  const ids=groups=>groups.flatMap(g=>g.items.map(i=>i.id)).sort();
  assert.deepEqual(ids(result.groups),ids(groups));
  assert.equal(result.count,3);
  const [a]=result.groups[0].teams.get('北队');
  assert.deepEqual(a.layers.map(l=>l.subtitle),['轨迹','标注','位置']);
  assert.equal(a.tasks[0].id,'quest:peer:a');
  assert.deepEqual(otherTeamIds(room,true),['a']);
  assert.equal(teamLayers(groups,room,true).count,2);
  assert.deepEqual(otherTeamIds({...room,caps:[]},true),[]);
  assert.equal(teamLayers(groups,room,false).count,3);
});

test('紧凑携带组保留折叠选择，超过四项出现一键展开并可还原',async t=>{
  const {compactCarryGroup,carryPreview}=await import('../renderer/common/quest-carry-view.js');
  const element=tag=>({tag,style:{setProperty(k,v){this[k]=v;}},dataset:{},children:[],append(...xs){this.children.push(...xs);},setAttribute(k,v){this[k]=v;}});
  global.document={createElement:element};
  t.after(()=>{delete global.document;});
  const rows=Array.from({length:5},()=>element('div'));
  const keys=compactCarryGroup('共享钥匙',rows,null,'keys',new Map([['keys',false]]));
  assert.equal(keys.open,false);
  assert.equal(keys.children[0].textContent,'共享钥匙 · 5');
  assert.equal(keys.children[1].style['--carry-items'],5);
  assert.deepEqual(keys.children[1].children,rows);
  let expanded=false;
  const body={querySelectorAll:s=>s.includes('details')?[keys]:rows,
    classList:{toggle:(_,on)=>{expanded=on;},contains:()=>expanded}};
  const button=element('button');
  carryPreview(body,button);
  assert.equal(button.hidden,false);
  assert.equal(expanded,false);
  button.onclick({stopPropagation(){}});
  assert.ok(keys.open && expanded);
  button.onclick({stopPropagation(){}});
  assert.equal(expanded,false);
  rows.pop();carryPreview(body,button);
  assert.ok(button.hidden);
});
