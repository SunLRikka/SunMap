'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ritualInsight } = require('../src/price-ritual');
const { MAX_ITEMS, normalizeThreshold, planRitual } = require('../renderer/common/ritual-plan');

function make(id, base, price, extra = {}, quote = {}) {
  const q = { base, last:price, avg:price, offers:10, ...quote };
  return { id, q, item:{ id, name:id, types:['provisions'], minFlea:25, p:{pve:q}, ...extra } };
}

function modelFor(...rows) {
  return { mode:'pve', rows:new Map(rows.map(row=>[row.id,row])),
    market:{hideout:{modules:[{normalizedName:'cultist-circle'}]}} };
}

test('凑不满五件也能混投。边际价值为同档替代组合减去其余四件成本', () => {
  const vodka = make('伏特加',25000,19000);
  const other = make('替代品',94000,31000,{}, {avg:30000});
  const full = make('整套',400000,135000);
  const model = modelFor(vodka,other,full);
  const text = ritualInsight(model,vodka);
  assert.match(text,/400,000.*最多 5 件.*混投.*25,000.*替代品×4.*120,000.*整套.*135,000/);
  assert.match(text,/可抵 15,000 ₽ 材料费.*19,000.*更贵.*奖励随机/);
  assert.doesNotMatch(text,/保底|底价|利润|回收/);
  // 个人交易资格和现挂变化都不能抬高替代组合的预算。
  const lower = make('伏特加',25000,11000,{minFlea:40});
  assert.match(ritualInsight(modelFor(lower,other,full),lower),/可抵 15,000 ₽ 材料费.*11,000.*节省/);
});

test('按同一档位剔除本品，不能把被本品挤掉的其他候选一并丢掉', () => {
  const source = make('主料',100000,10000);
  const backup = make('次选',100000,20000);
  const fallback = make('低挂单',400000,41000,{}, {offers:1});
  const absent = {...make('无可信挂价',400000,42000),q:null};
  const incompatible = make('无资格',400000,44000,{canSacrifice:false});
  const text = ritualInsight(modelFor(source,backup,fallback,absent,incompatible),source);
  assert.match(text,/次选×3.*60,000.*次选×4.*80,000.*可抵 20,000/);
  assert.doesNotMatch(text,/低挂单|无可信挂价|无资格/);
  assert.equal(ritualInsight(modelFor(source),source),'');
});

test('排除禁投品、无合适档位、无仪式圈、非卢布模式和无价格竞争力的热成像', () => {
  const alt = make('材料',100000,21000);
  for (const row of [
    make('热成像',480000,23000000,{types:['mods']}),
    make('钥匙',200000,43000,{types:['keys']}),
    make('禁投',100000,12000,{canSacrifice:false}),
  ]) assert.equal(ritualInsight(modelFor(row,alt),row),'');
  const input = make('物品',100000,15000);
  assert.equal(ritualInsight(modelFor(input,make('差五点',79999,10000)),input),'');
  const model = modelFor(input,alt);
  assert.equal(ritualInsight({...model,mode:'pvps'},input),'');
  assert.equal(ritualInsight({...model,market:{}},input),'');
  const high = make('大件',400000,65000);
  assert.match(ritualInsight(modelFor(high,alt),high),/单件即可达档.*可抵 84,000/);
});

test('异常大规模互不占优的候选集停止估算，避免把截断数据当作最低成本', () => {
  const input = make('物品',25000,10000);
  const many = Array.from({length:500},(_,n)=>make('备选'+n,110000+n,30000+n));
  assert.equal(ritualInsight(modelFor(input,...many),input),'');
});

test('本地行情伏特加与公共配单结果相符，跨模式隔离，T-7 不硬算仪式需求', () => {
  const { buildPriceModel,compactEconomy } = require('../src/price-model');
  const economy = compactEconomy(require('../data/economy-dump.json'));
  const market = require('../data/market-dump.json');
  const vodka = economy.items.find(i=>i.short==='伏特加');
  const thermal = economy.items.find(i=>i.short==='T-7');
  for (const mode of ['regular','pve']) {
    const model = buildPriceModel({economy,market},mode);
    const row = model.rows.get(vodka.id), threshold = normalizeThreshold();
    assert.ok(row.q.base * MAX_ITEMS < threshold);
    const text = ritualInsight(model,row);
    const items = [...model.rows.values()].filter(r=>r.id!==row.id && r.q).map(r=>r.item);
    const quote = (threshold,limit) => planRitual({items,threshold,limit,mode,pmcLevel:99}).costSum;
    const difference = quote(threshold,MAX_ITEMS) - quote(threshold-row.q.base,MAX_ITEMS-1);
    assert.ok(difference>0 && text.includes('可抵 '+difference.toLocaleString('zh-CN')+' ₽ 材料费'));
    assert.equal(ritualInsight(model,model.rows.get(thermal.id)),'');
  }
});
