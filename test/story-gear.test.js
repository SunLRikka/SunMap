'use strict';

const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { storylines } = require('../data/storylines.json');
const { variants } = require('../data/storylines-branches.json');
const pages = storylines.flatMap(line => [line, ...(variants[line.id] || [])]);
const steps = pages.flatMap(p => p.steps);
const mapIds = new Map(steps.flatMap(s => s.maps.map(m => [m.mapName, m.mapId])));
const routePages = variants[storylines.find(line => line.name === '门票').id];
let storyGearForStep, storyGearMapIds;
before(async () => {
  ({ storyGearForStep, storyGearMapIds } = await import('../renderer/common/story-gear.js'));
});

function gear(title, map, page = steps) {
  const step = page.find(s => s.title.includes(title));
  assert.ok(step, title);
  if (map) assert.ok(mapIds.has(map), map);
  return storyGearForStep(step, mapIds.get(map), page);
}

test('全主线和分支只引用真实物品和地图，重排、改名和清空攻略不会改变携带规则', () => {
  const known = new Map(steps.flatMap(s => s.items.map(i => [i.id, i.name])));
  for (const item of require('../data/economy-dump.json').items) {
    if (!known.has(item.id)) known.set(item.id, item.name);
  }
  const maps = new Set(mapIds.values());
  const covered = new Set();
  for (const page of pages) {
    for (const step of page.steps) {
      const ids = storyGearMapIds(step);
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(storyGearForStep(step, null, page.steps).empty, !ids.length);
      assert.ok(storyGearForStep(step, 'unknown', page.steps).empty);
      for (const id of ids) {
        assert.ok(maps.has(id), step.title);
        const result = storyGearForStep(step, id, page.steps);
        assert.deepEqual(result, storyGearForStep({ objId: step.objId }, id, page.steps));
        assert.ok(!result.empty, step.title);
        covered.add(page);
        for (const group of result.keys) {
          assert.ok(group.ids.length);
          assert.deepEqual(group.names, group.ids.map(key => known.get(key)));
        }
        for (const item of result.items) {
          assert.equal(known.get(item.id), item.name);
          assert.ok(Number.isSafeInteger(item.count) && item.count > 0);
          assert.equal(item.count, item.total);
        }
      }
    }
  }
  assert.equal(covered.size, pages.length);
  assert.ok(storyGearForStep({ objId: 'unknown', items: steps.flatMap(s => s.items) }).empty);
});

test('搜集、制作、普通交货和局内取钥匙不计入随身物品', () => {
  for (const title of ['从飞机上回收飞行记录仪', '工具 2 个', '修复 Arshavin 的钥匙卡',
    '获取观察室钥匙', '进入破冰船的轮机舱', '解冻舰桥顶部', '把 AMG-10 液压油交给',
    '使用实验型信号干扰器以解锁箱子', '将实体比特币交给', '将 TerraGroup 重大证据交给',
    '找到钥匙卡以开启检修通道', '设法恢复泵站的供电']) assert.ok(gear(title).empty, title);
  assert.deepEqual(gear('将飞行记录仪留在', '海岸线').items.map(i => i.name), ['坠毁飞机的飞行记录仪']);
  assert.ok(gear('将飞行记录仪留在', '森林').empty);
  const master = gear('获得实验室高级权限主卡', '实验室');
  assert.deepEqual(master.keys.map(g => g.names), [['实验室钥匙卡·黑']]);
  assert.deepEqual(master.items.map(i => i.name), ['TerraGroup实验室访问钥匙卡']);
});

test('多图任选地点和多把备选钥匙不混为全部携带', () => {
  assert.equal(gear('找到并获取设备的碎片', '塔科夫街区').keys[0].ids.length, 2);
  assert.equal(gear('四处留下奇特符号', '储备站').keys[0].ids.length, 3);
  assert.equal(gear('四处留下奇特符号', '海关').keys[0].ids.length, 1);
  assert.ok(gear('四处留下奇特符号', '森林').empty);
  assert.equal(gear('收集更多有关“世界之眼”').keys.length, 1);
  assert.equal(gear('收集更多有关“世界之眼”').keys[0].ids.length, 5);
  assert.match(gear('寻找 #1156 项目的线索', '中心区').keys[0].names[0], /科学家办公室/);
  assert.ok(gear('寻找 #1156 项目的线索', '灯塔').empty);
  assert.ok(!gear('获得 #1156 项目的蓝图', '塔科夫街区').keys.length);
  assert.equal(gear('寻找 #1156 项目的线索', '实验室').keys.length, 0);
  assert.equal(gear('寻找 #1156 项目的线索', '实验室').items.length, 1);
  assert.deepEqual(gear('进入设施', '海岸线').keys.map(g => g.names), [['Knossos LLC 设施钥匙']]);
  assert.deepEqual(gear('进入设施').items.map(i => i.name), ['Labrys 访问钥匙卡']);
  assert.ok(!gear('断开站点与外部代理', '立交桥').items.length);
});

