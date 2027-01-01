'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mountToolbar, toolbarButtons, roomRoster } = require('../renderer/common/map-controls');
const { RoomClient } = require('../src/room-client');

test('顶栏常用入口直达，更多菜单复用可配置的原按钮且不重复注册', () => {
  const html = require('node:fs').readFileSync(require.resolve('../renderer/map.html'), 'utf8');
  const bar = html.match(/<header class="topbar">([\s\S]*?)<\/header>/)[1];
  const [main, rest] = bar.split('<div id="toolbar-menu"');
  const menu = rest.split('id="anno-bar"')[0];
  assert.match(main, /id="toolbar-more" popovertarget="toolbar-menu"/);
  assert.match(menu, /popover="auto"/);
  for (const id of ['btn-settings','btn-quests','btn-legend','btn-mini','btn-route','btn-stash','btn-library',
    'map-select','floor-select','set-ui-scale','quest-shot-add','route-leader']) {
    assert.ok(main.includes('id="' + id + '"'), id);
  }
  for (const id of ['btn-measure','btn-draw','btn-map-callout','btn-bigmap','btn-field-review','btn-import','tutorial-entry','btn-about']) {
    assert.ok(menu.includes('id="' + id + '"') && toolbarButtons[id], id);
  }
  for (const id of Object.keys(toolbarButtons)) assert.equal(html.split('id="' + id + '"').length, 2, id);
});

test('顶栏只接受登记的按钮，设置始终可达，隐藏尺子和全部恢复同时更新起点选择', t => {
  const controls = new Map(), rows = [], saved = [];
  const document = {
    createElement() { return { append(input) { this.input = input; } }; },
    getElementById(id) {
      if (!controls.has(id)) controls.set(id, { toggleAttribute(attr, on) { this[attr] = on; } });
      return controls.get(id);
    },
  };
  const old = Object.getOwnPropertyDescriptor(globalThis,'document');
  globalThis.document = document;
  t.after(() => old ? Object.defineProperty(globalThis,'document',old) : Reflect.deleteProperty(globalThis,'document'));
  const root = { append(label) { rows.push(label.input); } };
  const paint = mountToolbar(root,['btn-settings','btn-measure','unknown'], ids => saved.push(ids));
  assert.equal(rows.length, Object.keys(toolbarButtons).length);
  assert.ok(!controls.has('btn-settings') && !controls.has('unknown'));
  const hidden = id => controls.get(id)['data-toolbar-hidden'];
  assert.ok(hidden('btn-measure') && hidden('ruler-mode'));
  rows.find(input => input.value==='btn-quests').checked = false;
  root.onchange();
  assert.deepEqual(saved[0].sort(), ['btn-measure','btn-quests']);
  controls.get('toolbar-reset').onclick();
  assert.deepEqual(saved[1], []);
  assert.ok(!hidden('ruler-mode') && rows.every(input=>input.checked));
  paint('btn-measure');
  assert.equal(hidden('btn-measure'),false);
});

test('同名玩家按 ID 区分，名单包含未共享者，队长仅可移交给支持路线的队友', () => {
  const room = { status:'online', caps:['room-leader'], self:{id:'id001',nick:'小队'},
    peers:[{id:'id002',nick:'小队',routeCap:true},{id:'id003',nick:'旧客户端'}],
    quests:{id002:['quest1'], id003:[]}, leaderId:'id001',hostId:'id001' };
  const members = roomRoster(room);
  assert.equal(members.length,3);
  assert.equal(members[0].name,'小队#001');
  assert.equal(members[0].role,'队长');
  assert.equal(members.find(p=>p.sharing).name,'小队#002');
  assert.deepEqual(members.filter(p=>p.transfer).map(p=>p.id),['id002']);
  assert.deepEqual(roomRoster({...room,status:'reconnecting'}),[]);
  const legacy = roomRoster({...room,caps:['route-leader'],leaderId:'id002'});
  assert.equal(legacy[0].role,'报点管理');
  assert.equal(legacy.find(p=>p.id==='id002').role,'路线队长');
  assert.ok(!legacy.some(p=>p.transfer));
});

test('名册只允许成员操作自己的申请，队长看到待批和默认队长，旧服仍能直接移交', () => {
  const leader = { id:'lead1', nick:'同名', routeCap:true };
  const member = { id:'user2', nick:'同名', routeCap:true };
  const old = { id:'user3', nick:'同名' };
  const state = { status:'online', caps:['route-leader','room-leader','leader-request'], leaderId:leader.id,
    defaultLeaderId:member.id, leaderRequests:[member.id], self:leader, peers:[member,old] };
  const roster = roomRoster(state);
  assert.equal(roster[0].canRequest,false);
  assert.deepEqual(roster.filter(p=>p.pending && p.transfer && p.preferred).map(p=>p.id),[member.id]);
  assert.ok(!roster.some(p=>p.canRequest));
  const self = roomRoster({...state,self:member,peers:[leader,old]});
  assert.deepEqual(self.filter(p=>p.canRequest && p.pending).map(p=>p.id),[member.id]);
  assert.ok(!self.some(p=>p.transfer));
  const legacy = roomRoster({...state,caps:['route-leader','room-leader']});
  assert.ok(!legacy.some(p=>p.canRequest || p.preferred || p.pending));
  assert.deepEqual(legacy.filter(p=>p.transfer).map(p=>p.id),[member.id]);
  assert.ok(!roomRoster({...state,leaderId:null}).some(p=>p.canRequest || p.pending || p.preferred));
});

test('连接被替换时立即清除队长、申请、小队、路线与报点权限', () => {
  const client = new RoomClient();
  Object.assign(client.state,{status:'online', leaderId:'id001', hostId:'id001',
    leaderRequests:['id002'], defaultLeaderId:'id002', squadName:'甲队',
    calloutScope:'previous', callouts:[{}], squadRoute:{mapId:'woods'}});
  client.onMessage(JSON.stringify({t:'err', code:'replaced'}));
  for (const key of ['leaderId','hostId','calloutScope','squadRoute']) assert.equal(client.state[key],null);
  assert.deepEqual(client.state.callouts,[]);
  assert.deepEqual(client.state.leaderRequests,[]);
  assert.equal(client.state.defaultLeaderId,null);
  assert.equal(client.state.squadName,'');
  client.destroy();
});
