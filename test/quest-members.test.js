'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { nextSelection, selectedMembers, sharingPeers, selectedCarryPeers, bindMemberPickers, questMarkerScope } = require('../renderer/common/quest-members.js');

const me = { id: 'self', name: '我' };
const a = { id: 'peer:a', name: '同名' }, b = { id: 'peer:b', name: '同名' };

test('地图只保留已选成员的剧情和行动标记，不改本人的共享内容或顺路候选', () => {
  const room = { self: { id: 'me' }, peers: [{id:'a'}, {id:'b'}, {id:'off', sharing:{tasks:false}}] };
  const operation = { id:'daily' };
  const all = [
    {kind:'story', mine:true, peers:['a','b']},
    {kind:'operation', mine:true, peers:['b'], operation},
    {kind:'story', mine:false, peers:['a']},
  ];
  const names = owners => [...owners].map(id => id || '我').join('+');
  const visible = ids => questMarkerScope(room, ids).personal(all, names);
  const selected = visible([b.id]);
  assert.deepEqual(selected.map(r => [r.mine, r.peers, r.ownersText]), [[false,['b'],'b'],[false,['b'],'b']]);
  assert.equal(selected[1].operation, null);
  assert.deepEqual(visible(['self', a.id]).map(r => r.ownersText), ['我+a','我','a']);
  assert.deepEqual(visible(['peer:off','peer:offline']).map(r => r.ownersText), ['我','我']);
  assert.equal(visible(null), all);
  assert.deepEqual(all[0], {kind:'story', mine:true, peers:['a','b']});
  assert.equal(all[1].operation, operation);
});

test('三处选择器共享稳定 ID，队友筛选不把本人加回路线，断线不丢选择', t => {
  function element(id) {
    return { id, children: [], dataset: { showCount: String(id === 'quest-peers') },
      addEventListener(type, fn) { this[type] = fn; }, setAttribute() {}, matches() { return false; },
      replaceChildren() { this.children = []; }, append(...args) { this.children.push(...args); },
      querySelectorAll() { return []; }, get childElementCount() { return this.children.length; } };
  }
  const buttons = new Map();
  const doc = { createElement: element, body: element(), getElementById(id) {
    const button = element(id);
    buttons.set(id, button);
    return button;
  } };
  const original = global.document;
  global.document = doc;
  t.after(() => { if (original) global.document = original; else delete global.document; });
  const sources = [];
  const { pickCarry, pickRoute, pickPeers } = bindMemberPickers(doc, peerOnly => sources.push(peerOnly));
  const click = (id, row, checked) => {
    const input = buttons.get(id).popoverTargetElement.children[row].children[0];
    input.checked = checked;
    input.change();
  };
  assert.deepEqual(pickCarry([me, a, b]), [me, a, b]);
  click('qcarry-member', 1, false);
  assert.deepEqual(pickRoute([me, a, b]), [a, b]);
  click('route-members', 3, false);
  assert.deepEqual(pickPeers([a, b]), [a]);
  click('quest-peers', 2, true);
  assert.deepEqual(pickRoute([me, b, a]), [b, a]);
  assert.deepEqual(sources, [false, false, true]);
  pickPeers.restore([a.id]);
  assert.deepEqual(pickCarry([me]), [me]);
  assert.deepEqual(pickRoute([me, a]), [a]);
  pickRoute.restore(null);
  assert.deepEqual(pickPeers([a, b]), [a, b]);
});

test('未共享和代带成员的边界，明确关闭共享立即失效', () => {
  const room = { self: { id: 'me' }, peers: [{ id: 'a' }, { id: 'b', sharing: { tasks: false } }, { id: 'volunteer' }],
    quests: { a: ['task'], b: ['stale'] } };
  assert.deepEqual(sharingPeers(room).map(p => p.id), ['a']);
  assert.deepEqual(selectedCarryPeers(room, null).map(p => p.id), ['a', 'volunteer']);
  assert.deepEqual(selectedCarryPeers(room, [b.id]), []);
  const ids = nextSelection(null, [a, b], a.id, false, true);
  assert.deepEqual(selectedMembers([me, a, b], ids), [me, b]);
  assert.deepEqual(selectedMembers([me, a, b], nextSelection(ids, [a, b], null, false, true)), [me]);
  assert.equal(nextSelection(ids, [me, a, b], null, true, false), null);
});
