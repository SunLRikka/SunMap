'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = async () => import('../renderer/common/story-quests.js');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const data = name => JSON.parse(read('data/' + name + '.json'));

test('先装配分支再校准，原路线和每个变体的首个位置及所有刷新点一致', async () => {
  const { prepareStorylines } = await load();
  const fixes = data('story-point-fixes');
  const { storylines } = prepareStorylines(data('storylines'), data('storylines-branches'), fixes);
  const visited = new Set();
  for (const sl of storylines) {
    for (const route of [sl, ...(sl.variants || [])]) {
      for (const s of route.steps) {
        if (s.map) assert.deepEqual(s.map, s.maps[0]);
        for (const p of s.maps) {
          const expected = fixes[s.objId][p.markerId];
          assert.ok(Number.isFinite(p.worldX) && Number.isFinite(p.worldZ) && p.wikiFloorLayer);
          assert.equal(p.worldX, expected.worldX);
          assert.equal(p.worldZ, expected.worldZ);
          assert.equal(p.wikiFloorLayer, expected.wikiFloorLayer);
          visited.add(s.objId + ':' + p.markerId);
        }
      }
    }
  }
  assert.equal(visited.size, 126);
  const fallen = storylines.find(sl => sl.name === '陨落星辰');
  assert.equal(fallen.variants.length, 3);
  for (const { steps } of fallen.variants) {
    const marker = steps.find(s => s.title === '从飞机上回收飞行记录仪').map;
    assert.deepEqual([marker.worldX, marker.worldZ], [-253.746, -31.764]);
  }
});

test('当前未做的对话、抉择和异图前置不被筛掉，搜索后续步骤也不会提前跟踪', async () => {
  const { storyQuestRows, currentStoryStages, storyCarryForMap } = await load();
  const sl = data('storylines').storylines.find(sl => sl.name === '陨落星辰');
  const steps = [{ kind: 'choice', title: '选择路线' }, ...sl.steps.slice(5, 8)];
  const woods = steps[2].map.mapId;
  const shore = steps[3].map.mapId;
  let pos = 0;
  const done = (_, step) => steps.indexOf(step) < pos;
  const active = () => currentStoryStages([sl], () => steps, done);
  const rows = (ui = {}, map = woods) => storyQuestRows([sl], () => steps, done, ui, map, false);
  for (; pos < 2; pos++) {
    assert.equal(rows().length, 0);
    assert.equal(rows({ mapOnly: false, locationOnly: false })[0].step, steps[pos]);
    assert.equal(active()[0].step, steps[pos]);
    assert.equal(rows({ query: '回收飞行记录仪' })[0].current, false);
  }
  assert.equal(rows()[0].current, true);
  assert.equal(rows({ checkedOnly: true })[0].step, steps[2]);
  assert.equal(rows({}, shore).length, 0);
  assert.deepEqual(storyCarryForMap(active(), woods), []);
  assert.deepEqual(storyCarryForMap(active(), shore), []);
  pos++;
  assert.deepEqual(storyCarryForMap(active(), woods), []);
  const [stage] = storyCarryForMap(active(), shore);
  assert.equal(stage.items[0].name, '坠毁飞机的飞行记录仪');
  assert.equal(stage.items[0].count, 1);
  assert.ok(stage.id.startsWith('story:' + sl.id));
  pos++;
  assert.deepEqual(active(), []);
});

test('只有地图归属的阶段可以切图，不能通过本图有地点筛选', async () => {
  const { storyQuestRows } = await load();
  const { stageMaps } = await import('../renderer/common/story-stage-maps.js');
  const sl = data('storylines').storylines.find(sl => sl.name === '塔科夫之旅');
  const step = sl.steps.find(s => stageMaps(s).some(p => p.mapOnly));
  const { mapId } = stageMaps(step).find(p => p.mapOnly);
  const rows = ui => storyQuestRows([sl], () => [step], () => false, ui, mapId, false);
  assert.equal(rows({ locationOnly: false }).length, 1);
  assert.deepEqual(rows({ locationOnly: false, checkedOnly: true }), []);
  assert.deepEqual(rows({ locationOnly: true }), []);
  for (const field of ['squadOnly', 'peerCheckedOnly', 'trader', 'inactiveOnly']) {
    assert.deepEqual(rows({ locationOnly: false, [field]: true }), []);
  }
});

