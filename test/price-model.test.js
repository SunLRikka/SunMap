'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { buildPriceModel, describePrice, recipeGroups, compactEconomy } = require('../src/price-model');
const { createPriceInsights } = require('../src/price-insight');
const { bestFleaListing, listingOutcome, fleaListingFee, vendorParity, priorScans } = require('../renderer/common/flea-market');

const data = {
  supply:require('../data/market-supply.json'),
  economy:require('../data/economy-dump.json'), market:require('../data/market-dump.json'),
  requirements: require('../src/market-task-needs').marketTaskNeeds(require('../data/requirements-dump.json')), baseline:require('../data/market-baseline.json'),
};
const moon = data.economy.items.find(i => i.short === '私酒');
const smoke = data.economy.items.find(i => i.nameEn === 'Apollo Soyuz cigarettes');
const mode = 'pve';
const fresh = buildPriceModel(data,mode);

test('大妈物品箱单次少 50 瓶，分开列出其他方案与同单参照品', () => {
  const result = describePrice(fresh,moon.id);
  assert.match(result.summary,/大妈.*THICC 物品箱.*50 → 0/);
  assert.match(result.details.join('\n'),/纯净水 ×25.*玩偶 ×15/);
  assert.match(result.details.join('\n'),/样本较少.*威士忌.*伏特加/);
  assert.match(result.caution,/仅 2 件参照品.*低于参考区间/);
  assert.ok(result.low <= result.mid && result.mid <= result.high && result.low > 0);
  assert.equal(result.currency,'RUB');
  assert.match(describePrice(fresh,moon.id,false).summary,/Therapist/);
  assert.equal(describePrice(fresh,'unknown'),null);
});

test('基线不使用本品当前挂单，也不受重复报价、工具和战局获取任务影响', () => {
  const item = {...moon,p:{...moon.p, pve:{...moon.p.pve,last:240000,offers:200}}};
  const economy = {...data.economy,items:data.economy.items.map(i => i.id === item.id ? item : i)};
  const duplicate = data.market.barters.find(r => r.mode === mode && r.require.some(n => n.item === moon.id));
  const market = {...data.market,barters:[...data.market.barters,duplicate],
    crafts:[...data.market.crafts,{...duplicate,require:[{item:moon.id,count:200,tool:true}]}]};
  const changed = buildPriceModel({...data,economy,market},mode);
  assert.equal(describePrice(changed,item.id).mid,describePrice(fresh,item.id).mid);
  assert.deepEqual(changed.rows.get(item.id).features,fresh.rows.get(item.id).features);
  const id = Object.keys(data.requirements.modes.pve).find(id => data.requirements.modes.pve[id].every(t=>t.foundInRaid) && fresh.rows.has(id));
  assert.equal(fresh.rows.get(id).direct,0);
  const group = [...recipeGroups([['trade','vendor',1,'box',1,[['a',12],['a',3]]],
    ['trade','vendor',1,'box',1,[['a',5]]]]).values()][0];
  assert.equal(group.inputs.get('a'),15);
});

test('阿波罗按基准价估算，额外折扣与情报中心单独生效，禁售和欧元不套卢布模型', () => {
  const pvp = buildPriceModel(data,'regular');
  const result = describePrice(pvp,smoke.id);
  assert.match(result.summary,/7→18 项.*亏/);
  assert.match(result.details[0],/2,500.*400,000.*518,392.*-118,392/);
  assert.match(describePrice(pvp,smoke.id,true,3).details[1],/30%/);
  const pve = describePrice(fresh,smoke.id);
  assert.match(pve.summary,/手续费占最低挂价 54%/);
  assert.match(pve.details[0],/基准价的 44 倍/);
  assert.match(pve.caution,/仅 1 个挂单/);
  const season = describePrice(buildPriceModel(data,'pvps'),smoke.id);
  assert.equal(season.currency,null);
  assert.equal(season.mid,null);
  assert.equal(season.caution,'');
  assert.doesNotMatch(season.details.join(''),/手续费|→/);
  const box = data.economy.items.find(i => i.name === 'THICC 物品箱');
  assert.equal(describePrice(fresh,box.id).mid,null);
});

