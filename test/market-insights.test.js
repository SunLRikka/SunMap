'use strict';
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
let ledgerSales, demandForItem, estimateMarket, timeSlot, createLedger, craftBudget, seasonComparison, snapshotOffer;
before(async () => {
  ({ledgerSales, demandForItem, estimateMarket, timeSlot, craftBudget, seasonComparison, snapshotOffer} =
    await import('../renderer/common/market-insights.js'));
  ({createLedger} = await import('../renderer/common/market-insights-ui.js'));
});

test('账本把建造带勾材料、运行、放置和可选献祭分开，同一物品切档不泄漏', () => {
  const market = require('../data/market-dump.json');
  const requirements = require('../src/market-task-needs').marketTaskNeeds(require('../data/requirements-dump.json'));
  const items = require('../data/economy-dump.json').items;
  const moon = items.find(r => r.short === '私酒');
  const d = demandForItem(moon.id,'pve',market,requirements,moon);
  assert.ok(d.upgrades.some(r => r.fir && r.station.normalizedName === 'scav-case' && r.count === 3));
  assert.match(d.operating,/每次可用私酒 ×1/);
  assert.match(d.ritual,/×2.*400,000/);
  const marker = items.find(i => i.name === '信号干扰器');
  const use = demandForItem(marker.id,'regular',market,requirements,marker);
  assert.ok(use.direct.some(t => t.placement && t.name === '信号 - 3' && t.count === 3));
  const season = demandForItem(moon.id,'pvps',market,requirements,moon);
  assert.equal(season.operating,null);
  assert.equal(season.ritual,null);
  assert.equal(season.hasTasks,false);
});

const day = 86400000;
const now = new Date(2026, 11, 30, 14, 0).getTime();
const sale = (id, amount, extra = {}) => ({ id, amount, qty: 2, itemId: 'bolt', currency: 'RUB', season: 2,
  at: now - 3600000, expiresAt: now + day, ...extra });
const notes = sales => ({mode: 'regular', available: true, sales});
const record = {offers:5, scan:new Date(now-4000).toISOString(), last: 150, avg: 180, low24: 120, high24: 240, updated: new Date(now - 4000).toISOString()};
const item = {id:'bolt', name:'螺栓', p:{regular:record}};
const estimate = (rows, extra = {}) => estimateMarket({item, sales:ledgerSales(notes(rows), 'regular', now),
  mode:'regular', currency:'RUB', slot:timeSlot(now), now, ...extra});

test('账本按到期筛选分币种汇总，切币种保留行情位置和成交表滚动，点成交可看到行情', () => {
  const host = {
    set innerHTML(html) {
      this.html = html;
      this.table = { scrollTo: (x, y) => { this.table.scrollLeft = x; this.table.scrollTop = y; } };
      this.firstElementChild = { scrollTop: 0, querySelector: selector => ({
        '.ledger-table': this.table,
        '.ledger-insight': { scrollIntoView: opt => { this.show = opt; } },
        '[data-ledger="currency"]': { focus: opt => { this.focus = opt; } },
      })[selector] };
    },
  };
  const at = Date.now() - 5000;
  const near = {at, expiresAt: at + 3600000};
  const rows = [sale('a', 500, near), sale('b', 20, {...near, currency:'EUR'}),
    sale('c', 100, {at, expiresAt: at + 2*day})];
  createLedger(async()=>null).draw(host, {mode:'regular', modeLabel:'PVP', enabled:true, query:'',
    economy:{items:[item]}, itemById:()=>item, escapeHtml:s=>s, fmtTime:()=>'', notes:notes(rows),
    blockedOnFlea:()=>false, fleaQuote:q=>q||{}});
  const click = dataset => host.firstElementChild.onclick({ target: { closest: () => ({dataset}) } });
  assert.match(host.html, /累计成交 · 3 笔 · 600 ₽ · 20 €/);
  click({ledger:'soon'});
  assert.match(host.html, /24 小时内到期 · 2 笔 · 500 ₽ · 20 €/);
  host.firstElementChild.scrollTop = 380;
  host.table.scrollTo(16, 200);
  host.firstElementChild.onchange({target:{dataset:{ledger:'currency'}, value:'EUR'}});
  assert.equal(host.firstElementChild.scrollTop, 380);
  assert.deepEqual([host.table.scrollLeft, host.table.scrollTop], [16, 200]);
  assert.deepEqual(host.focus, {preventScroll:true});
  click({sale:'bolt',currency:'RUB'});
  assert.deepEqual(host.show, {block:'nearest'});
  click({ledger:'soon'});
  assert.match(host.html, /累计成交 · 3 笔 · 600 ₽ · 20 €/);
});