test('本图剧情装备只并入自己的清单。同组钥匙去重，物品按来源相加，进度集合不变', async () => {
  const { memberCarryForMap } = await import('../renderer/common/phase6-map-ui.js');
  const task = { id: 'normal', name: '商人任务', objectives: [
    { id: 'obj', type: 'useItem', item: 'marker', count: 2, maps: ['m'], requiredKeys: [['a','b']] },
  ] };
  const localGear = [{ id: 'story:line:stage', name: '剧情', keys: [{ ids: ['b','a'], names: ['B','A'] }],
    items: [{ id: 'marker', name: '标记器', count: 1 }, { id: 'storyItem', name: '剧情专用品', count: 1 }] }];
  const checked = new Set([task.id]);
  const opts = { itemName: id => id, includeObjectives: true };
  const result = memberCarryForMap([task], 'm', [
    { id: 'self', options: { checked, localGear } }, { id: 'peer:1', options: { checked } },
  ], opts);
  assert.equal(result.keys.length, 1);
  assert.deepEqual(result.keys[0].taskIds, ['normal','story:line:stage']);
  const [mine, peer] = result.members.map(m => m.bring);
  assert.deepEqual(mine.items.map(i => i.count), [3, 1]);
  assert.deepEqual(mine.items[0].objectiveIds, ['obj']);
  assert.equal(mine.items[0].taskCounts.get('story:line:stage'), 1);
  assert.equal(mine.items[1].name, '剧情专用品');
  assert.deepEqual(peer.items.map(i => i.count), [2]);
  assert.deepEqual([...checked], ['normal']);
});

test('相同入场凭证只带一份，房间只能收到普通任务需要的数量', async () => {
  const { storyCarryLimit } = await load();
  const { mapBringList } = await import('../renderer/common/quest-filter.js');
  const localGear = ['a','b'].map(name => ({ name, id: 'story:' + name, keys: [],
    items: [{ id: 'pass', name: '白卡', count: 1, uniqueUse: true }, { id: 'kit', name: '工具组', count: 1 }] }));
  const { items } = mapBringList([{ id: 'normal', name: '任务', objectives: [
    { type: 'useItem', item: 'kit', count: 3, maps: ['m'] },
  ] }], 'm', { itemName: id => id, localGear });
  assert.deepEqual(items.map(i => i.count), [5, 1]);
  assert.deepEqual(items.map(storyCarryLimit), [3, 0]);
  assert.deepEqual(items[1].tasks,['a','b']);
  assert.equal(storyCarryLimit({ taskIds: ['story:a'] }), 0);
  assert.equal(storyCarryLimit({ taskIds: ['story:a','normal'] }), 1);
  assert.equal(storyCarryLimit({ taskIds: ['normal'] }), Infinity);
});

test('本局跳过按路线阶段生效，切换步骤后不影响后续', async () => {
  const { storyQuestRows, storyStageId } = await load();
  const sl = data('storylines').storylines.find(sl => sl.name === '陨落星辰');
  const steps = sl.steps.slice(6, 8);
  const skipped = new Set([storyStageId(sl, steps[0])]);
  const rows = (inactiveOnly, done = false) => storyQuestRows([sl], () => steps, (_, s) => done && s === steps[0],
    { mapOnly: false, inactiveOnly }, null, false, null, skipped);
  assert.equal(rows(false).length, 0);
  assert.ok(rows(true)[0].skipped);
  assert.equal(rows(false, true)[0].step, steps[1]);
});

test('剧情跟踪是独立、默认关闭的实时设置，个人清单和进图核对使用同一函数', async () => {
  const { LIVE_FIELDS } = await import('../renderer/common/settings-live.js');
  const field = LIVE_FIELDS.find(f => f.path === 'trackStoryQuests');
  assert.equal(field.kind, 'bool');
  assert.ok(read('renderer/map.html').includes('id="' + field.sel.slice(1) + '"'));
  assert.match(read('main.js'), /trackStoryQuests: false/);
  const js = read('renderer/map.js');
  assert.match(js, /storyCarryForMap\(trackedStoryStages\(\), request.mapId\)/);
  assert.match(js, /self.options.localGear = storyCarryForMap\(stages, mapId\)/);
});
