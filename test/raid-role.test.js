'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseLogLine } = require('../src/parsers');
const { createRaidContinuity } = require('../src/raid-continuity');
const { inferRaidRole } = require('../src/raid-role');
const { recognizeRaidExtracts, nameIndex, matchName } = require('../src/raid-extracts');
const { evacuationETA, endRaidPatch } = require('../src/raid-clock');
const maps = require('../src/maps-data');

function log(text) {
  return parseLogLine('2026-12-20 10:00:00.000|Info|application|' + text);
}

test('玩家角色来自进局行，迟到的同局角色可补录，战局结束清除', () => {
  assert.equal(log('TRACE-NetworkGameCreate profileStatus: {"Location":"bigmap", "IsScav":true}').raidRole, 'scav');
  assert.equal(log('TRACE-NetworkGameCreate Side=PMC').raidRole, 'pmc');
  assert.equal(log('BotSpawn IsScav:true'), null);
  assert.equal(log('PlayerSpawnEvent:1 IsScav:true').raidRole, undefined);
  for (const [side, role] of [['Savage', 'scav'], ['Scav', 'scav'], ['Usec', 'pmc'], ['Bear', 'pmc']]) {
    const event = log(`TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-123, Side: ${side}'`);
    assert.equal(event.raidRole, role);
  }
  assert.equal(log("TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, GameMode: scav' ").raidRole, undefined);
  const continuity = createRaidContinuity();
  continuity.feed(log("TRACE-NetworkGameCreate profileStatus: 'Location: TarkovStreets, Sid: server-raid-123'"));
  continuity.feed(log('GameSpawned:'));
  assert.equal(continuity.feed(log("TRACE-NetworkGameReconnect profileStatus: 'Sid: server-raid-123, Side: Savage'"))[0].raidRole, 'scav');
  const [end] = continuity.feed(log('GameEnded:'));
  assert.equal(end.type, 'profile-selected');
  assert.equal(endRaidPatch({ raidRole: 'scav' }, false, end.ts).raidRole, null);
});

test('街区 OCR 用整图匹配，Scav 专属出口占多数时优先用稳定出口计算 ETA', async () => {
  maps.load(path.join(__dirname, '../data/maps-dump.json'));
  const street = maps.getByKey('streets-of-tarkov');
  const text = ['01 通风井 已开放', '02 地下墓穴入口 已开放', '03 Klimov 大街 需要条件'];
  const lines = text.map((value, i) => {
    const y = 35 + i * 28;
    return { text: '撤离点' + value, confidence: .99, box: [[28,y],[310,y],[310,y+18],[28,y+18]] };
  });
  const entries = await recognizeRaidExtracts({ width: 400, height: 180, origin: { x: 0, y: 0 },
    extracts: street.extracts, faction: 'pmc', ocrBox: () => ({ lines }) });
  assert.equal(entries.length, 3);
  assert.equal(inferRaidRole(entries, street.extracts), 'scav');
  const stable = street.extracts.find(e => e.name === '通风管道');
  const condition = street.extracts.find(e => e.name.includes('Klimov 大街'));
  const state = { mapId: street.id, raidRole: 'scav', position: { x: stable.position.x + 4.5, z: stable.position.z },
    raidExtracts: { mapId: street.id, entries }, localRoute: { mapId: street.id, fixedExit: true, points: [condition.position] } };
  assert.equal(evacuationETA(state, street, 0), 1.5);
  assert.equal(inferRaidRole([entries[0], entries[2]], street.extracts), null);
  const examples = [
    ['customs', '通往军事基地的铁路', '通往储备站的铁路'], ['shoreline', 'Admin Basement', '行政楼地下室'],
    ['interchange', 'Emercom 检查点', 'UN 检查站'], ['reserve', '仓库密闭门', '库房密闭门'],
    ['woods', 'Scav Bunker', 'Scav地堡'], ['lighthouse', 'Industrial Zone Gates', '厂区大门'],
  ];
  for (const [key, alias, name] of examples) {
    const result = matchName(alias, nameIndex(maps.getByKey(key).extracts));
    assert.equal(result?.extract.name, name, key);
  }
});

test('Scav 跳过进图核对和本图要带，状态提示不触发 PMC 清单计算', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../renderer/map.js'), 'utf8');
  const functions = ['syncPreflight(s)', 'renderQuestCarry()'].map(name => {
    const at = source.indexOf('function ' + name);
    return source.slice(at, source.indexOf('\n}', at) + 2);
  });
  let closed = false;
  const elements = new Map();
  const $ = selector => {
    if (!elements.has(selector)) elements.set(selector, { open: true, close: () => { closed = true; } });
    return elements.get(selector);
  };
  const s = { preflight: { id: 1, until: Date.now() + 10000 } };
  const state = { raidRole: 'scav', cfg: {} };
  const context = vm.createContext({ $, state, s, quest: { ui: {} }, lastMainState: s, BIGMAP: false, closeCarryPopup() {} });
  vm.runInContext(functions.join('\n') + '\nsyncPreflight(s); renderQuestCarry();', context);
  assert.equal(closed, true);
  assert.equal($('#qcarry-body').textContent, '当前为 Scav 局');
});
