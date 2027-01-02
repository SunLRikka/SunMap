const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../renderer/map.js'),'utf8');
const field = Object.values(require('../data/field-notes.json').maps).flatMap(m => m.fieldNotes);
const holiday = field.find(m => m.id === 'interchange-2026-tree');
const tree = { group:'fieldHoliday', label:holiday.name, ...holiday.position };
const passage = { group:'fieldPassage', label:'实测通道', x:30, z:50 };

test('顺路中的撤离点单击只打开详情，显式选终点须匹配当前候选的阵营合并 ID 和坐标', () => {
  const opened = [];
  const view = {};
  const ctx = vm.createContext({ view, showInfoCard: m => opened.push(m), state:{}, routeStart:{x:0,z:0} });
  vm.runInContext(source.slice(source.indexOf('view.onMarkerClick ='), source.indexOf("$('#btn-route').addEventListener")) +
    source.slice(source.indexOf('function routeExitForMarker('), source.indexOf('function refreshRouteOptions(')),ctx);
  const marker = {group:'extract_shared', x:12, z:-7, extractIds:['pmc','scav']};
  const target = {exitKey:'scav:12:-7'};
  ctx.routeOptions = [{exitKey:'other:12:-7'}, {exitKey:'pmc:0:0'}, target];
  view.onMarkerClick(marker);
  assert.deepEqual(opened, [marker]);
  assert.equal(ctx.routeExitForMarker(marker,ctx.routeOptions),target);
  assert.equal(ctx.routeExitForMarker(marker,ctx.routeOptions.slice(0,2)),undefined);
});

function controls() {
  const nodes = new Map();
  return id => {
    if (!nodes.has(id)) nodes.set(id, {
      dataset:{}, classList:{toggle(){},remove(){}}, setAttribute(){}, options:[{}],
      replaceChildren(...children) { this.children = children; this.value = children[0]?.value || ''; },
    });
    return nodes.get(id);
  };
}

test('图例可以直接选圣诞树、查看与加入顺路，重排保留选点，切图不沿用旧点', async () => {
  const $ = controls();
  const { bindLegendNavigation } = await import('../renderer/common/legend-navigation.js');
  const choices = [], second = {...passage,x:80};
  const markers = [passage, second, tree];
  const view = {detail:{}, player:{x:0,z:0},
    getLegend:()=>[{items:['player','anno','quest:zone','peer:pos:a','fieldPassage','fieldHoliday']
      .map(id=>({id,label:id,count:1}))}],
    markersOfGroup:id=>markers.filter(m=>m.group === id),
  };
  const original = global.Option;
  try {
    global.Option = class { constructor(label,value) { Object.assign(this,{label,value}); } };
    const refresh = bindLegendNavigation($,view,m=>choices.push(['preview',m]),(m,via)=>choices.push([via,m]));
    $('#legend-destination').hidden = true;
    $('#legend-navigate').onclick();
    const category = $('#legend-category'), point = $('#legend-point');
    assert.equal(category.children.length,2);
    assert.equal(category.value,tree.group);
    assert.match(point.children[0].label,/圣诞树.*米/);
    $('#legend-preview').onclick();
    $('#legend-direct').onclick();
    category.value = passage.group;
    category.onchange();
    point.value = point.children[1].value;
    markers.reverse();
    refresh(view.getLegend());
    $('#legend-via').onclick();
    view.detail = {};
    $('#legend-direct').onclick();
    assert.deepEqual(choices,[['preview',tree],[false,tree],[true,second]]);
    refresh([]);
    assert.equal($('#legend-via').disabled,true);
  } finally {
    if (original === undefined) delete global.Option;
    else global.Option = original;
  }
});

test('图例到达严格区分同层五米自动和三十米手动，不按平面距离跨层确认', async () => {
  const {markerArrivalBlocker} = await import('../renderer/common/legend-navigation.js');
  const player = {x:0,z:0,y:2,floor:'one'}, floor = p => p.floor;
  const check = (patch, auto) => markerArrivalBlocker({...player,x:3,z:4,...patch}, player, floor, auto);
  assert.equal(check({},true),'');
  assert.match(check({x:3.01},true),/5 米/);
  assert.equal(check({x:30,z:0},false),'');
  assert.match(check({x:30},false),/30 米/);
  assert.match(check({floor:'two'},true),/楼层/);
  assert.match(check({y:5.1},false),/楼层/);
  assert.match(markerArrivalBlocker(player,null,floor,true),/定位/);
});