test('个人入场卡不能用队友的钥匙替代，同次入场、上岛或安放只计一次', () => {
  for (const line of storylines.filter(l => ['神秘蓝焰', 'Boreas'].includes(l.name))) {
    const install = gear('将黑客入侵装置安放', '实验室', line.steps);
    assert.deepEqual(install.keys, []);
    assert.deepEqual(install.items.map(i => i.name), ['TerraGroup实验室访问钥匙卡', '本地网络黑客入侵装置']);
    assert.ok(install.items.every(i => i.uniqueUse === true && i.count === 1));
  }
  for (const stage of ['把 Bogatyr 小队的物品', '将六个护身符藏匿']) {
    const island = gear(stage, '灯塔');
    assert.deepEqual(island.items.filter(i => i.uniqueUse).map(i => i.name), ['Digital secure DSP无线电收发器']);
  }
  assert.ok(!gear('修复 Sordi 通讯塔', '海岸线').items[0].uniqueUse);
});

test('灯塔岛和 BTR 的战局内交货按真实数量，通用类别不虚构唯一物品', () => {
  assert.equal(gear('把 Bogatyr 小队的物品', '灯塔').items.length, 6);
  assert.ok(gear('将 Moreman 的狗牌', '灯塔').items.some(i => i.name === 'Moreman 的狗牌'));
  assert.equal(gear('上交 7.62x54R', '森林').items[0].count, 200);
  assert.equal(gear('上交呼吸面罩', '塔科夫街区').items[0].count, 5);
  const plates = gear('防弹插板上交给', '灯塔');
  assert.ok(!plates.empty && !plates.items.length);
  assert.match(plates.notes.join(), /Kirasa-N.*×2/);
  assert.match(gear('将PMC狗牌交给', '灯塔').notes.join(), /狗牌 ×100/);
  const stash = gear('将六个护身符藏匿', '灯塔');
  assert.equal(stash.keys.length, 1);
  assert.equal(new Set(stash.items.filter(i => i.name.includes('护身符')).map(i => i.id)).size, 6);
});

test('Boreas 三次乘船分开备料，首趟无需 SZ-1，后续两次要带，撤离条件单列', () => {
  const trips = steps.filter(s => s.title.includes('登上走私者的气垫船'));
  const gearList = trips.map(s => storyGearForStep(s, mapIds.get('海岸线')));
  assert.deepEqual(gearList.map(g => g.items.some(i => i.name.includes('SZ-1'))), [false, true, true]);
  assert.ok(gearList.every(g => g.notes.some(n => /绿色.*2,500/.test(n))));
});

test('门票共享刷卡目标随当前路线匹配实物，不把局内可捡的工具或其他结局物品算作必带', () => {
  const tickets = new Set();
  for (const { steps: route } of routePages) {
    const goal = route.find(s => s.title.includes('入库通道'));
    const checks = route.filter(s => s.title.includes('将钥匙卡插入'));
    const last = storyGearForStep(checks.at(-1), mapIds.get('海岸线'), route);
    if (!goal) {
      assert.equal(last.keys.length + last.items.length, 0);
      continue;
    }
    const first = storyGearForStep(checks[0], mapIds.get('海岸线'), route);
    const active = route.some(s => s.title.includes('使用 RFID 钥匙卡加密装置激活'));
    assert.deepEqual(first.keys, []);
    assert.deepEqual(last.keys, []);
    assert.equal(first.items[0].name, active ? '已激活的克鲁格洛夫钥匙卡' : '克鲁格洛夫的钥匙卡');
    const expected = goal.items.filter(i => i.name !== '一套工具').map(i => i.id);
    tickets.add(expected[0]);
    assert.deepEqual(last.items.map(i => i.id), expected);
    assert.match(last.notes.join(), /建议.*工具.*拾取/);
  }
  assert.equal(tickets.size, 4);
});