test('账本按模式恢复到期、币种和零点时段，跳到成交只临时改变币种', () => {
  const { createLibraryFilterStore } = require('../renderer/common/library-filters');
  const patches = [];
  const forMode = createLibraryFilterStore({}, async patch => patches.push(patch.libraryFilters));
  const host = { firstElementChild: { querySelector: () => null } };
  const ledger = createLedger(async () => null);
  function show(mode) {
    ledger.read(mode, false);
    ledger.draw(host, { mode, ...forMode(mode), enabled:false, query:'', modeLabel:mode,
      economy:{items:[item]}, itemById:()=>item, escapeHtml:s=>s, fmtTime:()=>'',
      blockedOnFlea:()=>false, fleaQuote:q=>q||{} });
  }
  const change = (ledger, value) => host.firstElementChild.onchange({target:{dataset:{ledger},value}});
  const click = dataset => host.firstElementChild.onclick({target:{closest:()=>({dataset})}});
  show('regular');
  change('currency', 'USD');
  change('slot', '0');
  click({ledger:'soon'});
  click({sale:item.id, currency:'RUB'});
  assert.match(host.innerHTML, /value="RUB" selected/);
  ledger.reset(item.id);
  show('regular');
  assert.match(host.innerHTML, /value="USD" selected/);
  assert.match(host.innerHTML, /value="0" selected/);
  assert.match(host.innerHTML, /data-ledger="soon" aria-pressed="true"/);
  show('pvps');
  assert.match(host.innerHTML, /value="EUR" selected/);
  assert.match(host.innerHTML, /data-ledger="soon" aria-pressed="false"/);
  show('regular');
  click({ledger:'soon'});
  assert.deepEqual(patches, [{regular:{ledgerCurrency:'USD'}}, {regular:{ledgerSlot:0}},
    {regular:{ledgerSoonOnly:true}}, {regular:{ledgerSoonOnly:false}}]);
});

test('同一笔成交只计一次，按数量换单价，异常记录和其他模式不进入本模式账本', () => {
  const rows = [sale('a', 300), sale('a', 300), sale('b', 1, {qty:0}), sale('c', -1),
    sale('d', 40, {at: now + day}), sale('e', 20, {currency:'bogus'}), sale('f', 42, {mode:'pve'})];
  assert.deepEqual(ledgerSales(notes(rows), 'pve', now), []);
  assert.deepEqual(ledgerSales({...notes(rows),available:false}, 'regular', now), []);
  const clean = ledgerSales(notes(rows), 'regular', now);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].unit, 150);
});

test('收款期限只提示时效，不推断玩家是否已经领款', () => {
  const group = [now, now + day, now + day + 1, null, now - day].map((expiresAt,i) => sale('a'+i, 200, {expiresAt}));
  assert.deepEqual(ledgerSales(notes(group), 'regular', now).map(s=>s.status),
    ['elapsed','soon','later','unknown','unknown']);
});

