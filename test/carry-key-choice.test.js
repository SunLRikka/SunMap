'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ids = ['a','b'];
const names = ['神秘房间符号钥匙','车行封闭区域钥匙'];
const group = 'k:a|b';

test('任选钥匙按组抵扣一次，队友只为实际带入的钥匙承担开门', async () => {
  const view = await import('../renderer/common/quest-carry-view.js');
  const mine = new Set(), peer = new Set(['k:b']);
  const by = new Map([['self',mine],['peer:p',peer]]);
  const lock = keyId => view.teamEntrance({source:'auto-lock',keyId},by,id=>id);
  const key = {ids,names};
  const bring = {keys:[key], members:[{id:'self',name:'我',bring:{keys:[key],items:[]}},
    {id:'peer:p',name:'队友',bring:{keys:[],items:[]}}]};
  const detail = () => view.carryDetailGroups(bring,by)[0].rows[0];
  assert.equal(detail().met,true);
  assert.equal(detail().mine,0);
  assert.deepEqual(detail().owners,['队友']);
  assert.equal(lock('a').locked,true);
  assert.deepEqual(lock('b').companions,['p']);
  assert.deepEqual(view.keyChoiceState(ids,by),[{id:'a',mine:false,held:false},{id:'b',mine:false,held:true}]);
  peer.clear();
  mine.add('k:b');
  assert.equal(view.carryShortage(key,group,mine).left,0);
  assert.equal(detail().mine,1);
  mine.add('k:a');
  assert.equal(detail().mine,1);
  mine.clear();
  mine.add(group);
  assert.equal(detail().met,true);
  assert.equal(lock('a').locked,true);
  assert.equal(lock('b').locked,true);
  assert.ok(view.keyChoiceState(ids,by).every(o=>!o.held));
});

test('任选钥匙显示各自图文与跳蚤等级，中键和右键勾选具体钥匙，撤销不会清掉同组其它记录', async t => {
  const view = await import('../renderer/common/quest-carry-view.js');
  const { carryTile } = await import('../renderer/common/carry-grid.js');
  const js = fs.readFileSync(require.resolve('../renderer/map.js'),'utf8');
  const node = () => ({ childNodes:[], dataset:{}, classList:{toggle(){}}, style:{setProperty(k,v){this[k]=v;}},
    append(...items){this.childNodes.push(...items);}, prepend(...items){this.childNodes.unshift(...items);},
    setAttribute(k,v){this[k]=v;}, getAttribute(k){return this[k];}, addEventListener(k,f){this['on'+k]=f;} });
  const prev = global.document;
  global.document = {createElement:node};
  t.after(() => { if (prev) global.document=prev; else delete global.document; });
  const nav = Object.getOwnPropertyDescriptor(global,'navigator');
  const copied = [], opened = [];
  Object.defineProperty(global,'navigator',{configurable:true,value:{clipboard:{writeText:text=>copied.push(text)}}});
  t.after(() => { if (nav) Object.defineProperty(global,'navigator',nav); else delete global.navigator; });
  const quest = {carried:new Set(),tasksById:new Map()};
  const by = new Map([['self',quest.carried]]);
  const local = new Map(), searchKeys = new Set([group]), foundKeys = new Set();
  const changes = [];
  const start = js.indexOf('function updateCarried(');
  const control = vm.runInNewContext(
    js.slice(start, js.indexOf('api.onQuestInventoryChanged(',start)) +
    js.slice(js.indexOf('function carryControl('),js.indexOf('function personalCarryNote(')) + '\ncarryControl',
    {...view,carryTile,document,quest,searchKeys,foundKeys,openQuestCatalogItem:id=>opened.push(id),state:{cfg:{carryAccess:'always'}},
      storyRaid:()=>({carried:local}),storyCarryLimit:()=>Infinity,personalCarried:()=>quest.carried,
      keySearchMarkers:()=>[],traderPortrait(){},jumpCarryTask(){},storyToast(){},syncKeySearch(){},
      carryHint(tile,ids,apply){apply('',false,['',''],[{buy:16},{buy:25}]);},
      publishQuestPlan(){changes.push([...quest.carried]);},renderQuestCarry(){} });
  const find = (row,name) => row.childNodes.find(n=>n.className===name);
  function render() {
    const row = control({ids,names,heldMembers:[],options:view.keyChoiceState(ids,by)},group,'m',by);
    const options = find(row,'carry-options');
    const tiles = options.childNodes.filter(n=>n.className==='qcarry-chip');
    return {row,options,tiles};
  }
  const press = i => render().tiles[i].onauxclick({button:1,preventDefault(){},stopPropagation(){}});
  const {row,options,tiles} = render();
  const section = view.compactCarryGroup('共享钥匙',[row],null,'keys',new Map());
  assert.equal(section.childNodes[0].textContent,'共享钥匙 · 1');
  assert.equal(section.childNodes[1].style['--carry-items'],2);
  assert.equal(find(row,'carry-meta').childNodes[0].textContent,'任选 1 把');
  assert.equal(find(options,'carry-or').textContent,'或');
  assert.deepEqual(tiles.map(n=>n.dataset.itemLabel),ids);
  assert.deepEqual(tiles.map(n=>find(n,'carry-art').childNodes[0].alt),names);
  assert.deepEqual(tiles.map(n=>find(n,'carry-tier').textContent),['跳蚤 16 级','跳蚤 25 级']);
  for (const tile of tiles) {
    const art=find(tile,'carry-art');
    await tile.onclick({target:{closest:s=>s==='.carry-art'?art:null}});
    await tile.onclick({target:find(tile,'carry-caption'),shiftKey:true});
  }
  assert.deepEqual(opened,ids);
  assert.deepEqual(copied,names);
  assert.equal(changes.length,0);
  press(1);
  assert.deepEqual(changes.at(-1),['k:b']);
  assert.ok(foundKeys.has(group) && !searchKeys.has(group));
  assert.equal(find(render().tiles[1],'carry-selected').textContent,'我已带');
  const first = render().row.childNodes[0].childNodes[0];
  first.checked = true;
  first.onchange();
  assert.deepEqual(changes.at(-1),['k:b','k:a']);
  press(1);
  assert.deepEqual(changes.at(-1),['k:a']);
  assert.ok(foundKeys.has(group));
  press(0);
  assert.equal(quest.carried.size,0);
  assert.equal(foundKeys.size,0);
  for (let i=0;i<95;i++) quest.carried.add('i:other'+i+'|1');
  quest.carried.add(group);
  press(1);
  assert.ok(quest.carried.has('k:b') && !quest.carried.has(group));
  assert.equal(quest.carried.size,96);
});
