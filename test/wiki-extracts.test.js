'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { nameIndex, matchName } = require('../src/raid-extracts');
const { evacuationETA } = require('../src/raid-clock');
const { preferredExits, seasonExitHint, extractsForMode, raidExtractAllowed } = require('../renderer/common/extract-eligibility');
const maps = require('../src/maps-data');
maps.load(require.resolve('../data/maps-dump.json'));
const customs = maps.getByKey('customs');
const shore = maps.getByKey('shoreline');
const woods = maps.getByKey('woods');
const interchange = maps.getByKey('interchange');

test('列车到站和停靠时间分图核对，迷宫提示需要上交钥匙', () => {
  for (const [key, end, stop] of [['reserve', 10, 7], ['lighthouse', 15, 5]]) {
    const train = maps.getByKey(key).extracts.find(e => e.name === '装甲列车');
    assert.ok(train.condition.includes('剩余 20 至 ' + end + ' 分钟'));
    assert.ok(train.condition.includes('停靠 ' + stop + ' 分钟'));
    assert.ok(train.wikiDetails.description.includes('剩20到' + end + '分钟'));
    assert.ok(train.wikiDetails.description.includes('停留' + stop + '分钟'));
  }
  const exit = maps.getByKey('the-labyrinth').extracts.find(e => e.name === '阿里阿德涅之线');
  assert.equal(exit.conditionShort, '上交钥匙');
  assert.match(exit.condition, /上交「阿里阿德涅之线钥匙」/);
});

test('灯塔 UN 北部检查站保留原触发区、旧名和英文识别', () => {
  const map = maps.getByKey('lighthouse');
  const exit = map.extracts.find(e => e.name === 'UN 北部检查站');
  assert.equal(exit.wikiDetails.name, exit.name);
  assert.equal(exit.faction, 'pmc');
  const index = nameIndex(map.extracts, 'pmc');
  for (const name of ['北部检查站', 'UN 北部检查站', 'Northern Checkpoint', 'UN Northern Checkpoint']) {
    assert.equal(matchName(name, index)?.extract.id, exit.id);
  }
});

test('立交桥和海关的 UN 检查站共用各自的触发区，切换阵营也切换 Wiki 条目', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  for (const [map, alias] of [[customs, '十字路口'], [interchange, 'Emercom 检查点']]) {
    const exits = role => mergeExtractFactions(map.extracts, { mode: 'pve', raidRole: role });
    const pmc = exits('pmc').find(e => e.name === 'UN 检查站');
    const scav = exits('scav').find(e => e.name === alias);
    assert.equal(pmc.id, scav.id);
    assert.notEqual(pmc.wikiDetails.wikiZh, scav.wikiDetails.wikiZh);
    for (const e of [pmc, scav]) {
      assert.ok(e.wikiDetails.wikiZh.endsWith('marker=' + e.wikiDetails.id));
      assert.equal(e.name, e.wikiDetails.name);
    }
  }
  const seasonal = role => {
    const ctx = { mode: 'pvps', raidRole: role };
    return mergeExtractFactions(interchange.extracts, ctx).filter(e => raidExtractAllowed(e, ctx));
  };
  const tunnel = seasonal('scav').find(e => e.name === '走私者隧道');
  assert.equal(tunnel.available, false);
  assert.equal(tunnel.conditionShort, '暂不可用');
  assert.ok(!seasonal('pmc').some(e => e.name === tunnel.name));
  for (const [name, rule] of [['路边管道', /单人.*背包/], ['铁路出口', /力量7级/], ['铁路撤离点', /15分钟/]]) {
    assert.match(seasonal('pmc').find(e => e.name === name)?.seasonRule, rule);
  }
});

test('海关十字路口与海岸线 UN 检查站分图识别，旧名和双阵营 ID 不变', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  const raw = require('../data/maps-dump.json').maps.find(m => m.detail.id === shore.id).detail;
  const cross = customs.extracts.find(e => e.name === 'UN 检查站');
  assert.equal(cross.faction, 'shared');
  assert.equal(cross.wikiDetails.name, cross.name);
  for (const alias of ['UN检查站', '十字路口', 'UN Checkpoint', 'Crossroads']) {
    assert.equal(matchName(alias, nameIndex(customs.extracts))?.extract.id, cross.id);
  }
  for (const mode of ['regular', 'pve', 'pvps']) {
    for (const raidRole of ['pmc','scav']) {
      const rows = mergeExtractFactions(customs.extracts, { mode, raidRole }).filter(e => e.id === cross.id);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].name, raidRole === 'pmc' ? 'UN 检查站' : '十字路口');
    }
  }
  assert.ok(!shore.extracts.some(e => e.name === '通往海关的路'));
  const images = new Set();
  for (const role of ['pmc', 'scav']) {
    const old = raw.extracts.find(e => e.name === '通往海关的路' && e.faction === role);
    const index = nameIndex(shore.extracts, role);
    for (const label of ['UN 检查站', 'UN检查站', 'UN Checkpoint', '通往海关的路', '海关之路']) {
      const e = matchName(label, index)?.extract;
      assert.equal(e?.id, old.id, label);
      assert.deepEqual(e.position, old.position);
    }
    const merged = mergeExtractFactions(shore.extracts, { raidRole: role }).filter(e => e.name === 'UN 检查站');
    assert.equal(merged.length, 1);
    const guide = merged[0].wikiDetails;
    assert.equal(guide.faction, role);
    assert.equal(guide.name, merged[0].name);
    images.add(guide.images[0]);
  }
  assert.equal(images.size, 2);
});