test('分时估价排除旧赛季、未知赛季、其他币种及其他物品，保留 S1 成交对照', () => {
  const rows = [sale('a',200), sale('b',300), sale('c',400), sale('d',3000,{season:1}),
    sale('e',500,{season:null}), sale('f',800,{currency:'EUR'}), sale('g',800,{itemId:'x'}),
    sale('h',600,{at:now-30*day}), sale('i',5000,{at:now-8*3600000})];
  const r = estimate(rows);
  assert.ok(r.sameTime);
  assert.deepEqual(r.prediction, {source:'sales',mid:150,low:125,high:175,adjustment:0});
  assert.equal(r.s1.median,1500);
  assert.equal(r.s2.count,5);
  assert.equal(r.current.length,4);
  assert.equal(r.bySlot[timeSlot(now)].count,3);
  const fallback = estimate(rows, {slot:0});
  assert.ok(!fallback.sameTime);
  assert.equal(fallback.sample.count,4);
  assert.ok(Math.abs(fallback.prediction.adjustment) <= .1);
});

test('只有近期同模式卢布挂单可作回退，拒绝基准价、过期报价、禁售及缺挂单', () => {
  assert.equal(estimate([]).prediction.source, 'offers');
  for (const patch of [{mode:'pve'}, {mode:'pvps'}, {currency:'EUR'}, {offers:0}, {blocked:true}, {item:{...item,p:{regular:{...record,scan:null}}}}, {item:{...item,p:{regular:{...record,currency:'USD'}}}},
    {now:now+3*day}, {item:{id:'bolt',p:{regular:{base:123}}}}]) {
    assert.equal(estimate([],patch).prediction,null);
  }
  const rows = [1,2,3].map(n=>sale('x'+n,30,{currency:'EUR'}));
  const result = estimate(rows,{mode:'pvps',currency:'EUR',item:{...item,p:{pvps:record}}});
  assert.equal(result.prediction.mid,15);
  assert.equal(result.prediction.adjustment,0);
});

test('历史估价只看过去的同档同币种成交，同秒和当前挂单不能反推过去', () => {
  const amounts = [100,100,100,200,200,200];
  const rows = amounts.map((n,i)=>sale('r'+i,n,{at:now-60000+i*1000}));
  const result = estimate(rows);
  assert.deepEqual(result.check,{count:3,error:.5});
  assert.deepEqual(estimate(rows,{item:{...item,p:{regular:{...record,last:700}}}}).check,result.check);
  assert.equal(estimate(rows.map(s=>({...s,at:now}))).check,null);
  assert.equal(estimate(rows.map((s,i)=>({...s,at:now-1000+i}))).check,null);
  assert.equal(estimate(rows.slice(1)).check,null);
});

test('不同图表历史不能让同一份 PVP 回填价参与 PvE 账本估值', () => {
  const pve = {...record,scanHistory:[[now-60000,123,100]],samples:[[now-30000,456]]};
  const copy = {...item,p:{regular:record,pve}};
  assert.equal(estimate([],{mode:'pve',item:copy}).prediction,null);
  assert.equal(estimate([],{mode:'pve',item:copy,fetchedAt:new Date(now-60000).toISOString()}).prediction,null);
  assert.equal(estimate([],{mode:'regular',fetchedAt:new Date(now-60000).toISOString()}).prediction,null);
});

test('配方需求按模式隔离，区分原料、工具、可买交付、战局限定和藏身处', () => {
  const need = {item:'bolt',count:2};
  const recipe = mode => ({mode,require:[need],reward:[{item:'box'}]});
  const market = {crafts:[recipe('pvps'),recipe('regular'),{...recipe('pvps'),require:[{...need,tool:true}]}],
    barters:[recipe('pvps'),recipe('pvps'),recipe('regular')], hideout:{modules:[{levels:[{level:2,requirements:[need]}]}]}};
  const req = {modes:{regular:{bolt:[{name:'A',foundInRaid:true},{name:'B',foundInRaid:false}]}}};
  const season = demandForItem('bolt','pvps',market,req);
  assert.ok(!season.hasTasks);
  assert.equal(season.crafts.length,1);
  assert.equal(season.barters.length,2);
  assert.equal(season.comparison.barters.length,1);
  assert.equal(season.reusable.length,1);
  assert.equal(season.upgrades[0].count,2);
  const regular = demandForItem('bolt','regular',market,req);
  assert.equal(regular.direct[0].name,'B');
  assert.equal(regular.found[0].name,'A');
  assert.ok(!demandForItem('bolt','pve',market,req).hasRecipes);
});

