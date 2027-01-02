'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');

test('本图要带折叠前后都不把局里搜计成已满足', async () => {
  const { carryStatusText } = await import('../renderer/common/quest-carry-view.js');
  assert.equal(carryStatusText(1, 1), '局里搜 1');
  assert.equal(carryStatusText(4, 2), '局里搜 2 · 已满足 2');
  assert.equal(carryStatusText(1, 0), '已满足 1');
  assert.equal(carryStatusText(0, 0), '已满足 0');
});

test('解锁角标只提示仍需解锁的物品，可选始终显示或关闭，仓库按钮始终优先', async () => {
  const { carryAccessLabel } = await import('../renderer/common/carry-grid.js');
  const locked = {buy:25,protected:true};
  const ready = {buy:25,protected:false};
  assert.equal(carryAccessLabel([locked]),'跳蚤 25 级');
  assert.equal(carryAccessLabel([locked, {buy:15,levelUnknown:true}]), '跳蚤 15 级');
  assert.equal(carryAccessLabel([locked, ready]),'');
  assert.equal(carryAccessLabel([{...locked,obtainable:true}]),'');
  assert.equal(carryAccessLabel([ready],'always'),'跳蚤 25 级');
  assert.equal(carryAccessLabel([{...locked,total:1}],'always'),'');
  assert.equal(carryAccessLabel([{blocked:true}]),'禁售');
  assert.equal(carryAccessLabel([locked],'never'),'');
  assert.equal(carryAccessLabel([{season:true}],'always'),'');
});

test('共享钥匙的需求队号按全房在线 ID 分配，重名、视角、跨图和筛选不改变编号', async () => {
  const { roomMemberBadges, memberMarks, selectedMembers, sharingPeers } = await import('../renderer/common/quest-members.js');
  const { keyUsers, keyNeededBy } = await import('../renderer/common/quest-carry-view.js');
  const { pruneRoomToOnline } = await import('../renderer/common/room.js');
  const peers = [{ id: 'z', nick: '陈', map: 'woods' }, { id: 'b', sharing: { tasks: false } }, { id: 'a', nick: '陈' }];
  const room = { self: { id: 'm' }, peers, quests: { z: ['x'], a: ['y'], b: ['x'], gone: ['z'] },
    annos: { woods: [{ owner: 'b' }] } };
  const badges = roomMemberBadges('m', peers);
  assert.deepEqual([...badges], [['a','①'], ['b','②'], ['m','③'], ['z','④']]);
  assert.deepEqual([...roomMemberBadges('a', [{id:'b'}, {id:'m'}, {id:'z', nick:'改名'}])], [...badges]);
  assert.equal(roomMemberBadges('m', []).size, 0);
  const online = pruneRoomToOnline(room);
  assert.deepEqual(online.quests, { z: ['x'], a: ['y'] });
  assert.deepEqual(online.annos.woods, [{ owner: 'b' }]);
  assert.deepEqual(room.quests.b, ['x']);
  const members = [room.self, ...sharingPeers(online)].map(({ id, nick }) => ({
    id: id === 'm' ? 'self' : 'peer:' + id, badge: badges.get(id), name: nick || '我',
    bring: { keys: [{ ids: id === 'z' ? ['b','a'] : ['a','b'] }] },
  }));
  assert.equal(memberMarks(keyUsers(members, ['b','a'])), '①③④');
  assert.deepEqual(keyNeededBy(members, ['a','b']), ['我','陈','陈']);
  const chosen = selectedMembers(members,new Set(['peer:z']));
  assert.equal(memberMarks(keyUsers(chosen,['a','b'])), '④');
  assert.equal(memberMarks(keyUsers(chosen,['a'])), '');
});

test('简述随指针定位，靠近边缘向内翻转，局里搜从个人待带数量中扣除', () => {
  const { carryPopupPosition } = require('../renderer/common/carry-grid');
  const { personalCarryStatus } = require('../renderer/common/quest-carry-view');
  assert.deepEqual(carryPopupPosition(100, 110, 120, 80, 500, 400), {left:112, top:122});
  assert.deepEqual(carryPopupPosition(480, 380, 120, 80, 500, 400), {left:348, top:288});
  const member = { bring:{keys:[{ids:['b','a']},{ids:['c']}], items:[]} };
  const records = new Map([['self',new Set()]]);
  const status = personalCarryStatus(member, records, {}, {}, new Set(['k:a|b']));
  assert.match(status, /局里搜 1 组.*待带 1/);
  assert.equal(records.get('self').size, 0);
});

