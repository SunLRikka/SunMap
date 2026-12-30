'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stashOffer, stashAdvice, stashEstimate } = require('../src/stash-assets');
const { stashNeedLookup } = require('../src/stash-shot-needs');
const { stashKeyDetails } = require('../src/stash-key-details');
const { listingOutcome, fleaProfit } = require('../renderer/common/flea-market');
const { resolveSlotItem } = require('../src/stash-shot');
const items = new Map(require('../data/economy-dump.json').items.map(i => [i.id, i]));

test('卖出比较商人和跳蚤净价，区分购买与上架等级，情报中心三级后计入藏身处管理', () => {
  const prices = { last:21000, avg:20000, offers:5, base:18000, sell:[{t:'A',p:9000},{t:'B',p:11000}] };
  const item = { p:{ pve:prices }, minFlea:15, minFleaSell:25 };
  const quote = (pmcLevel, intelligence, management) => stashOffer(item,'pve',{pmcLevel,intelligence,management});
  assert.equal(quote().traderId,'B');
  assert.equal(quote(24).unitPrice,11000);
  assert.match(quote(24).saleNote,/25 级/);
  assert.equal(quote(25,2,50).unitPrice,listingOutcome(18000,20000,2).net);
  assert.equal(quote(25,3,50).unitPrice,listingOutcome(18000,20000,3,.15).net);
  assert.equal(quote(25,3).traderId,null);
  prices.sell.push({t:'C',p:19999});
  assert.equal(quote(25).traderId,'C');
  prices.sell.pop();
  prices.offers = 0;
  assert.equal(quote(25).traderId,'B');
  prices.offers = 4;
  item.types = ['noFlea'];
  assert.equal(quote(25).traderId,'B');
  prices.sell = [];
  assert.equal(stashAdvice({canSell:true},quote(25)).canSell,false);
});

test('仓库单件明细展示理论最高到手和折扣，不计入估值、余量或卖出建议', async () => {
  const { stashDetailsHtml } = await import('../renderer/common/library-stash.js');
  const price = { base:10000, last:10000, offers:2, sell:[{t:'a',p:3000},{t:'b',p:5000}] };
  const item = { id:'sample', minFlea:15, p:{ pve:price, pvps:price } };
  const pricing = { pmcLevel:25, intelligence:3, management:10 };
  const offer = stashOffer(item,'pve',pricing);
  const peak = fleaProfit(price.base,5000,3,10);
  const rub = n => n.toLocaleString('zh-CN') + ' ₽';
  const render = row => stashDetailsHtml({ spots:[], total:1, fir:0, ...row },[]);
  const html = render(offer);
  assert.match(html,/单件理论最高到手.*减免 33%/s);
  for (const text of [rub(peak.net), '对应挂价 ' + rub(peak.price), '手续费 ' + rub(peak.fee),
    '比商人回收多得 ' + rub(peak.gain), '仅扣手续费，未含成本，不计入仓库估值']) assert.ok(html.includes(text),text);
  assert.equal(offer.unitPrice,9330);
  assert.deepEqual(stashOffer(item,'pve',{...pricing,priceOnly:true}), {unitPrice:9330});
  const damaged = stashEstimate(offer,1,[{count:1,condition:{current:50,max:100}}]);
  assert.equal(damaged.subtotal,4665);
  assert.match(render(damaged),/满耐久单件理论最高到手/);
  const low = stashOffer(item,'pve',{...pricing,pmcLevel:10});
  assert.equal(low.unitPrice,5000);
  assert.match(render(low),/理论最高到手.*跳蚤上架需 15 级/s);
  for (const hidden of [stashOffer(item,'pvps',pricing), stashOffer({...item,types:['noFlea']},'pve',pricing),
    stashOffer({...item,p:{pve:{...price,base:null}}},'pve',pricing)]) assert.doesNotMatch(render(hidden),/理论最高到手/);
  const empty = stashOffer({...item,p:{pve:{...price,sell:[],offers:0}}},'pve',pricing);
  assert.equal(empty.unitPrice,0);
  assert.equal(stashAdvice({canSell:true},empty).canSell,false);
  assert.match(render(empty),/理论最高到手.*跳蚤暂无挂单/s);
  assert.doesNotMatch(render(empty),/比商人回收/);
});