test('两季只对比同模式卢布最低挂单，拒绝回填、旧扫描、无挂单、零价和未知来源', () => {
  const fetchedAt = new Date(now).toISOString();
  const raw = { ...record, offers: 5, scan: new Date(now - day).toISOString() };
  const economy = { source: 'json.tarkov.dev (tarkov.dev)', fetchedAt };
  const baseline = { schema: 1, prices: {bolt:[120, 240]}, s2: {economyAt:fetchedAt} };
  const params = { item:{...item,p:{regular:raw,pve:{...raw,last:180}}}, mode:'regular', currency:'RUB', baseline, economy };
  assert.equal(seasonComparison(params).change, 25);
  assert.equal(seasonComparison({...params,mode:'pve'}).change, -25);
  assert.equal(seasonComparison({...params,mode:'pvps'}), null);
  for (const patch of [{currency:'EUR'}, {currency:'USD'}, {blocked:true}, {economy:{fetchedAt}},
    {item:{...item,p:{regular:raw,pve:{...raw}}},mode:'pve'}, {item,mode:'pve'},
    {baseline:{...baseline,prices:{}}}]) {
    assert.equal(seasonComparison({...params,...patch}).change, null);
  }
  for (const q of [{scan:null}, {scan:new Date(now - 3*day).toISOString()}, {scan:new Date(now+day).toISOString()},
    {offers:0}, {offers:null}, {last:0}, {currency:'EUR'}]) {
    assert.equal(snapshotOffer({p:{regular:{...raw,...q}}}, 'regular', fetchedAt, false), null);
  }
  const stale = {...record, scan:new Date(now-3*day).toISOString()};
  assert.equal(estimate([],{item:{...item,p:{regular:stale}}}).prediction, null);
});

test('配方对照忽略交换 ID 重排，记录数量变动，缺整类配方时阻止比较', () => {
  const { compareRecipes } = require('../tools/build-market-baseline');
  const make = count => ({mode:'pve',level:1,traderId:'seller',require:[{item:'wire',count}],reward:[{item:'tool',count:1}]});
  const market = {crafts:[{...make(1),require:[]}],barters:[{...make(2),id:'old'}]};
  const other = {...market,barters:[{...make(2),id:'new'}]};
  assert.deepEqual(compareRecipes(market, other, 'pve', new Map()).changes, {});
  other.barters[0] = make(4);
  const changed = compareRecipes(market, other, 'pve', new Map());
  assert.deepEqual(changed.changes.wire[0], {slot:1,product:'tool',before:[2],after:[4]});
  assert.throws(() => compareRecipes(market, other, 'pvps', new Map()), /不能比较/);
});

