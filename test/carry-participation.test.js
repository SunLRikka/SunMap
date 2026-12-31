const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const src = require('node:fs').readFileSync(require.resolve('../renderer/map.js'), 'utf8');
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));

function element() {
  return { dataset: {}, childNodes: [], classList: { toggle() {} }, setAttribute() {}, addEventListener() {},
    append(...nodes) { this.childNodes.push(...nodes); }, prepend(...nodes) { this.childNodes.unshift(...nodes); } };
}

test('意外证人 110 钥匙和剧情行共用参与状态，左勾只接取，完成按钮才推进剧情', async () => {
  const stories = await import('../renderer/common/story-quests.js');
  const { setParticipation } = await import('../renderer/common/quest-filter.js');
  const { storyCascadeTargets } = await import('../renderer/common/story-progress.js');
  const { stageMaps } = await import('../renderer/common/story-stage-maps.js');
  const sl = require('../data/storylines.json').storylines.find(s => s.name === '意外证人');
  const first = sl.steps[0], step = sl.steps[1], map = stageMaps(step)[0].mapId;
  const key = (s, o) => s.id + ':' + o.objId;
  const story = { data: { storylines: [sl] } };
  const list = { querySelector: () => null, prepend(group) { this.row = group.childNodes.at(-1); } };
  const ctx = { ...stories, story, setParticipation, storyCascadeTargets, storyKey: key,
    state: { questEpoch: 1, cfg: { trackStoryQuests: true, story: { checked: [key(sl, first)] } } },
    currentMapId: () => map, normMode: m => m, storyVisibleSteps: s => s.steps,
    storyStepDone: (s, o) => story.checked.has(key(s, o)), storiesExpanded: true,
    quest: { dump: {}, ui: { query: '', checkedOnly: false, locationOnly: false } },
    $: sel => sel === '#quest-list' ? list : {}, escapeHtml: s => s, questItemLink: (_, name) => name, storyBringHtml: () => '', storyJumps: () => '',
    wireStoryActions() {}, refreshStoryTracking() {}, saveStoryCfg: async () => {},
    document: { createElement() {
      const children = {};
      return { ...element(), querySelector(sel) { return children[sel] ||= element(); } };
    } } };
  vm.runInNewContext(cut('const STORY_MODES =', 'function refreshStoryProgressView(') +
    cut('function serializeStoryByMode(', 'function buildStoryIndex(') +
    cut('function storyRaid()', 'function syncStoryPins(') + cut('function setStoryStep(', 'function storyBringHtml(') +
    cut('function storyObjectives(', 'function showStoryQuestCard(') +
    cut('function renderStoryQuests(', 'function storyProgress(') +
    cut('function carryParticipation(', 'function personalCarryNote('), ctx);
  const row = (inactiveOnly = false) => {
    ctx.quest.ui.inactiveOnly = inactiveOnly;
    list.row = null;
    ctx.renderStoryQuests();
    return list.row;
  };
  const actions = (inactive = false) => row(inactive)?.querySelector('.story-actions').childNodes;
  const gear = () => stories.storyCarryForMap(ctx.trackedStoryStages(), map);
  ctx.applyStoryProgress('pve');
  const [source] = gear();
  assert.match(source.keys[0].names[0], /110/);
  const accept = row().querySelector('.story-accept');
  accept.checked = false;
  accept.onchange();
  assert.equal(gear().length, 0);
  assert.deepEqual([...story.checked], [key(sl, first)]);
  ctx.quest.ui.checkedOnly = true;
  assert.equal(row(), null);
  ctx.quest.ui.checkedOnly = false;
  const reaccept = row().querySelector('.story-accept');
  reaccept.checked = true;
  reaccept.onchange();
  assert.equal(gear()[0].id, source.id);
  const change = () => ctx.carryParticipation({}, source.id, map);
  change()('skip');
  assert.equal(gear().length, 0);
  assert.equal(actions(true)[1].textContent, '恢复本局');
  actions(true)[1].onclick();
  assert.equal(gear().length, 1);
  change()('pause');
  const saved = ctx.serializeStoryByMode(story.byMode);
  assert.deepEqual([...saved.pve.paused], [source.id]);
  assert.equal(saved.regular.paused, undefined);
  ctx.state.questEpoch++;
  story.byMode = ctx.loadStoryByMode({ byMode: saved }, 'pve');
  ctx.applyStoryProgress('pve');
  assert.equal(gear().length, 0);
  assert.equal(actions(true)[1].textContent, '恢复参与');
  actions(true)[1].onclick();
  const [include, pause] = actions();
  const [complete] = list.row.querySelector('.quest-row-actions').childNodes;
  assert.ok(include.childNodes[0].checked);
  assert.equal(pause.textContent, '暂停多局');
  assert.deepEqual([...story.checked], [key(sl, first)]);
  complete.onclick();
  assert.ok(story.checked.has(key(sl, step)));
  assert.notEqual(gear()[0]?.id, source.id);
});

test('共享钥匙按本人来源控制，只操作同图对应目标，队友来源和过期卡片不写入', async t => {
  const { memberCarryForMap } = await import('../renderer/common/phase6-map-ui.js');
  const { carryTile } = await import('../renderer/common/carry-grid.js');
  const tasks = ['a', 'b', 'mate'].map(id => ({ id, name: id, objectives: ['here', 'there'].map(map =>
    ({ id: id + map, maps: [map], requiredKeys: [['key']] })) }));
  const checked = new Set(['a', 'b']);
  const bring = memberCarryForMap(tasks, 'here', [
    { id: 'mate', options: { checked: new Set(['mate']) } }, { id: 'self', options: { checked } },
  ], { itemName: id => id, includeObjectives: true });
  const data = { ...bring.keys[0], taskObjectives: bring.members[1].bring.keys[0].taskObjectives, required: 1 };
  const calls = [], nodes = [];
  const ctx = { state: { questEpoch: 1 }, currentMapId: () => 'here', questSuppressedObjectives: () => new Set(),
    quest: { checked, tasksById: new Map(tasks.map(task => [task.id, task])) },
    changeParticipation: (task, ids, include, pause) => calls.push([task.id, ...ids, include, pause]) };
  vm.runInNewContext(cut('function carryParticipation(', 'function personalCarryNote('), ctx);
  global.document = { createElement() { const node = element(); nodes.push(node); return node; } };
  t.after(() => { delete global.document; });
  carryTile(element(), data, { hint() {}, taskName: id => id, participation: id => ctx.carryParticipation(data, id, 'here') });
  const [mate, a, b] = nodes.filter(n => n.className === 'carry-source');
  assert.equal(mate.childNodes.length, 1);
  assert.deepEqual(a.childNodes.map(n => n.textContent), ['a', '本局不参与', '暂停多局']);
  a.childNodes[1].onclick();
  b.childNodes[2].onclick();
  ctx.state.questEpoch++;
  a.childNodes[2].onclick();
  assert.deepEqual(calls, [['a', 'ahere', false, false], ['b', 'bhere', false, true]]);
});
