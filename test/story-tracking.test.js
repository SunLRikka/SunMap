'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const load = async () => import('../renderer/common/story-quests.js');
const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
const data = name => JSON.parse(read('data/' + name + '.json'));

test('实验室三目标同组，先查办公室不替玩家完成机房和排水，定位与进度分别保留', async () => {
  const {storyParallelGroup,storyCascadeTargets} = await import('../renderer/common/story-progress.js');
  const {currentStoryStages,storyQuestRows} = await load();
  const sl = data('storylines').storylines.find(s=>s.name==='塔科夫之旅');
  const steps = sl.steps;
  const office = steps.findIndex(s=>s.title.includes('管理层的办公室'));
  const group = storyParallelGroup(steps,office);
  assert.deepEqual(group.indices.map(i=>steps[i].title),['在实验室内找到通过排水系统的撤离路线','搜查实验室机房','搜查实验室管理层的办公室']);
  const done = new Set([...storyCascadeTargets(steps,office,true),office].map(i=>steps[i]));
  const args=[[sl],()=>steps,(_,s)=>done.has(s)];
  assert.deepEqual(currentStoryStages(...args).map(r=>r.index),group.indices.slice(0,2));
  const rows=storyQuestRows(...args,{mapOnly:false,locationOnly:false},null,false);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].parallel,group);
  assert.deepEqual(storyCascadeTargets(steps,group.indices[0],false),[]);
  assert.equal(storyParallelGroup(steps.slice(0,office),office-1),null);
});

test('全章和分支按稳定目标分组，模式互斥、等待及选择不参与同组级联', async () => {
  const {storyParallelGroup,storyCascadeTargets,storyStepsForMode} = await import('../renderer/common/story-progress.js');
  const variants=data('storylines-branches').variants;
  const titles = new Set();
  for(const sl of data('storylines').storylines) for(const route of [sl,...variants[sl.id]||[]]) {
    for(const mode of ['regular','pvps','pve']) {
      const steps=storyStepsForMode(route.steps,mode);
      for (const [index,step] of steps.entries()) {
        const group=storyParallelGroup(steps,index);
        if(!group) continue;
        titles.add(group.title);
        assert.notEqual(step.kind,'choice');
        assert.doesNotMatch(step.title,/^等待/);
        for(const on of [false,true]) {
          const changed=storyCascadeTargets(steps,index,on);
          assert.ok(!changed.some(i=>group.indices.includes(i)),group.title);
        }
      }
      if(route.steps.some(s=>s.title.includes('友谊之桥'))) {
        const goals=steps.filter(s=>s.title.includes('在不击杀Scav'));
        assert.equal(goals.length,2);
        assert.ok(goals.every(s=>s.title.includes(mode==='pve'?'消灭':'撤离')));
      }
    }
  }
  assert.equal(titles.size,21);
});

test('陨落星辰三种材料同属一行，按任意顺序上交均只跟踪剩余目标', async () => {
  const { storyQuestRows, currentStoryStages } = await load();
  const sl = data('storylines').storylines.find(s => s.name === '陨落星辰');
  const steps = sl.steps;
  const targets = steps.slice(9, 12);
  for (let mask = 0; mask < 8; mask++) {
    const checked = new Set([...steps.slice(0, 9), ...targets.filter((_, i) => mask & (1 << i))]);
    const args = [[sl], () => steps, (_, s) => checked.has(s)];
    const current = currentStoryStages(...args).map(row => row.step);
    const pending = targets.filter(s => !checked.has(s));
    assert.deepEqual(current, pending.length ? pending : [steps[12]]);
    const rows = storyQuestRows(...args, { mapOnly:false, locationOnly:false }, null, false);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].step, current[0]);
    for (const target of targets) {
      const [row] = storyQuestRows(...args, {query:target.items[0].name}, null, true);
      assert.equal(row.current, !checked.has(target));
    }
  }
});

test('通讯基站先找再修，沿用标定点与现场图，保持自己的物品、编号、进度和分支', async () => {
  const { prepareStorylines } = await load();
  const { stageMaps } = await import('../renderer/common/story-stage-maps.js');
  const sl = data('storylines').storylines.find(s => s.name === 'Boreas');
  const find = sl.steps.find(s => s.title === '在森林找到通讯基站下的设备');
  const repair = sl.steps.find(s => s.title === '在森林修复通讯基站下的设备');
  const before = structuredClone(find);
  const setup = () => prepareStorylines({storylines:[sl]}, null, data('story-point-fixes'));
  setup();
  const [target] = stageMaps(find);
  assert.deepEqual(target, {...repair.map, reference:'定位'});
  assert.deepEqual(find.relatedImages, repair.images);
  assert.equal(find.relatedImages.length,2);
  const { relatedImages, relatedMaps, ...raw } = find;
  assert.deepEqual(raw,before);
  assert.ok(!find.items.length && repair.items.length);
  setup();
  assert.deepEqual(stageMaps(find),[target]);
  const own = {...repair.map,worldX:1, markerId:'local'};
  find.maps.push(own);
  assert.deepEqual(stageMaps(find),[own]);
  find.maps.length = 0;
  sl.steps = [find];
  setup();
  assert.ok(stageMaps(find)[0].mapOnly);
  assert.equal(find.relatedImages, undefined);
});

test('同地点入口与附近分别标注，随机候选不进入必走路线，跨图和交付步骤不继承', async () => {
  const { prepareStorylines } = await load();
  const { stageMaps } = await import('../renderer/common/story-stage-maps.js');
  const fixes = data('story-point-fixes');
  const {storylines} = prepareStorylines(data('storylines'),data('storylines-branches'),fixes);
  const ship = storylines.find(s => s.name === 'Boreas').steps;
  const [door] = stageMaps(ship[48]);
  assert.equal(door.reference,'入口');
  assert.equal(door.wikiFloorLayer, "Officers' Deck");
  for (const step of ship.slice(49,52)) {
    assert.deepEqual(stageMaps(step),[door]);
    assert.equal(step.relatedImages,undefined);
  }
  assert.equal(ship[47].relatedMaps,undefined);
  assert.deepEqual(stageMaps(ship[52]),[]);
  assert.deepEqual(ship[28].relatedImages,ship[29].images);
  assert.equal(stageMaps(ship[28])[0].wikiFloorLayer,'Gym/Canteen');
  const corpse = storylines.find(s=>s.name.includes('迷宫')).steps.find(t=>t.title==='调查科学家的尸体');
  assert.ok(stageMaps(corpse)[0].mapOnly);
  assert.equal(stageMaps(corpse,true).filter(p=>p.reference==='候选').length,6);
  for (const sl of storylines) for (const route of [sl,...sl.variants||[]]) for (const step of route.steps) {
    if (step.relatedMaps) {
      const ids = stageMaps({...step,relatedMaps:null}).map(m=>m.mapId);
      for (const p of step.relatedMaps) {
        assert.ok(ids.includes(p.mapId) && p.wikiFloorLayer && [p.worldX,p.worldZ].every(Number.isFinite),step.title);
      }
    }
    for (const image of step.relatedImages||[]) assert.ok(fs.existsSync('data/'+image),image);
  }
});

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