test('历史索引保留 S1 制作消耗和工具区别，不把 S2 未收录说成永久移除', () => {
  const baseline = require('../data/market-baseline.json');
  assert.equal(baseline.s1.ref, '07bdb0f1');
  assert.equal(baseline.recipes.pvps, undefined);
  const id = '577e1c9d2459773cd707c525';
  const gpu = '57347ca924597744596b4e71';
  for (const mode of ['regular', 'pve']) {
    const {changes, uses} = baseline.recipes[mode];
    assert.equal(changes[id][0].slot, 0);
    assert.equal(changes[gpu][0].slot, 2);
    assert.deepEqual(changes[gpu][0].after, []);
    assert.deepEqual(uses[id].slice(0, 2), [5, 4]);
  }
  const host = {firstElementChild:{}};
  const ledger = createLedger(async()=>null);
  const paper = {id,name:'打印纸',p:{pve:{last:70000,offers:3,scan:baseline.s2.economyAt}}};
  const view = {mode:'pve', modeLabel:'PVE', baseline, enabled:false, query:'', itemById:()=>paper,
    economy:{items:[paper],source:baseline.source,fetchedAt:baseline.s2.economyAt},
    escapeHtml:s=>s, fmtTime:()=>'', blockedOnFlea:()=>false, fleaQuote:q=>q||{}};
  ledger.draw(host,view);
  assert.match(host.innerHTML,/S1 最低挂单 44,444 ₽.*70,000 ₽/);
  assert.doesNotMatch(host.innerHTML,/data-season-uses|S2 快照未收录此用途/);
  ledger.draw(host,{...view,libraryLegacyRecipes:true});
  assert.match(host.innerHTML,/制作消耗 5 → 4 项/);
  assert.match(host.innerHTML,/S2 快照未收录此用途/);
  assert.match(host.innerHTML,/json.tarkov.dev.*2026-12-01.*2026-12-30/);
  assert.doesNotMatch(host.innerHTML,/已移除|已删除/);
  ledger.draw(host,{...view,mode:'pvps'});
  assert.match(host.innerHTML,/S1 缺少赛季服配方/);
  assert.doesNotMatch(host.innerHTML,/44,444/);
});

test('切换模式清空成交缓存，关闭开关不读取日志', async () => {
  const calls = [];
  const ledger = createLedger(async q => { calls.push(q); return {mode:q.mode}; });
  assert.equal(ledger.read('regular',false),null);
  assert.equal(await ledger.read('regular',true),await ledger.read('regular',true));
  assert.equal((await ledger.read('pvps',true)).mode,'pvps');
  ledger.read('pvps',false);
  await ledger.read('pvps',true);
  assert.deepEqual(calls.map(q=>q.mode),['regular','pvps','pvps']);
  assert.ok(calls.every(q=>q.section==='sales'));
});

test('制作能分摊的原料单价扣除其他耗材，缺任一价格不估算，工具不重复扣费', () => {
  const crafts = [{recipe:{require:[{item:'bolt',count:2},{item:'wire',count:3},{item:'saw',tool:true}],
    reward:[{item:'box',count:2}]}}];
  const prices = {box:200,wire:40};
  assert.deepEqual(craftBudget('bolt',crafts,id=>prices[id]),{ceiling:140,output:'box'});
  assert.equal(craftBudget('bolt',crafts,id=>id==='box'?200:null),null);
  assert.equal(craftBudget('bolt',crafts,id=>id==='wire'?40:null),null);
});

test('资料库渲染可在缺任务、无历史和未知物品时降级，外来名称只按文字显示', () => {
  const host = {firstElementChild:{}};
  const ledger = createLedger(async()=>null);
  const sold = Date.now() - 5000;
  const view = {mode:'regular', modeLabel:'PVP', enabled:true, economy:{items:[item]}, query:'', itemById:()=>null,
    escapeHtml:s=>String(s).replaceAll('<','&lt;'), fmtTime:n=>n ? '2026-12-30 12:00' : '—',
    blockedOnFlea:()=>false, fleaQuote:()=>({offers:2}), notes:notes([sale('1',500,{itemId:'<test>',at:sold})])};
  ledger.draw(host,view);
  assert.match(host.innerHTML,/&lt;test>/);
  assert.match(host.innerHTML,/缺少 S1/);
  assert.match(host.innerHTML,/缺少本模式任务/);
  assert.match(host.innerHTML,/ledger-chart/);
  assert.doesNotMatch(host.innerHTML,/<test>|undefined|NaN/);
  ledger.draw(host,{...view,enabled:false});
  assert.match(host.innerHTML,/已关闭跳蚤账本/);
  assert.doesNotMatch(host.innerHTML,/ledger-chart/);
});
