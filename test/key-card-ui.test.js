'use strict';

// 地图门卡与资料库各自的职责，真机验收见 tools/verify-key-card.js。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');

test('钥匙锁卡片：不写「类型: 钥匙锁」，也不写底部那行「钥匙锁 · xxx」', () => {
  const js = read('renderer/map.js');
  // 类型行只在"不是钥匙锁"时渲染 —— 卡片标题本来就是钥匙名，再写一句"类型: 钥匙锁"是废话
  assert.match(js, /m\.keyId \? '' : `<div class="row">类型:/, '「类型」行没按 keyId 跳过');
  // 底部那行原始 label（"钥匙锁 · 军事基地检查站钥匙（6x6）"）同样只对非钥匙锁保留
  assert.match(js, /m\.keyId \? '' : `<div class="row">\$\{escapeHtml\(m\.label\)\}<\/div>`/,
    '底部的「钥匙锁 · xxx」那行没按 keyId 跳过');
  assert.doesNotMatch(js, /data-use-next|key-use-now|keyAcqHtml/);
});

test('钥匙锁卡片：有「在资料库中打开」按钮，点了落到钥匙页、选中这把、并把名字填进搜索框', () => {
  const js = read('renderer/map.js');
  assert.match(js, /function keyLibBtn\(/, '缺少 keyLibBtn');
  assert.match(js, /data-open-library="\$\{escapeHtml\(keyId\)\}"/, '按钮没带 keyId');
  // 用户原话："「在资料库中打开」同理" —— 和 OCR 浮窗的「搜」一个行为：
  // 落页 + 选中 + 把钥匙名填进搜索框（keyInfo 返回的 economy 名字，不是地图数据那份）
  assert.match(js, /data-open-name="\$\{escapeHtml\(keyName\)\}"/, '按钮没带钥匙名（搜索框会被留空）');
  assert.match(js, /api\.openLibrary\(keyName \? \{ tab: 'keys', id: keyId, q: keyName \} : \{ tab: 'keys', id: keyId \}\)/,
    '点了没把名字一起交给资料库（只落页不填搜索框）');
  // 资料库那边靠 applyGoto 的 tab + id + q 落到详情并填搜索框
  const lib = read('renderer/library.js');
  const query = { value: '旧搜索' };
  const key = { id: 'key-1', name: '工厂钥匙' };
  const state = { tab: 'items', pages: {}, sel: {}, data: { economy: { keys: [key], items: [key] } } };
  const applyGoto = require('node:vm').runInNewContext(
    lib.slice(lib.indexOf('function applyGoto('), lib.indexOf('function onGoto(')) + '\napplyGoto',
    { state, TABS: [{ id: 'keys' }, { id: 'items' }], $: sel => sel === '#q' ? query : null });
  applyGoto({ tab: 'keys', id: key.id, q: key.name });
  assert.equal(state.tab, 'keys');
  assert.equal(state.sel.keys, key.id);
  assert.equal(state.q, key.name);
  assert.equal(query.value, key.name);
  assert.equal(state.priceReportTarget, null);
  // 名字必须来自 keyInfo（economy 那份），否则和资料库列表的名字差一个引号就筛出 0 行
  const main = read('main.js');
  assert.match(main, /name: \(item && item\.name\) \|\| null,/, 'keyInfo 没返回钥匙名');
  const css = read('renderer/map.css');
  assert.ok(css.includes('.info-card .key-lib'), '缺少 .key-lib 样式');
});

test('即使同图有固定刷点，锁卡也只展示当前房门和开门图，撤离拉闸连线独立保留', () => {
  const map = read('renderer/map.js');
  const card = map.slice(map.indexOf('async function fillKeyAcq'), map.indexOf('function keyLibBtn'));
  assert.ok(card.includes('使用次数') && card.includes('跳蚤解锁等级'));
  assert.match(card, /appendWikiButtons/);
  assert.match(card, /appendWikiDetails/);
  assert.doesNotMatch(card, /spawns|acquire|chanceSpots|固定位置刷新|data-spot/);
  const view = read('renderer/common/map-view.js');
  assert.doesNotMatch(view, /key-link-layer|setKeyLink/);
  assert.match(view, /#renderSwitchLink/);
});

test('资料库钥匙详情：获取方式在最前，价格在最后', () => {
  const lib = read('renderer/library.js');
  const fn = lib.slice(lib.indexOf('function keyExtraHtml('), lib.indexOf('function fmtCoord('));
  const iGet = fn.indexOf('<h4>获取方式</h4>');
  const iUse = fn.indexOf("'<h4>开锁位置");
  const iNeed = fn.indexOf("'<h4>商人需求</h4>'");
  assert.ok(iGet >= 0, '缺少「获取方式」标题');
  assert.ok(iUse > iGet, '「使用位置」应该排在「获取方式」后面');
  assert.ok(iNeed > iUse, '「商人需求」应该排在「使用位置」后面');
  // 价格（跳蚤市场 / 各商人收购价）由 showKeyDetail 接在 #key-extra 之后 —— 天然是最后一节
  const detail = lib.slice(lib.indexOf('function showKeyDetail('), lib.indexOf('function loadKeyExtra('));
  const iExtra = detail.indexOf('supplyPanel(id)');
  const iFlea = detail.indexOf("'<h4 class=\"flea-label\">跳蚤市场（'");
  assert.ok(iExtra > 0 && iFlea > iExtra, '价格应该排在 #key-extra 之后');
});

test('资料库保留随机刷出提示和固定位置刷新', () => {
  const lib = read('renderer/library.js');
  const atLib = lib.indexOf('function keyExtraHtml(');
  const detail = lib.slice(atLib, lib.indexOf('function fmtCoord(', atLib));
  assert.match(detail, /chanceSpotsText\(info\.chanceSpots\)/, '资料库没写「随机刷出」那句');
  assert.match(detail, /<h4>固定位置刷新/, '资料库没有「固定位置刷新」这一节（要并进获取方式）');
  assert.ok(!/地图内刷新点/.test(detail), '资料库还留着旧的「地图内刷新点」标题');

  return import('../renderer/common/key-chance.js').then(({ chanceSpotsText }) => {
    const t = chanceSpotsText([{ mapName: '塔科夫街区', itemCount: 71 }, { mapName: '塔科夫街区', itemCount: 94 }]);
    assert.strictEqual(t, '随机刷出：塔科夫街区 · 2 处高价值战利品点（每处 71~94 件物品随机）');
    assert.match(chanceSpotsText([]), /^随机刷出（只在容器里摸到/, '没有泛刷点时的兜底文案不对');
  });
});

test('主进程把 lootChance 一起交给渲染层（不然两处都拿不到这个标记）', () => {
  const main = read('main.js');
  assert.match(main, /lootChance: !!\(keySpawnChance && keySpawnChance\.has\(id\)\)/,
    'keyInfo 没返回 lootChance');
  assert.match(main, /buildKeySpawnResult\(/, 'main.js 没用带 chance 的那个构造函数');
  assert.match(main, /keySpawnChance = built\.chance/, 'chance 集合没存下来');
});
