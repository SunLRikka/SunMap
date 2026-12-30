'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { carryRequestRecord, carryRequests, newCarryRequestToken } = require('../renderer/common/carry-request.js');
const { bindCarryRequest } = require('../renderer/common/carry-request-ui.js');
const { sharedQuestPlan } = require('../server/protocol.js');

const itemId = 'a'.repeat(24);
const ordinary = { itemId, source: 'task', token: 'f'.repeat(12), count: 2 };
const legacy = ['i:request', ordinary.source, itemId, ordinary.token, ordinary.count].join('|');

test('旧编号全为 f 仍是普通需求，金勾按后缀区分，房间只接收规范记录', () => {
  assert.equal(carryRequestRecord(ordinary), legacy);
  const fir = carryRequestRecord({ ...ordinary, token: 'b'.repeat(12), fir: true, count: 9999, label: '私人任务名' });
  assert.ok(fir.endsWith('|9999|fir'));
  const malformed = [fir + '|fir', legacy + '|FIR', legacy + '|', legacy + '|1'];
  assert.deepEqual(carryRequests(malformed), []);
  assert.equal(sharedQuestPlan([], { map: 'customs', carried: malformed }), null);
  const records = [legacy, fir, legacy + '|fir'];
  const parsed = carryRequests(records);
  assert.deepEqual(parsed.map(r => [r.record, r.fir]), [[legacy, false], [fir, true]]);
  assert.notEqual(parsed[0].taskKey, parsed[1].taskKey);
  for (const source of ['task', 'hideout']) {
    const request = carryRequestRecord({ ...ordinary, source, fir: true });
    assert.equal(carryRequests([request])[0].fir, true);
  }
  for (const bad of [{ fir: 'false' }, { count: 0 }, { count: 10000 }, { count: 1.5 }, { token: [ordinary.token] }]) {
    assert.equal(carryRequestRecord({ ...ordinary, ...bad }), null);
  }
  assert.deepEqual(sharedQuestPlan([], { map: 'customs', carried: records }).carried, [legacy, fir].sort());
});

test('没有 randomUUID 时取 6 字节随机数，重号重取，随机源异常不发请求', () => {
  let attempt = 0;
  const rng = { getRandomValues(bytes) { bytes.fill(attempt++ ? 1 : 255); } };
  assert.equal(newCarryRequestToken([ordinary], rng), '01'.repeat(6));
  assert.equal(newCarryRequestToken([ordinary], { getRandomValues(bytes) { bytes.fill(255); } }), null);
  assert.equal(newCarryRequestToken([], null), null);
  assert.equal(newCarryRequestToken([], { getRandomValues() { throw Error('unavailable'); } }), null);
});

function requestDialog(t) {
  const node = () => ({
    dataset: {}, children: [], classList: { toggle() {} },
    append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
    get childElementCount() { return this.children.length; },
    setAttribute(key, value) { this[key] = value; },
    querySelector() { return this.children.find(el => el['aria-pressed'] === 'true'); },
    get valueAsNumber() { return Number(this.value); },
    get validity() {
      const n = this.valueAsNumber;
      return { valid: Number.isInteger(n) && n >= 1 && n <= Number(this.max) };
    },
  });
  const original = global.document;
  global.document = { createElement: node };
  t.after(() => { if (original) global.document = original; else delete global.document; });
  const fields = Object.fromEntries('title search items pending close count send status'.split(' ').map(k => [k, node()]));
  const tabs = ['hideout', 'task'].map(source => ({ ...node(), dataset: { source } }));
  const dialog = {
    querySelector: selector => fields[selector.slice(4)], querySelectorAll: () => tabs,
    showModal() { this.open = true; }, close() { this.open = false; },
  };
  const records = new Set([legacy]);
  const room = { room: 'r', map: 'customs', mode: 'pve', records, self: 'me', epoch: 1 };
  const rows = [['hideout', false], ['task', false], ['task', true]].map(([source, fir]) =>
    ({ source, fir, itemId, name: '软管', label: '本地名称', missing: 4 }));
  const open = bindCarryRequest(dialog, {
    read: async () => ({ mode: room.mode, rows }), context: () => ({ ...room }), itemName: () => '软管',
    save(old, next) { if (old) assert.ok(records.delete(old)); if (next) records.add(next); },
  });
  return { ...fields, dialog, records, room, open, task: tabs[1] };
}

test('同一件物品在任务和藏身处中独立提出，金勾提示、修改与撤回只作用于选中需求', async t => {
  const { open, task, items, pending, count, send, status, search, records } = requestDialog(t);
  await open();
  items.children[0].onclick();
  assert.equal(send.textContent, '提出需求');
  send.onclick();
  await open();
  task.onclick();
  items.children[0].onclick();
  assert.equal(count.value, '2');
  assert.equal(send.textContent, '更新需求');
  search.value = '金勾';
  search.oninput();
  assert.equal(items.childElementCount, 1);
  items.children[0].onclick();
  assert.equal(count.value, '1');
  assert.equal(send.textContent, '提出金勾需求');
  assert.match(status.textContent, /须在战局中找到.*无法提供金勾/);
  count.value = '3';
  send.onclick();
  const issued = carryRequests(records).find(r => r.fir);
  assert.equal(issued.count, 3);
  assert.equal(records.size, 3);
  await open();
  items.children[1].onclick();
  assert.equal(send.textContent, '更新金勾需求');
  assert.equal(count.value, '3');
  count.value = '4';
  send.onclick();
  assert.equal(carryRequests(records).find(r => r.token === issued.token).count, 4);
  await open();
  pending.children.find(el => /任务.*金勾.*×4/.test(el.textContent)).onclick();
  assert.deepEqual(carryRequests(records).map(r => r.source), ['task', 'hideout']);
  assert.ok(records.has(legacy));
  items.children[1].onclick();
  send.onclick();
  assert.notEqual(carryRequests(records).find(r => r.fir).token, issued.token);
});

test('数量越界、共享关闭、换房间均不发请求，记录满时仍可原位修改', async t => {
  const { open, task, items, send, status, count, records, room, dialog } = requestDialog(t);
  await open();
  task.onclick();
  items.children[1].onclick();
  for (const value of ['', '0', '1.5', '5']) {
    count.value = value;
    send.onclick();
    assert.ok(send.disabled);
  }
  count.value = '1';
  room.blocked = '开启任务共享后可提出需求';
  send.onclick();
  assert.equal(status.textContent, room.blocked);
  room.blocked = '';
  room.room = 'another';
  send.onclick();
  assert.ok(!dialog.open);
  assert.deepEqual([...records], [legacy]);
  for (let i = 1; i < 96; i++) records.add('k:' + i);
  await open();
  items.children[1].onclick();
  send.onclick();
  assert.match(status.textContent, /已满/);
  items.children[0].onclick();
  count.value = '3';
  send.onclick();
  assert.equal(records.size, 96);
  assert.equal(carryRequests(records)[0].count, 3);
});