test('直接和顺路图例都能用 F8 确认，自动到达后立即按 F8 不会完成附近任务', async () => {
  const $ = controls(), routes = [];
  const start = {x:0,z:0}, exit = {x:400,z:0,exitKey:'end',label:'出口'};
  const task = {x:10,z:0,taskId:'task',objectiveId:'goal',label:'任务'};
  const ctx = vm.createContext({ $, start, exit, state:{detail:{id:'map'},cfg:{}}, currentMapId:()=>'map',
    ...await import('../renderer/common/legend-navigation.js'),
    ...await import('../renderer/common/route-planner.js'),
    ...await import('../renderer/common/key-route.js'),
    ...await import('../renderer/common/route-planner-contract.js'),
    ...await import('../renderer/common/navigation-metrics.js'),
    document:{createElement:()=>({})}, routeFloorKey:()=>null, lastMainState: {}, currentTravelProfile: () => null, storyToast(){}, travelText:()=>'',
    api:{}, quest:{pickRoute(){}}, questMembers:()=>[], remainingRouteTaskPoints:()=>[task],
    lootRoute:{plan:()=>({only:false,stops:[]})},
    refreshRouteOptions:()=>({extracts:[exit],faction:'pmc'}), clearTaskRoute(){}, publishLocalRoute:r=>routes.push(r),
    view:{player:start, setRoute:()=>true},
  });
  const cut = (a,b) => source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  const messages=[];
  ctx.api.routeNotice = msg => messages.push(msg);
  vm.runInContext('let quickBusy = false;' + cut('async function routeCommand(', 'let routeActive = false;') +
    cut('let routeActive = false;', 'async function completeRouteObjective(') +
    cut('function showRouteLocation(', 'function showLeaderRoute(') +
    cut('function setTaskRouteVisible(', 'function clearTaskRoute(') +
    cut('function routePoint(', 'function selectRouteEnd(') +
    cut('function drawRoutePlan(', 'function currentMapId(') + 'routeEnd = exit;',ctx);
  $('#route-exit-only').checked = true;
  ctx.navigateMarker(tree,false);
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','圣诞树']);
  assert.equal(routes.at(-1).fixedExit,undefined);
  assert.equal(vm.runInContext('quickObjective(quickStops,start,routeFloorKey)',ctx),null);
  $('#route-markers').children[0].onclick();
  ctx.navigateMarker(tree,true);
  assert.equal($('#route-exit-only').checked,false);
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','任务','圣诞树','出口']);
  assert.equal(routes.at(-1).fixedExit,true);
  assert.equal(vm.runInContext('quickObjective(quickStops,start,routeFloorKey).taskId',ctx),'task');
  $('#route-markers').children[0].onclick();
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','任务','出口']);
  const stop = {x:20,z:0,kind:'loot',spawnKey:'loot',label:'旅行包'};
  ctx.lootRoute.plan = () => ({only:false,stops:[stop]});
  ctx.renderTaskRoute();
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','任务','旅行包','出口']);
  ctx.lootRoute.plan = () => ({only:true,stops:[stop]});
  ctx.renderTaskRoute();
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','旅行包']);
  assert.equal(routes.at(-1).fixedExit,undefined);
  assert.equal($('#route-skip-task').hidden,true);
  assert.equal($('#route-complete').hidden,true);
  ctx.lootRoute.plan = () => ({only:false,stops:[]});
  ctx.state.raidRole = 'scav';
  ctx.navigateMarker(passage,true);
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','实测通道','出口']);
  ctx.state.cfg.routeTracking = {enabled:true};
  ctx.navigateMarker(tree,false);
  const back = $('#route-markers').children.find(b=>b.textContent === '返回原路线');
  back.onclick();
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','实测通道','出口']);
  await ctx.routeCommand('complete');
  assert.match(messages.at(-1),/30 米/);
  ctx.view.player={x:25,z:50};
  await ctx.routeCommand('complete');
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','出口']);
  ctx.navigateMarker(passage,false);
  assert.equal($('#route-complete').textContent,'确认到达');
  assert.equal($('#route-inspect').hidden,true);
  await ctx.routeCommand('complete');
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','出口']);
  ctx.navigateMarker(passage,true);
  ctx.state.raidRole = 'pmc';
  ctx.renderTaskRoute();
  assert.equal(vm.runInContext('routeMarkers.size',ctx),1,'界面重绘不能充当定位');
  ctx.renderTaskRoute(false,true);
  assert.equal(vm.runInContext('routeMarkers.size',ctx),0);
  assert.deepEqual(Array.from(routes.at(-1).points,p=>p.label),['当前位置','任务','出口']);
  assert.equal($('#route-inspect').hidden,false);
  await ctx.routeCommand('complete');
  assert.match(messages.at(-1),/已到达.*实测通道/);
});

test('未定位时连续加两个图例只等待一次手选起点，换目标不清空已选点', async () => {
  const $ = controls(), frames = [];
  let picker, cancel;
  const ctx = vm.createContext({ $, api:{}, state:{detail:{id:'test'},cfg:{}}, routeStart:null, routeActive:false,
    routeMarkers:new Map(), directMarker:null, document:{createElement:()=>({})},
    ...await import('../renderer/common/legend-navigation.js'),
    ...await import('../renderer/common/route-planner-contract.js'),
    renderTaskRoute(){ frames.push(ctx.routeStart); }, rememberTaskRoute(){}, setTaskRouteVisible(){},
    routePoint:(p,label)=>({...p,label}), quest:{pickRoute(){}}, questMembers:()=>[], storyToast(){},
    refreshRouteOptions(){}, clearTaskRoute:()=>assert.fail('更换目标不可清空手选起点'),
    view:{beginRouteStartPick(pick,abort){ cancel?.('replaced'); picker = pick; cancel = abort; return true; }},
  });
  vm.runInContext(source.slice(source.indexOf('function showRouteLocation('),source.indexOf('function showLeaderRoute(')) +
    source.slice(source.indexOf('function markerDestination('),source.indexOf('function rememberTaskRoute(')) +
    source.slice(source.indexOf('function startTaskRoute('),source.indexOf('function renderTaskRoute(')),ctx);
  ctx.navigateMarker(tree,true);
  ctx.navigateMarker(passage,true);
  assert.equal(ctx.routeMarkers.size,2);
  assert.match($('#route-status').textContent,/选取起点/);
  assert.equal(frames.length,0);
  picker({x:15,z:10});
  assert.deepEqual(frames,[{x:15,z:10,label:'手选起点'}]);
});
