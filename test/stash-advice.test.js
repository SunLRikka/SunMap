'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { stashOffer, stashAdvice } = require('../src/stash-assets');
const { stashNeedLookup } = require('../src/stash-shot-needs');
const { stashKeyDetails } = require('../src/stash-key-details');
const { listingOutcome } = require('../renderer/common/flea-market');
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