test('派遣、设施运行和建造独立计量，须战局中找到的材料不混入购买需求', () => {
  const row = fresh.rows.get(moon.id);
  assert.equal(row.facilities, 0);
  assert.equal(row.direct, row.tasks.filter(t => !t.foundInRaid).reduce((n,t) => n+t.count,0));
  assert.match(row.operating, /Scav 宝箱.*私酒 ×1/);
  const details = describePrice(fresh,moon.id).details.join('\n');
  assert.match(details, /建造与升级共 3 件.*Scav宝箱.*战局中找到/);
  assert.match(details, /每次可用私酒 ×1.*SPT/);
  const byName = name => [...fresh.rows.values()].find(r => r.item.name === name);
  assert.match(byName('情报文件夹').operating,/情报文件夹 ×1/);
  assert.match(byName('卢布').operating,/任选 2,500、15,000 或 95,000/);
  assert.match(byName('金属燃料桶').operating,/发电机/);
  assert.match(byName('野营燃料桶').operating,/燃料/);
  assert.match(byName('FP-100过滤吸收器').operating,/空气过滤单元/);
  assert.ok(byName('滤水器').actions.some(a => a.b === .66 && a.group.kind === 'craft' && a.a === .66));
  const signal = byName('信号干扰器');
  assert.ok(signal.tasks.some(t => t.placement && t.name === '信号 - 3' && t.count === 3));
  const view = buildPriceModel({...data, market:{...data.market,hideout:null}},mode).rows.get(moon.id);
  assert.equal(view.operating,null);
  assert.notDeepEqual(view.features,row.features);
  const season = buildPriceModel(data,'pvps').rows.get(moon.id);
  assert.equal(season.operating,null);
  assert.equal(season.ritual,0);
  assert.equal(season.direct,0);
});

test('普通仪式圈只按基准价和适用性进入相似度，替代预算剔除本品并隔离实时价', () => {
  const { facilities, ritualCount } = require('../renderer/common/market-demand');
  const index = facilities(data.market);
  const material = (base, extra) => ritualCount({ id:'ingredient',p:{pve:{base}}, ...extra },mode,index);
  assert.equal(material(79999),0);
  assert.equal(material(80000),5);
  assert.equal(material(399999),2);
  assert.equal(material(400000),1);
  assert.equal(material(400000,{types:['keys']}),0);
  assert.equal(material(400000,{canSacrifice:false}),0);
  assert.equal(ritualCount(moon,mode,facilities(null)),0);
  assert.equal(fresh.rows.get(moon.id).ritual,2);
  assert.match(describePrice(fresh,moon.id).details.join(''),/仪式圈.*×2.*400,000.*换用.*不保证奖励/);
  const alt = fresh.alternativeFor(moon.id);
  assert.ok(alt.q.offers >= 5 && fresh.alternativeFor(alt.id).id !== alt.id);
  const changed = {...alt.item,p:{...alt.item.p,pve:{...alt.q,last:1,avg:2,offers:1}}};
  const model = buildPriceModel({...data,economy:{...data.economy,
    items:data.economy.items.map(i => i.id === alt.id ? changed : i)}},mode);
  assert.deepEqual(model.rows.get(alt.id).features,alt.features);
  assert.deepEqual(model.baselineFor(model.rows.get(alt.id)),fresh.baselineFor(alt));
});

test('精简后台快照保留各模式的验价、回收商人、历史扫描和消耗解释', () => {
  const economy = compactEconomy(data.economy);
  assert.equal(economy.gear, undefined);
  assert.equal(economy.items[0].icon,undefined);
  const ids = [moon.id, smoke.id, ...data.economy.items.filter((_,i) => i%97 === 0).map(i => i.id)];
  for (const m of ['regular','pve','pvps']) {
    const full = m === mode ? fresh : buildPriceModel(data,m);
    const slim = buildPriceModel({...data,economy},m);
    for (const id of ids) assert.deepEqual(describePrice(slim,id),describePrice(full,id),m + '/' + id);
  }
});

test('手续费峰值可由邻近价逐一核验，四舍五入一次，拒绝无效输入', () => {
  assert.deepEqual(listingOutcome(2500,400000),{price:400000,fee:518392,net:-118392});
  assert.equal(fleaListingFee(2500,110000,1,3),41222);
  assert.equal(fleaListingFee(2500,110000,1,0,.3),41222);
  assert.equal(fleaListingFee(2500,110000,1,0,-.2),null);
  assert.equal(bestFleaListing(0),null);
  assert.equal(listingOutcome(2500,1.5),null);
  for (const level of [0,3]) {
    const best = bestFleaListing(2500,level);
    assert.equal(best.net,level ? 87844 : 52070);
    for (let price=1; price<=500000; price+=101) assert.ok(listingOutcome(2500,price,level).net <= best.net);
  }
  assert.equal(bestFleaListing(2500).net,listingOutcome(2500,128818).net);
});

test('追平商人按单件扣费后首次达到计算，回收价不作为挂单下限', () => {
  for (const [base, price, level] of [[200000,88000,0],[200000,88000,3],[2500,1100,0],[2500,40000,0],[1,1,0]]) {
    const parity = vendorParity(base, price, level);
    assert.ok(listingOutcome(base,parity,level).net >= price);
    if (parity > 1) assert.ok(listingOutcome(base,parity-1,level).net < price);
  }
  for (const args of [[2500,52071],[0,12],[3,0],[12,1.2],[1,Infinity]]) assert.equal(vendorParity(...args),null);
  const plain = describePrice(fresh,moon.id);
  assert.deepEqual(plain.vendor,{parity:105740,sell:88000,net:61002,difference:-26998,level:0});
  assert.equal(describePrice(fresh,moon.id,true,3).vendor.parity,100521);
  assert.match(plain.details.join(''),/交换物挂价指数.*走弱/);
  assert.match(plain.details.join(''),/耶格回收 88,000/);
  assert.equal(describePrice(buildPriceModel(data,'pvps'),moon.id).vendor,null);
  const box = data.economy.items.find(i => i.name === 'THICC 物品箱');
  assert.equal(describePrice(fresh,box.id).vendor,null);
});