test('赛季限制分阵营，路线和撤离预警都不把限时或需装备的出口当成稳定点', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  for (const [map, name, rule] of [
    [customs, 'ZB-1011', /15分钟/], [customs, '通往储备站的铁路', /单人.*10分钟/],
    [customs, '拖车停车场', /GPS/], [shore, '隧道', /智力7级/], [shore, '铁路桥', /单人.*10分钟/],
    [woods, '郊区', /GPS/], [woods, 'UN 北部路障', /背包/], [woods, 'RUAF大门', /单人.*10分钟/],
  ]) {
    const byRole = (mode, raidRole) => mergeExtractFactions(map.extracts, { mode, raidRole }).find(e => e.name === name);
    const e = byRole('pvps', 'pmc');
    assert.match(e.conditionShort, rule, name);
    assert.match(seasonExitHint(map, 'pvps', e.name, e.seasonRule), rule);
    assert.deepEqual(preferredExits([{ ...e, status: 'available' }]), []);
    for (const mode of ['pve', 'regular']) assert.equal(byRole(mode, 'pmc').seasonRule, undefined);
    if (e.faction === 'shared') {
      assert.equal(byRole('pvps', 'scav').seasonRule, undefined);
      assert.match(byRole('pvps').seasonRule, /^PMC /);
    }
  }
  const e = customs.extracts.find(e => e.name === '拖车停车场');
  const state = { position: e.position, mapId: customs.id, gameMode: 'pvps',
    raidExtracts: { mapId: customs.id, entries: [{ id: e.id, status: 'available' }] } };
  assert.equal(evacuationETA({ ...state, raidRole: 'pmc' }, customs, 0), Infinity);
  assert.ok(Number.isFinite(evacuationETA({ ...state, raidRole: 'scav' }, customs, 0)));
});

test('赛季载具显示 Wiki 欧元数额，切回常规模式仍保留卢布说明', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  for (const [map, fee] of [[customs, '150欧元'], [shore, '200欧元'], [woods, '150欧元'],
    [interchange, '150欧元'], [maps.getByKey('streets-of-tarkov'), '200欧元']]) {
    const car = mode => mergeExtractFactions(map.extracts, { mode, raidRole: 'pmc' }).find(e => e.name.includes('载具'));
    const season = car('pvps');
    assert.match(season.name, /^UN /);
    assert.match(season.wikiDetails.wikiZh, /\?mode=season&marker=/);
    assert.equal(season.conditionShort, fee);
    assert.ok(seasonExitHint(map, 'pvps', season.name, season.seasonRule).includes(fee));
    assert.doesNotMatch([season.condition, season.wikiDetails.description].join(''), /卢布/);
    assert.match(car('regular').condition, /卢布/);
  }
});

test('赛季专属出口保留校准坐标，常规点仅在相应阵营关闭，切回后恢复', async () => {
  const { mergeExtractFactions } = await import('../renderer/common/extract-merge.js');
  const available = (map, name, raidRole, mode) => mergeExtractFactions(map.extracts, { mode, raidRole })
    .find(e => e.name === name && raidExtractAllowed(e, { mode, raidRole, showPveCoopExtracts: true }));
  const shoal = available(woods, '村庄浅滩', 'pmc', 'pvps');
  assert.match(shoal.seasonRule, /耐力7级/);
  assert.deepEqual(shoal.position, shoal.wikiDetails.position);
  assert.ok(!available(woods, '村庄浅滩', 'scav', 'pvps'));
  for (const mode of ['regular', 'pve']) {
    assert.ok(!available(woods, '村庄浅滩', 'pmc', mode));
    assert.ok(!matchName('村庄浅滩', nameIndex(extractsForMode(woods.extracts, mode))));
  }
  for (const [map, name] of [[customs, '老加油站'], [customs, '走私者的船'], [shore, '山边地堡'], [woods, '前往塔科夫的铁路桥']]) {
    assert.ok(!available(map, name, 'pmc', 'pvps'), name);
    assert.equal(available(map, name, 'scav', 'pvps').faction, 'scav');
    assert.equal(available(map, name, 'pmc', 'regular').faction, 'shared');
  }
  assert.ok(!available(woods, 'ZB-014', 'pmc', 'pvps'));
  assert.ok(available(woods, 'ZB-014', 'pmc', 'regular'));
});