test('手动完成后只恢复对应任务、地图、完成分组，手动收起也保留', async () => {
  const { rememberObjectiveGroups } = await import('../renderer/common/quest-render-state.js');
  const group = (taskId, mapId, completed, open = false) => ({
    open, dataset: { mapId, completed: String(completed) }, closest: () => ({ dataset: { taskId } }),
  });
  let nodes = [group('eagle', 'shoreline', false, true), group('eagle', '', true, true),
    group('eagle', 'woods', false)];
  const list = { querySelectorAll: selector => selector.endsWith('[open]') ? nodes.filter(g => g.open) : nodes };
  const restore = rememberObjectiveGroups(list);
  nodes = [group('other', 'shoreline', false), group('eagle', 'shoreline', true),
    group('eagle', 'woods', false), group('eagle', '', true), group('eagle', 'shoreline', false)];
  restore();
  assert.deepEqual(nodes.map(g => g.open), [false, false, false, true, true]);
  nodes[4].open = false;
  rememberObjectiveGroups(list)();
  assert.equal(nodes[4].open, false);
});

test('the full carry view groups shared keys and consumables by their requirements and owners', async () => {
  const { carryDetailGroups } = await import('../renderer/common/quest-carry-view.js');
  const { memberCarryForMap } = await import('../renderer/common/phase6-map-ui.js');
  const members = Array.from({ length: 4 }, (_, index) => ({
    id: `peer:${index}`, name: `队友${index}`, options: { checked: new Set([`task-${index}`]) },
  }));
  const tasks = members.map((_, index) => ({
    id: `task-${index}`, maps: ['customs'], name: `任务${index}`,
    objectives: [{ type: 'plantItem', maps: ['customs'], count: index + 1, item: `item-${index}`, requiredKeys: [['key-b', 'key-a']] }],
  }));
  const bring = memberCarryForMap(tasks, 'customs', members, { itemName: id => id });
  const groups = carryDetailGroups(bring, new Map([['peer:2', new Set(['k:key-a|key-b', 'i:item-2'])]]));
  assert.equal(groups.length, 5);
  assert.deepEqual(groups[0].rows[0].neededBy, members.map(member => member.name));
  assert.deepEqual(groups[0].rows[0].owners, ['队友2']);
  assert.equal(groups[3].rows[0].name, 'item-2 ×3');
  assert.deepEqual(groups[3].rows[0].owners, ['队友2']);
  assert.deepEqual(groups[4].rows[0].owners, []);
});
test('隐藏已满足按全队钥匙和成员消耗品数量判断，修改需求不会沿用旧数量', async () => {
  const { carryDetailGroups, setCarriedCount, carriedCount } = await import('../renderer/common/quest-carry-view.js');
  const key = { ids:['key'], names:['钥匙'], tasks:['任务'], taskIds:['t'] };
  const item = { id:'beacon', name:'标记器', count:3, taskIds:['t'] };
  const bring = { keys:[key], members:['self','peer'].map(id => ({ id, name:id, bring:{ keys:[key], items:[item] } })) };
  const mine = new Set();
  const by = new Map([['self', mine], ['peer',new Set(['k:key','i:beacon|3'])]]);
  setCarriedCount(mine, 'i:beacon', 2);
  const missing = carryDetailGroups(bring, by, true);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].rows[0].mine, 2);
  assert.deepEqual(missing[0].rows[0].taskIds, ['t']);
  assert.deepEqual(missing[0].rows[0].itemIds, ['beacon']);
  setCarriedCount(mine, 'i:beacon', 3);
  assert.equal(carryDetailGroups(bring, by, true).length, 0);
  assert.equal(carryDetailGroups(bring, by, false).length, 3);
  setCarriedCount(mine, 'i:beacon', 0);
  assert.equal(carriedCount(mine, 'i:beacon'), 0);
});

test('stored carry-only state initializes the panel and can be reversed', async () => {
  const { setCarryOnly } = await import('../renderer/common/quest-carry-view.js');
  const classes = new Set();
  const panel = { classList: { toggle: (name, value) => value ? classes.add(name) : classes.delete(name) } };
  const button = { setAttribute: (name, value) => { button[name] = value; } };
  setCarryOnly(panel, button, true);
  assert.ok(classes.has('quest-carry-only'));
  assert.equal(button['aria-expanded'], 'false');
  assert.equal(button.textContent, '展开任务列表');
  setCarryOnly(panel, button, false);
  assert.equal(classes.size, 0);
  assert.equal(button['aria-expanded'], 'true');
});

