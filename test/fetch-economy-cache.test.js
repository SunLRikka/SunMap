'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TRADER_IDS: { jaeger } } = require('../renderer/common/player-state');
const { traderOffers } = require('../renderer/common/trader-payout');

const tools = path.join(__dirname,'../tools');
const script = fs.readFileSync(path.join(tools,'fetch-economy.js'),'utf8');
const stamp = '2026-12-30T03:00:00.000Z';
function table(rates) {
  return { traders:[{ id:jaeger, normalizedName:'jaeger',
    levels:rates.map((payRate,i) => ({ level:i+1, payRate })).reverse() }] };
}

// 运行完整抓取入口，所有缓存和原子写只在内存中进行。记录请求才能发现被可选分支吞掉的联网失败。
function fixture() {
  const files = new Map(), calls = [];
  const cache = (name,data) => files.set(name,JSON.stringify({ data, sunmapFetchedAt:stamp }).padEnd(1100));
  const items = { items:[{ id:'moon', name:'私酒', basePrice:200000, sellFor:[{ trader:jaeger,priceRUB:88000 }] }] };
  for (const mode of ['regular','pve','pvps']) cache(mode+'-items.json',items);
  for (const key of ['items_zh','items_en','traders_zh']) cache('regular-'+key+'.json',{});
  cache('regular-traders.json',table([.48,.48,.48,.48]));
  const name = path.basename;
  const fakeFs = {
    existsSync:f => files.has(name(f)), readFileSync:f => files.get(name(f)),
    statSync:f => ({ size:Buffer.byteLength(files.get(name(f))) }),
    mkdirSync() {}, writeFileSync:(f,data) => files.set(name(f),data),
    renameSync:(a,b) => { files.set(name(b),files.get(name(a))); files.delete(name(a)); },
    unlinkSync:f => files.delete(name(f)),
  };
  const run = (...args) => vm.runInNewContext(script,{
    __dirname:tools, console:{log(){},warn(){}}, process:{ env:{},argv:args,pid:1 },
    require:id => {
      if (id === 'fs') return fakeFs;
      if (id === './fetch-item-icons' || id.includes('wiki-fetch')) { calls.push(id); throw Error('禁止补拉'); }
      return require(id);
    },
    fetch:async url => { calls.push(url); throw Error('离线'); },
  });
  return {files,calls,cache,run,dump:() => JSON.parse(files.get('economy-dump.json'))};
}

test('离线构建缺少 PvE 和赛季商人表时不触网，旧猎人 48% 同价表不覆盖默认分级', async () => {
  const f = fixture();
  await f.run('--from-cache','--wiki-ids=moon');
  assert.deepEqual(f.calls,[]);
  const {items,traders,fetchedAt} = f.dump();
  assert.equal(fetchedAt,stamp);
  assert.equal(traders[jaeger].payRates,undefined);
  const status = { traders:{ [jaeger]:{level:4} } };
  for (const [mode,quote] of Object.entries(items[0].p)) {
    assert.equal(traderOffers(quote,status,mode,traders)[0].p,100000);
    assert.equal(quote.sell[0].p,88000);
  }
});

test('防具读取顶层重量，背包进防具表，容器保留分仓尺寸并丢弃过滤表', async () => {
  const f = fixture();
  const types = ['ChestRig','Backpack','Helmet','Container'];
  f.cache('regular-items.json',{ items:types.map((name,i) => ({
    id:name, name, weight:0.997+i, properties:{
      propertiesType:'ItemProperties'+name, weight:99,
      ...(name==='Helmet' ? {} : {capacity:6, grids:[{width:1,height:2,filters:['ignore']},{width:2,height:2}]}),
    },
  })) });
  await f.run('--from-cache');
  assert.deepEqual(f.calls,[]);
  const {items,gear} = f.dump();
  assert.deepEqual(gear.map(g=>g.id),types.slice(0,3));
  assert.deepEqual(gear.map(g=>g.weight),items.slice(0,3).map(i=>i.weight));
  assert.deepEqual(items[1].storage,{capacity:6,grids:[[1,2],[2,2]]});
  assert.equal(items[2].storage,undefined);
  assert.deepEqual(items[3].storage,items[1].storage);
});

test('第二赛季文件重复刷新只保留一次中文后缀，沿用上游译名并保留其他赛季', async () => {
  const f = fixture();
  const en = 'User documentation (Season 2)';
  const items = ['zh','old','normalized','plain','fallback','other'].map(id =>
    ({ id, name:id === 'other' ? 'User documentation (Season 1)' : en }));
  f.cache('regular-items.json',{ items });
  f.cache('regular-items_zh.json',{
    'zh Name':'员工文档（第 2 赛季）', 'old Name':'员工文档（第 2 赛季）（第二赛季）',
    'normalized Name':'员工文档（第二赛季）', 'plain Name':'员工文档',
    'fallback Name':en, 'other Name':'员工文档（第 1 赛季）',
  });
  await f.run('--from-cache');
  assert.deepEqual(f.calls,[]);
  const output = f.dump().items;
  assert.deepEqual(output.map(i => i.name), [
    ...Array(4).fill('员工文档（第二赛季）'), '用户文档（第二赛季）', '员工文档（第 1 赛季）',
  ]);
  assert.deepEqual(output.map(i => [i.id,i.nameEn]), items.map(i => [i.id,i.name]));
});

test('离线按模式保留有效分档，允许相邻档相同，忽略残缺表', async () => {
  const f = fixture();
  f.cache('pve-traders.json',table([.44,.45,.45,.49]));
  f.cache('pvps-traders.json',table([.44,.46,.48]));
  await f.run('--from-cache','--refresh');
  assert.deepEqual(f.calls,[]);
  assert.deepEqual(f.dump().traders[jaeger].payRates,{ pve:[44,45,45,49] });
});

test('离线缺必需物品缓存时明确报错，旧快照保持原样', async () => {
  const f = fixture();
  f.files.set('economy-dump.json','{}');
  f.files.delete('pve-items.json');
  await assert.rejects(f.run('--from-cache'),/离线.*pve-items\.json/);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.files.get('economy-dump.json'),'{}');
});
