const test = require('node:test');
const assert = require('node:assert/strict');
const { buildStoryItems, pendingStoryUses, loadStoryItems } = require('../renderer/common/story-items');
const { buildEconIndex } = require('../src/econ-index');
const { matchItems } = require('../src/item-match');
const data = require('../data/storylines.json');
const branches = require('../data/storylines-branches.json');
const items = buildStoryItems(data, branches);
const recorder = items.get('67bde22566ca1d79a202462f');

test('剧情物品覆盖各分支，已有价格和钥匙用途保留，专用道具可由 F3 全名和简称查到', () => {
  const ids = new Set(data.storylines.flatMap(sl => [sl, ...(branches.variants[sl.id] || [])])
    .flatMap(page => page.steps.flatMap(step => (step.items || []).map(item => item.id))).filter(Boolean));
  assert.deepEqual(new Set(items.keys()), ids);
  const dump = require('../data/economy-dump.json');
  const index = buildEconIndex(dump, items);
  for (const key of [recorder.name, recorder.short, recorder.nameEn]) {
    assert.equal(matchItems(index.byText, key).items[0].id, recorder.id);
  }
  assert.ok(index.byId.get(recorder.id).storyOnly);
  assert.equal(index.byId.get(recorder.id).p, undefined);
  const key = dump.keys.find(k => items.has(k.id));
  assert.ok(index.keyIds.has(key.id));
  assert.equal(index.byId.get(key.id).uses, key.uses);
  assert.ok(index.byId.get(key.id).storyUses.length);
  const priced = dump.items.find(it => items.has(it.id) && it.p);
  assert.equal(index.byId.get(priced.id).p, priced.p);
  assert.equal(index.byId.get(priced.id).storyOnly, undefined);
});

test('回收与交付分别提示，切换模式、完成或改变分支后不沿用旧需求', () => {
  const uses = pendingStoryUses(recorder, {}, 'pve');
  assert.deepEqual(uses.map(u => u.maps), [['森林'], ['海岸线']]);
  assert.deepEqual(uses.map(u => u.count), [1, 1]);
  const config = { byMode: { pve: { checked: [uses[0].key] } } };
  assert.deepEqual(pendingStoryUses(recorder, config, 'pve'), [uses[1]]);
  assert.deepEqual(pendingStoryUses(recorder, config, 'regular'), uses);
  config.byMode.pve.checked.push(uses[1].key);
  assert.deepEqual(pendingStoryUses(recorder, config, 'pve'), []);
  const branches = { storyUses: [[0],[1],[2]].map(pages => ({ pages, conditions: [{},{a:'x'},{a:'x',b:'y'}] })) };
  assert.deepEqual(pendingStoryUses(branches, { choices: { a:'x',b:'y' } }, 'regular'), [branches.storyUses[2]]);
});

test('缺分支仍可查看默认剧情，缺剧情时保留常规查价', async () => {
  const partial = await loadStoryItems(async name => { if (name === 'storylines.json') return data; throw Error('missing'); });
  assert.ok(partial.has(recorder.id));
  const empty = await loadStoryItems(async () => { throw Error('missing'); });
  assert.equal(empty.size, 0);
});

test('剧情列表遵循本图、历史状态、队友与搜索全部筛选，下一步取自所选分支', async () => {
  const { storyQuestRows } = await import('../renderer/common/story-quests.js');
  const sl = data.storylines.find(sl => sl.name === '陨落星辰');
  const steps = sl.steps.filter(s => s.items?.some(it => it.id === recorder.id));
  const rows = (ui, done=0, all=false) => storyQuestRows([sl], () => steps, (_,s)=>steps.indexOf(s)<done,
    { query:'', ...ui }, steps[0].maps[0].mapId, all);
  assert.equal(rows({})[0].step, steps[0]);
  assert.equal(rows({},1).length, 0);
  assert.equal(rows({mapOnly:false},1)[0].step,steps[1]);
  assert.equal(rows({peerCheckedOnly:true}).length, 0);
  assert.equal(rows({inactiveOnly:true}).length, 0);
  assert.equal(rows({showDone:true},1).length, 0);
  assert.equal(rows({showDone:true},2)[0].done, 2);
  assert.equal(rows({query:'海岸线 飞行记录仪'},0,true)[0].step,steps[1]);
  assert.equal(rows({query:'无关任务'},0,true).length, 0);
});

test('无名者的物品用途和任务标题都能直达具体步骤，其他分支不改进度', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const library = fs.readFileSync(require.resolve('../renderer/library.js'),'utf8');
  const map = fs.readFileSync(require.resolve('../renderer/map.js'),'utf8');
  const main = fs.readFileSync(require.resolve('../main.js'),'utf8');
  const cut = (src,a,b) => src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
  const sl = data.storylines.find(s=>s.name==='无名者');
  const step = sl.steps[0];
  const key = sl.id+':'+step.objId;
  const context = {storyItems:items,escapeHtml:String,storyBringHtml:()=>'',storyJumps:()=>'',questItemLink:(_,n)=>n};
  vm.runInNewContext(cut(library,'function storyDetails(','function itemNameHtml(') +
    cut(map,'function storyObjectives(','function showStoryQuestCard('),context);
  const html = context.storyObjectives(sl,step,sl.steps,0);
  assert.ok(html.includes('data-story-stage="'+sl.id+'" data-story-obj="'+step.objId+'"'));
  for (const item of step.items) assert.ok(context.storyDetails(item.id).includes('data-kind="story" data-id="'+key+'"'));
  for (const entry of items.values()) {
    for (const use of entry.storyUses) assert.match(use.key,/^[a-f0-9]{24}:[a-f0-9]{24}$/);
  }

  let handler, sent;
  const mainContext = { ipcMain:{handle:(_,fn)=>{handler=fn;}}, verifyLibrarySender() {}, focusMainWindow() {},
    mainWin:{isDestroyed:()=>false,webContents:{isLoading:()=>false,send:(_,target)=>{sent=target;}}}};
  vm.runInNewContext(cut(main,"ipcMain.handle('library:open-map-detail'", "ipcMain.handle('player-progress:scan'"),mainContext);
  assert.equal(handler({}, {kind:'story',id:'invalid'}),false);
  assert.equal(handler({}, {kind:'story',id:key}),true);
  let selector, note, focused;
  const box = {
    querySelector(s) { selector=s; return {classList:{add(){}},scrollIntoView:()=>{focused=true;}}; },
    prepend(el){ note=el.textContent; },
  };
  const ui = {story:{data,checked:new Set()},storyOpen:async()=>{},openStory:id=>assert.equal(id,sl.id),
    storyVisibleSteps:()=>sl.steps,$:sel=>sel==='#settings-dialog'?{}:box,document:{createElement:()=>({})}};
  vm.runInNewContext(cut(map,'async function openLibraryMapDetail(', 'function personalQuestCard(') +
    cut(map,'async function openStoryStage(', 'function setStoryStep('),ui);
  await ui.openLibraryMapDetail(sent);
  assert.equal(selector,'[data-pos="0"]');
  assert.equal(focused,true);
  ui.storyVisibleSteps = () => [];
  await ui.openLibraryMapDetail(sent);
  assert.match(note,/当前剧情路线没有这一步/);
  assert.equal(ui.story.checked.size,0);
});