test('position heartbeats and ordering cannot dirty a task render, but plans and selection changes can', async () => {
  const { roomQuestRenderSignature, questListRenderSignature } = await import('../renderer/common/quest-render-state.js');
  const peers = [{ id: 'a', pos: { x: 0 }, plan: { map: 'customs', hidden: ['a1', 'a2'] } }, { id: 'b' }];
  const room = { status: 'online', caps: ['quests'], quests: { a: ['one'], b: ['two'] } };
  const baseline = roomQuestRenderSignature(room, peers);
  assert.equal(roomQuestRenderSignature(room, [peers[1], { ...peers[0], pos: { x: 100 } }]), baseline);
  assert.notEqual(roomQuestRenderSignature(room, [peers[0], { ...peers[1], map: 'customs' }]), baseline);
  assert.notEqual(roomQuestRenderSignature({ ...room, quests: { a: ['one'] } }, peers), baseline);
  assert.notEqual(roomQuestRenderSignature(room, [{ ...peers[0], plan: { hidden: ['a1'] } }, peers[1]]), baseline);
  assert.equal(questListRenderSignature(['customs'], [true], new Set(['a', 'b'])),
    questListRenderSignature(['customs'], [true], new Set(['b', 'a'])));
  assert.notEqual(questListRenderSignature(['customs'], [true], new Set(['a'])),
    questListRenderSignature(['customs'], [false], new Set(['a'])));
});

test('房间同步只在可见任务、顺序和本机筛选相同的情况下复用原行', async () => {
  const { canReuseQuestRows } = await import('../renderer/common/quest-render-state.js');
  const a = { id: 'a' }, b = { id: 'b' };
  const original = { localSignature: 'mine', dump: {}, guides: {}, filtered: [a, b] };
  assert.equal(canReuseQuestRows(original, {...original, filtered:[a,b], signature:'peer changed'}), true);
  for (const change of [{ filtered:[a] }, { filtered:[b,a] }, { filtered:[a,{...b}] }, { dump:{} }, { guides:{} }, { localSignature:'all' }]) {
    assert.equal(canReuseQuestRows(original, {...original,...change}), false);
  }
});

test('列表筛选仅复用同一批次的任务行，切图、更新进度和房间同步均丢弃旧行', async () => {
  const { questFilterRows, questListRenderSignature } = await import('../renderer/common/quest-render-state.js');
  const task = { id: 'same' }, duplicate = { ...task };
  const done = new Set(), skipped = new Set();
  const signature = (room = 'alone') => questListRenderSignature(['map', room], [], done, skipped);
  const prior = { rowSignature: signature(), rows: new Map([[task, 'first'], [duplicate, 'second']]),
    dump: {}, guides: {}, detail: {} };
  const next = { ...prior, localSignature: 'different filter' };
  const reused = questFilterRows(prior, next, true);
  assert.equal(reused.get(task), 'first');
  assert.equal(reused.get(duplicate), 'second');
  assert.equal(questFilterRows(prior, next, false).size, 0);
  assert.equal(questFilterRows(null, next, true).size, 0);
  for (const change of [{ dump: {} }, { guides: {} }, { detail: {} }, { rowSignature: signature('new peer') }]) {
    assert.equal(questFilterRows(prior, { ...next, ...change }, true).size, 0);
  }
  for (const changed of [done, skipped]) {
    changed.add('objective');
    assert.equal(questFilterRows(prior, { ...next, rowSignature: signature() }, true).size, 0);
    changed.clear();
  }
});

test('按任务汇总 MS2000 用量，跳蚤只显示一次购买门槛', async () => {
  const {mapBringList} = await import('../renderer/common/quest-filter.js');
  const {carryTaskLabel, carryFleaLabel, carryDetailGroups} = await import('../renderer/common/quest-carry-view.js');
  const mark = id => ({id, type:'mark', maps:['map'], item:'ms', text:''});
  const tasks = [{id:'a',name:'医疗隐私',objectives:[mark('x')]},{id:'b',name:'麻醉',objectives:[mark('y'), mark('z')]}];
  const bring = mapBringList(tasks,'map',{itemName: () => 'MS2000'});
  const [group] = carryDetailGroups({keys:[],members:[{id:'self',name:'我',bring}]},new Map());
  const [row] = group.rows;
  assert.equal(row.count,3);
  assert.deepEqual(tasks.map(t=>carryTaskLabel(t.name,t.id,row.taskCounts)),['医疗隐私 ×1','麻醉 ×2']);
  assert.equal(carryFleaLabel({buy:17,protect:true}), '跳蚤 17 级');
  assert.equal(carryFleaLabel({blocked:true}), '不可交易');
});