test('仅对未改变基准价和配方的活跃交换物计算跨季指数，移除被查物品', () => {
  const full = fresh.marketIndex();
  assert.ok(full.count >= 20 && full.ratio > 0);
  assert.deepEqual(fresh.marketIndex(moon.id),full);
  const id = Object.keys(data.baseline.basket.pve).find(id => fresh.marketIndex(id).count === full.count-1);
  assert.ok(id);
  const partial = buildPriceModel({...data,baseline:{...data.baseline,basket:{pve:{[id]:data.baseline.basket.pve[id]}}}},mode);
  assert.equal(partial.marketIndex(),null);
  const foreign = buildPriceModel({...data,economy:{...data.economy,source:'json.tarkov.dev.invalid'}},mode);
  assert.equal(foreign.marketIndex(),null);
  assert.equal(describePrice(foreign,moon.id).mid,null);
});

test('同类估值结合过去七天真实扫描，同单优先，过期、重复、未来与不同基准价记录被剔除', () => {
  const end = Date.parse(moon.p.pve.scan), hour = 3600000, slot = Math.floor(end/hour)*hour;
  const valid = [slot-1,320000,200000];
  assert.deepEqual(priorScans([null,[slot-2,340000,200000],valid,valid,[end,12,200000],
    [end+1,10,200000],[end-169*hour,10,200000],[end-hour,12,100],[end-hour,0,200000]],200000,end),[valid]);
  assert.equal(fresh.baselineFor(fresh.rows.get(moon.id)).scans,0);
  const row = [...fresh.rows.values()].find(r => r.q && fresh.baselineFor(r)?.recent);
  const before = fresh.baselineFor(row);
  assert.equal(before.mid,Math.round(Math.sqrt(before.peerMid * before.recent)));
  const replace = fields => fresh.baselineFor({...row,item:{...row.item,p:{pve:{...row.q,...fields}}}});
  assert.deepEqual(replace({last:1,avg:1,offers:1,samples:[[end-1,1]]}),before);
  assert.equal(replace({scan:null}).mid,before.peerMid);
  const prior = Date.parse(row.q.scan)-hour;
  const updated = replace({scanHistory:[[prior,5000,row.q.base],[prior+2*hour,20000,row.q.base]]});
  assert.equal(updated.scans,2);
  assert.equal(updated.recent,(before.recent+5000)/2);
  assert.equal(replace({currency:'EUR'}),null);
});

test('缺配方不能推定某种兑换消失，缺少历史快照时仍能说明现有用途', () => {
  const missing = buildPriceModel({...data, market:{...data.market,barters:[]}},mode);
  assert.equal(missing.comparable,false);
  assert.ok([...missing.rows.values()].filter(row => row.features).every(row => row.growth === 0));
  assert.ok(!missing.rows.get(moon.id).actions.some(v=>v.change));
  const empty = buildPriceModel({...data,baseline:null},mode);
  assert.doesNotMatch(describePrice(empty,moon.id).summary,/→/);
});

test('工作线程更新时取消旧请求，查询不同模式、折扣和失败后恢复',async t=>{
  let invalid = false;
  const errors = [];
  const s = createPriceInsights({workerPath:require.resolve('../src/price-model-worker'),
    fileFor:f=>path.join(__dirname,'../data',invalid?'nonexistent-fixture':f),onError:err=>errors.push(err)});
  t.after(()=>s.reset());
  const query = {mode,itemId:moon.id};
  assert.equal(await s.query({...query,mode:'not-a-mode'}),null);
  assert.equal(await s.query({...query,itemId:'../test'}),null);
  const pending = s.query(query);
  s.reset();
  assert.equal(await pending,null);
  invalid = true;
  assert.equal(await s.query(query),null);
  assert.equal(errors.length,1);
  invalid = false;
  const [pve,pvp] = await Promise.all([s.query(query),s.query({mode:'regular',itemId:smoke.id,intelligence:3})]);
  assert.equal(pve.mid,describePrice(fresh,moon.id).mid);
  assert.match(pvp.details[1],/30%/);
  pve.vendor.parity = 0;
  assert.equal((await s.query({...query,mode:'pvps'})).vendor,null);
  assert.match((await s.query({...query,community:false})).summary,/Therapist/);
  assert.equal((await s.query({...query,intelligence:3})).vendor.parity,100521);
  assert.deepEqual(await s.query(query),describePrice(fresh,moon.id));
  s.reset();
  assert.deepEqual(await s.query(query),describePrice(fresh,moon.id));
});