function needs(extra = {}) {
  return stashNeedLookup({ enabled:true,mode:'pve',tasks:[{id:'dummy',name:'收集'}],
    done:new Set(),completed:new Set(),submitted:{},taskRows:{sentinel:[]},
    hideoutIndex:new Map([['none',[]]]),levels:{},items,...extra });
}

test('通行证两季文件、船票工具和录音机保留，圣诞树已建后依然保留装饰球', () => {
  const lookup = needs();
  const docs = [...items.values()].filter(i=>/\(Season [12]\)$/.test(i.nameEn) && i.types?.includes('noFlea'));
  assert.equal(docs.length,18);
  for (const file of docs) assert.match(lookup(file.id).keepReason,/通行证/);
  for (const [name, reason] of [['录音机', /录音带/],['Sudak-Tudak 船用维修工具包', /破冰船/]]) {
    assert.match(lookup([...items.values()].find(i=>i.name===name).id).keepReason,reason);
  }
  for (const {item} of require('../data/holiday-2026.json').balls) {
    const hideoutIndex = new Map([[item,[{module:'christmas-tree',level:1,count:2}]]]);
    const summer = new Date(2026,6,1).getTime();
    assert.equal(needs({now:summer,hideoutIndex})(item).canSell,true);
    assert.match(needs({now:new Date(2026,11,30).getTime(),hideoutIndex})(item).keepReason,/圣诞树/);
    const active = needs({now:summer,hideoutIndex,levels:{'christmas-tree':1}})(item);
    assert.match(active.keepReason,/圣诞树/);
    assert.equal(active.reserved,0);
  }
});

test('已过期的限时任务释放库存，上交和设施相加，开锁和放置不扣减可带数量', () => {
  const lookup = needs({ now:10, enabled:false, checked:['t'], tasks:[{id:'t',name:'交付',objectives:[
    {id:'plant',type:'plantItem',itemIds:['tool'],requiredKeys:[['door']]}]}],
    taskRows:{ chip:[{name:'交付',questId:'t',count:2,fir:true}] },
    hideoutIndex:new Map([['chip',[{module:'bench',level:2,count:1}]]]),
    operations:[{itemId:'chip',name:'限时收集',remaining:2,fir:true,expiresAt:11},
      {itemId:'chip',name:'已过期',remaining:10,fir:true,expiresAt:10}] });
  assert.equal(lookup('chip').reserved,5);
  assert.equal(lookup('chip').reservedFir,4);
  assert.equal(lookup('door').reserved,0);
  assert.equal(lookup('tool').reserved,0);
  assert.ok(!lookup('chip').activeNeeds.includes('已过期'));
});

test('同名车钥匙用各自底色区分，混色且没有图标时不猜测', async () => {
  const candidates = [...items.values()].filter(i => i.short === '车钥匙');
  const slot = {x:0,y:0,w:84,h:84};
  const pick = async color => resolveSlotItem({width:84,height:84,pixels:Buffer.alloc(84 * 84 * 4,Buffer.from(color))},
    slot,84,candidates,()=>null,()=>null);
  assert.equal((await pick([42,33,23,255])).bg,'blue');
  assert.equal((await pick([51,24,34,255])).bg,'violet');
  assert.equal(await pick([255,255,255,255]),null);
});

test('宿舍 218 分类含海关、三层宿舍楼，能定位到真实锁，不把钥匙刷新点当锁', async () => {
  const { buildUsageIndex,usageFor } = require('../src/key-usage');
  const { stashClassPath } = await import('../renderer/common/library-stash.js');
  const maps = require('../data/maps-dump.json').maps;
  const mapsData = { getById:id=>maps.find(m=>m.detail.id===id)?.detail };
  const key = [...items.values()].find(i=>i.name==='宿舍218房间钥匙');
  const usage = usageFor(buildUsageIndex(maps),key.id);
  const info = stashKeyDetails(key.id,{usage,mapsData,items,mode:'pve',tasks:[]});
  assert.ok(info.locks.length && info.locks.every(l=>Number.isFinite(l.x) && Number.isFinite(l.z)));
  const row = {types:key.types,keyDetails:info};
  assert.deepEqual(stashClassPath(row,1),['钥匙']);
  assert.deepEqual(stashClassPath(row,3),['钥匙','海关','三层宿舍楼']);
  const fallback = stashKeyDetails(key.id,{usage:[],locations:[{map:'海关',points:[{x:1,z:2}]}],tasks:[]});
  assert.deepEqual(fallback.maps,['海关']);
  assert.deepEqual(fallback.locks,[]);
});