test('同图代带按接收人、任务和物品隔离，重连和迟加入回放全量记录，停共享后失效', async () => {
  const { carryHelpContext, carryHelp, setCarriedCount, carriedCount, carryDetailGroups } = await import('../renderer/common/quest-carry-view.js');
  const { sanitizeQuestPlan } = require('../server/protocol');
  const hose = { id:'hose', count:3, name:'软管', taskCounts:new Map([['chem',2],['other',1]]) };
  const a = new Set(['i:hose|1']);
  const room = { status:'online', caps:['quest-plan'], self:{id:'helper'}, peers:[{id:'mate'}] };
  const ctx = () => carryHelpContext(room, 'customs', a, true, id => id);
  const edit = carryHelp(hose, 'peer:mate', ctx()).edits[0];
  setCarriedCount(a, edit.key, 2);
  assert.equal(carriedCount(a,'i:hose'), 1);
  assert.equal(carryHelp(hose, 'self', ctx()).assigned, 0);
  assert.equal(carryHelp(hose, 'peer:mate', ctx()).assigned, 2);
  assert.equal(carryHelp({...hose, taskCounts:new Map([['other',1]])},'peer:mate',ctx()).assigned, 0);
  const plan = sanitizeQuestPlan({ map:'customs', carried:[...a] });
  const replay = () => ({ ...room, self:{id:'mate'}, peers:[{id:'helper', plan}] });
  const receiver = (map = 'customs', share = true) => carryHelpContext(replay(), map, new Set(), share, id => id);
  assert.equal(carryHelp(hose,'self',receiver()).assigned, 2);
  const { carryShortage } = await import('../renderer/common/quest-carry-view.js');
  const { mapBringList } = await import('../renderer/common/quest-filter.js');
  const tasks = [...hose.taskCounts].map(([id, count]) => ({ id, name:id,
    objectives:[{id:'plant-' + id, type:'plantItem', item:'hose', count, maps:['customs']}] }));
  const [item] = mapBringList(tasks, 'customs', { includeObjectives:true, itemName:id=>id }).items;
  assert.deepEqual(carryShortage(item,'i:hose',new Set(),receiver()),
    { left:1, taskIds:['other'], objectiveIds:['plant-other'] });
  assert.equal(carryShortage(item,'i:hose',new Set(['i:hose|1']),receiver()).left,0);
  assert.equal(carryHelp(hose,'peer:mate',ctx()).localOnly,true);
  room.caps.push('quest-assist');
  assert.equal(carryHelp(hose,'peer:mate',ctx()).localOnly,false);
  assert.equal(carryHelp(hose,'self',receiver('woods')).assigned, 0);
  assert.equal(carryHelp(hose,'self',receiver('customs', false)).assigned, 0);
  const bring = { keys:[],members:[{id:'self',name:'我',bring:{items:[hose]}}] };
  assert.equal(carryDetailGroups(bring,new Map([['self', new Set(['i:hose|1'])]]),true,receiver()).length,0);
  setCarriedCount(a,edit.key,0);
  assert.deepEqual([...a], ['i:hose|1']);
  room.caps = [];
  assert.equal(ctx(),null);
});

test('中键代带与进图核对按同一顺序扣除队友自带和其他人代带，再按只撤本人的记录', async () => {
  const { carryHelpContext, carryHelp, carryAssistToggle, carryAssistChoices, setCarriedCount } =
    await import('../renderer/common/quest-carry-view.js');
  const item = { id:'hose', name:'软管', count:6, taskCounts:new Map([['a',3],['b',3]]) };
  const mine = new Set(['i:hose|1']);
  const room = { status:'online', caps:['quest-plan','quest-assist'], self:{id:'helper'}, peers:[
    { id:'mate', plan:{map:'m', carried:['i:hose|1']} },
    { id:'other', plan:{map:'m', carried:['i:help|mate|a|hose|0|1']} },
  ] };
  const ctx = () => carryHelpContext(room, 'm', mine, true, id => id);
  const member = { id:'peer:mate', peerId:'mate', name:'队友', bring:{items:[item]} };
  const help = () => carryHelp(item, member.id, ctx());
  const edits = carryAssistToggle(help(), 1);
  assert.deepEqual(edits.map(e => e.count), [1,3]);
  const choices = carryAssistChoices([member], ctx());
  assert.ok(choices.every(row => row.itemId === item.id));
  assert.deepEqual(choices.map(({member,item,itemId,localOnly,...e}) => e), edits);
  assert.deepEqual(carryAssistToggle(help(), 5), []);
  for (const edit of edits) setCarriedCount(mine, edit.key, edit.count);
  assert.equal(help().assigned, 5);
  for (const edit of carryAssistToggle(help(), 1)) setCarriedCount(mine, edit.key, edit.count);
  assert.deepEqual([...mine], ['i:hose|1']);
  assert.equal(help().assigned, 1);
  room.status = 'offline';
  assert.deepEqual(carryAssistToggle(help(), 1), []);
  assert.deepEqual(carryAssistToggle(null, 0), []);
});

