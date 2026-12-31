const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('路线画布以实际尺寸和中心取百分比，拖出画布封边，四个字段都能即时保存', async () => {
  const { routeHudPosition } = await import('../renderer/common/settings-route-hud.js');
  const { fieldOf, patchFor } = await import('../renderer/common/settings-live.js');
  const { previewScene } = await import('../renderer/common/settings-preview.js');
  const r = { left:100,top:75,width:800,height:450 };
  assert.deepEqual(routeHudPosition(r,500,300), { routeHudX:50,routeHudY:50 });
  assert.deepEqual(routeHudPosition(r,80,675), { routeHudX:0,routeHudY:100 });
  for (const [id,value,patch] of [
    ['enabled',true,{routeHudEnabled:true}], ['x',120,{routeHudX:100}], ['y',-5,{routeHudY:0}],
    ['scale',53,{routeHudScale:60}], ['scale',280,{routeHudScale:200}], ['scale','',{routeHudScale:100}],
  ]) {
    const sel = 'set-route-hud-' + id;
    assert.equal(previewScene(sel),'route');
    assert.deepEqual(patchFor(fieldOf('#' + sel), { value,checked:value }),patch);
  }
});

test('游戏内提示只由主窗口发送，开启恢复既有任务，位置刷新去重，跟随与取消、切图都换掉旧文字', async () => {
  const source = fs.readFileSync(require.resolve('../renderer/map.js'),'utf8');
  const calls = [], controls = new Map();
  const $ = id => {
    if (!controls.has(id)) controls.set(id, {dataset:{},classList:{toggle(){}},setAttribute(){}});
    return controls.get(id);
  };
  Object.defineProperty($('#route-details'),'textContent',{get:()=>$('#route-location').textContent + $('#route-name').textContent});
  const state = { cfg:{routeHudEnabled:false},detail:{id:'streets',name:'塔科夫街区'},room:{leaderId:'p'} };
  const ctx = vm.createContext({
    $, state, api:{setRouteHud:p=>{ calls.push(p && {...p}); }}, BIGMAP:false, routeHudMap:null, routeHudSignature:null,
    currentMapId:()=>state.detail.id, isRoutePoint:()=>false, view:{setRoute(){}}, peerNameOf:()=> '队长',
    ...await import('../renderer/common/navigation-metrics.js'),
  });
  vm.runInContext(source.slice(source.indexOf('function showRouteLocation('),source.indexOf('function clearTaskRoute(')),ctx);
  const mapId = 'streets', title='下一站 搜钥匙', detail='储藏室钥匙';
  ctx.showRouteLocation({label:'搜钥匙 · ' + detail});
  $('#route-status').dataset.text = title;
  ctx.publishRouteHud(mapId);
  assert.deepEqual(calls,[]);
  state.cfg.routeHudEnabled = true;
  ctx.publishRouteHud(ctx.routeHudMap);
  ctx.publishRouteHud(mapId);
  assert.deepEqual(calls,[{mapId,title,detail}]);
  const target = {x:10,z:20,y:3,label:'在塔科夫街区找到失踪小队被关押的位置 · 跟①开门'};
  ctx.showLeaderRoute({mapId,points:[{},target]},[{...target,taskName:'软禁'}]);
  assert.deepEqual(calls.at(-1),{mapId,title:'跟随 队长 → 找到失踪小队被关押的位置 · 请队友①开门',detail:'软禁'});
  state.cfg.routeHudEnabled = false;
  ctx.publishRouteHud(ctx.routeHudMap);
  state.cfg.routeHudEnabled = true;
  ctx.publishRouteHud(ctx.routeHudMap);
  assert.deepEqual(calls.slice(-2),[null,calls[1]]);
  ctx.setTaskRouteVisible(false);
  ctx.publishRouteHud(null);
  assert.equal(calls.at(-1),null);
  assert.equal(calls.length,5);
  ctx.BIGMAP = true;
  ctx.publishRouteHud(mapId);
  assert.equal(calls.length,5);
  ctx.BIGMAP = false;
  ctx.publishRouteHud(mapId);
  state.detail.id='other';
  ctx.publishRouteHud(mapId);
  assert.deepEqual(calls.slice(-2),[calls[1],null]);
});