test('队友消耗品中键一次提交整格，满额时不部分写入，右键不会触发代带', async t => {
  const view = await import('../renderer/common/quest-carry-view.js');
  const { carryTile } = await import('../renderer/common/carry-grid.js');
  const js = require('node:fs').readFileSync(require.resolve('../renderer/map.js'),'utf8');
  const node = () => ({ childNodes:[], dataset:{}, classList:{toggle(){}}, addEventListener(){},
    append(...items){this.childNodes.push(...items);}, prepend(...items){this.childNodes.unshift(...items);},
    setAttribute(k,v){this[k]=v;} });
  global.document = {createElement:node};
  t.after(() => {delete global.document;});
  const room = {status:'online', caps:['quest-plan','quest-assist'], self:{id:'me'}, peers:[{id:'mate'}]};
  const item = {id:'hose', ids:['hose'], names:['软管'], taskCounts:new Map([['a',1],['b',1]])};
  const quest = {tasksById:new Map(), carried:new Set()};
  let published = 0, rendered = 0;
  const notes = [];
  const control = require('node:vm').runInNewContext(
    js.slice(js.indexOf('function carryControl('), js.indexOf('function personalCarryNote(')) + '\ncarryControl',
    {...view, carryTile, document, quest, searchKeys:new Set(), peerNameOf:id=>id, carryHint(){},
      jumpCarryTask(){}, traderPortrait(){}, storyToast:s=>notes.push(s), showQuestNotice:s=>notes.push(s),
      publishQuestPlan(){published++;}, renderQuestCarry(){rendered++;} });
  const tile = () => {
    const ctx = view.carryHelpContext(room,'m',quest.carried,true,id=>id);
    const help = view.carryHelp(item,'peer:mate',ctx);
    return control(item,'i:hose','m',new Map(),'peer:mate',2,help).childNodes.find(n=>n.className==='qcarry-chip');
  };
  const press = button => ({button, preventDefault(){this.prevented=true;}, stopPropagation(){this.stopped=true;}});
  const first = tile();
  assert.match(first['aria-description'],/中键代带/);
  const middle = press(1);
  first.onmousedown(middle);
  assert.ok(middle.prevented);
  first.onauxclick(press(2));
  assert.equal(published,0);
  first.onauxclick(middle);
  assert.ok(middle.stopped);
  assert.deepEqual([...quest.carried],['i:help|mate|a|hose|0|1','i:help|mate|b|hose|0|1']);
  const undo = tile();
  assert.match(undo['aria-description'],/中键撤销代带/);
  undo.onauxclick(press(1));
  assert.equal(quest.carried.size,0);
  quest.carried = new Set(Array.from({length:95},(_,i)=>'i:other'+i+'|1'));
  tile().onauxclick(press(1));
  assert.equal(quest.carried.size,95);
  assert.match(notes.pop(),/已满/);
  room.status = 'offline';
  tile().onauxclick(press(1));
  assert.match(notes.pop(),/共享设置/);
  assert.equal(published,2);
  assert.equal(rendered,2);
});

test('本机跳过队友目标保留兄弟目标和原始编号，不吞本人同目标，撤销不改队友快照', async () => {
  const {peerObjectiveMask, routeOwners} = await import('../renderer/common/quest-members.js');
  const {questObjectiveModel} = await import('../renderer/common/phase6-map-ui.js');
  const hidden = ['c'], peer={plan:{hidden}}, local=new Set(['a']);
  const task = {id:'t',objectives:['a','b','c'].map(id=>({id,maps:['m'],text:id}))};
  const member = id=>({id, options:{checked:new Set(['t']), hiddenObjectives:id==='self'?new Set():peerObjectiveMask(peer,local)}});
  const members = [member('self'),member('peer')];
  assert.deepEqual(routeOwners(members,'t','a').map(m=>m.id),['self']);
  assert.equal(routeOwners(members,'t','b').length,2);
  const model=()=>questObjectiveModel(task,'m',peerObjectiveMask(peer,local)).entries;
  assert.deepEqual(model().map(e=>e.index),[1]);
  local.clear();
  assert.deepEqual(model().map(e=>e.objective.id),['a','b']);
  assert.deepEqual(hidden,['c']);
});
test('队号占位、重号、昵称首字按整个房间稳定分配，不受观察者和共享顺序影响', async () => {
  const { roomMemberBadges } = await import('../renderer/common/quest-members.js');
  const party = [{ id:'a', memberMark:'3' }, { id:'b', memberMark:'杨' }, { id:'c', memberMark:'3' }, { id:'d' }, { id:'e' }];
  for (const me of party) {
    const others = party.filter(p => p.id !== me.id).reverse();
    assert.deepEqual([...roomMemberBadges(me.id, others, me.memberMark).values()], ['3', '杨', '①', '②', '④']);
  }
});

test('携带格优先社区叫法，区分盔罩、枪与弹匣、镜头和楼栋，悬浮仍用完整原名', async () => {
  const { carryCaption, carryGridText } = await import('../renderer/common/carry-grid.js');
  const cases = [
    ['6B47 Ratnik-BSh 头盔（橄榄绿）','6B47','', '6B47 头盔'],
    ['6B47 Ratnik-BSh 头盔（极地数码迷彩盔罩）','6B47 EMRA','', '6B47 头盔（极地）'],
    ['Peltor ComTac 2 耳机（橄榄绿）','ComTac 2','', 'ComTac2 耳机'],
    ['BNTI Gzhel-K（彩瓷-K）防弹衣','Gzhel-K','', 'Gzhel-K 小灰甲'],
    ['WIFI摄像头','摄像头','', 'WiFi 摄像头'],
    ['OLI物流部钥匙','物流办公室','OLI', 'OLI 物流钥匙'],
    ['疗养院西楼 205 房间钥匙','西205','疗养院西楼','疗养院西楼 · 205钥匙'],
    ['RB-ST钥匙','RB-ST','军用车辆与装备检修中心','装备检修中心 · RB-ST'],
    ['DVL-10 7.62x51 10发弹匣','DVL-10','','DVL-10 10发弹匣'],
    ['DVL-10 7.62x51 栓动式狙击步枪','DVL-10','','DVL-10 步枪'],
    ['Trijicon REAP-IR热成像步枪瞄准镜','REAP-IR','','REAP-IR 热成像'],
    ['7.62x51mm TCW SP 弹药包（20发装）','TCW SP','','TCW SP 弹药包 20发'],
  ];
  for (const [name,short,building,expected] of cases) {
    assert.equal(carryCaption(name,building,short),expected);
    assert.equal(carryGridText({names:[name],required:2}).title,name+' ×2');
  }
  assert.notEqual(carryCaption('MP-155 "Ultima"热成像摄像头','','Ultima热成像'),'WiFi 摄像头');
  assert.equal(carryCaption('未知的新装备（全新型号）'), '未知的新装备（全新型号）');
});

test('本图要带保留宿舍楼和房号，按预留后的可用量和可执行交易判断缺口', async () => {
  const { carryCaption, carrySupplyReport } = await import('../renderer/common/carry-grid.js');
  assert.equal(carryCaption('宿舍218房间钥匙', '三层宿舍楼'), '三层宿舍楼 · 218钥匙');
  assert.equal(carryCaption('宿舍206房间钥匙', '双层宿舍楼'), '双层宿舍楼 · 206钥匙');
  assert.equal(carryCaption('拖车停车场工棚钥匙', ''), '拖车停车场工棚钥匙');
  const stock = { total: 2, fir: 1, reserved: 1, available: 1, offers: ['大妈未解锁'] };
  assert.equal(carrySupplyReport([stock], 1).obtainable, true);
  assert.equal(carrySupplyReport([stock], 2).obtainable, false);
  assert.match(carrySupplyReport([stock], 2).summary, /预留 1 · 可拿 1\n先拿不带勾的.*\n还缺 1/);
  const buy = { total:0, available:0, obtainable:true, offers:['大妈 · 购买'] };
  assert.equal(carrySupplyReport([stock, buy], 2).obtainable, true);
  assert.match(carrySupplyReport([buy], 1).summary, /大妈 · 购买/);
});
