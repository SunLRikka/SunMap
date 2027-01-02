'use strict';

// 固定本地 Git 快照，避免在用户刷新行情后悄悄改写历史对照。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { snapshotOffer, trustedSource } = require('../renderer/common/flea-market');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'data', 'market-baseline.json');
const modes = ['regular', 'pve'];

function snapshot(ref) {
  function read(name) {
    return JSON.parse(execFileSync('git', ['show', ref + ':data/' + name + '-dump.json'],
      { cwd: root, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }));
  }
  const economy = read('economy'), market = read('market');
  if (![economy, market].every(d => trustedSource(d.source) && Date.parse(d.fetchedAt))) {
    throw Error('快照来源或时间无法确认');
  }
  return { economy, market, meta: { ref, economyAt: economy.fetchedAt, marketAt: market.fetchedAt } };
}

// 交换 ID 会随抓取重排。按商人或设施、等级、产物和原料用途比较，不用名称配对。
function ingredients(market, mode) {
  const records = new Map();
  for (const kind of ['crafts', 'barters']) {
    const rows = market[kind].filter(r => r.mode === mode);
    if (!rows.length) throw Error(mode + ' 缺少 ' + kind + '，不能比较');
    for (const r of rows) {
      const outputs = r.reward.map(p => [p.item, p.count]).sort();
      // 比特币等被动生产没有消耗材料，空数组本身有效。
      if (!outputs.length || !Array.isArray(r.require)) throw Error('配方输入或产物缺失');
      for (const n of r.require) {
        const slot = n.tool ? 2 : kind === 'crafts' ? 0 : 1;
        const key = JSON.stringify([n.item, slot, r.stationId || r.traderId, r.level, outputs]);
        if (!records.has(key)) records.set(key, { id: n.item, slot, outputs, quantities: [] });
        records.get(key).quantities.push(n.count);
      }
    }
  }
  return records;
}

function compareRecipes(a, b, mode, names) {
  const first = ingredients(a, mode), second = ingredients(b, mode);
  const uses = {}, changes = {};
  for (const key of new Set([...first.keys(), ...second.keys()])) {
    const { id, slot, outputs } = first.get(key) || second.get(key);
    const before = first.get(key)?.quantities.sort() || [];
    const after = second.get(key)?.quantities.sort() || [];
    const totals = uses[id] ??= [0, 0, 0, 0, 0, 0];
    totals[slot * 2] += before.length;
    totals[slot * 2 + 1] += after.length;
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    const product = outputs.map(([item]) => names.get(item) || item).join('、');
    (changes[id] ??= []).push({ slot, product, before, after });
  }
  return { uses, changes };
}

// 商人交换 ID 每次抓取都可能变化。用设施或商人、等级、整批产物、材料和工具判断是否仍有同一配方。
// 只保存旧版消耗索引中的行号和被估价过滤掉的工具，避免维护第二份交换表和报价。
function previousOnly(a, b, mode, inputs, names) {
  const index = new Map(inputs.map((row,i)=>[JSON.stringify(row),i]));
  const rows = [], labels = {}, seen = new Set();
  for (const key of ['barters','crafts']) {
    const kind = key === 'crafts' ? 'craft' : 'trade';
    const sig = r => JSON.stringify([r.traderId || r.stationId, r.level,
      r.reward.map(p=>[p.item,p.count]).sort(), r.require.map(p=>[p.item,p.count,!!p.tool]).sort()]);
    const current = new Set(b[key].filter(r=>r.mode === mode).map(sig));
    for (const r of a[key]) {
      if (r.mode !== mode || current.has(sig(r)) || seen.has(sig(r))) continue;
      seen.add(sig(r));
      const product = r.reward[0];
      const materials = r.require.filter(n=>!n.tool && n.count > 0).map(n=>[n.item,n.count]).sort();
      const id = index.get(JSON.stringify([kind,r.traderId || r.stationId,r.level,product.item,product.count,materials]));
      if (id == null || r.reward.length !== 1) throw Error('旧配方缺少可关联的消耗索引，需核对 ' + r.id);
      const tools = r.require.filter(n=>n.tool).map(n=>[n.item,n.count]);
      rows.push(tools.length ? [id,tools] : [id]);
      for (const n of [...r.reward,...r.require]) if (names.has(n.item)) labels[n.item] = names.get(n.item);
    }
  }
  return { rows, labels };
}

// 上季、季初和本季校准样本按时间分开。新赛季通过参数生成候选，历史版本仍由原快照重建。
function build({previous='07bdb0f1', opening='bf37e07f', current='70fb003a', season=2} = {}) {
  if (!Number.isInteger(season) || season < 2 || ![previous,opening,current].every(id => /^[a-f0-9]{7,40}$/.test(id))) {
    throw Error('请指定有效赛季号和 Git 快照');
  }
  const a = snapshot(previous), b = snapshot(current), early = snapshot(opening);
  if (!(a.meta.economyAt < early.meta.economyAt && early.meta.economyAt < b.meta.economyAt &&
        a.meta.marketAt < b.meta.marketAt)) throw Error('上季、季初和校准快照必须按时间排列');
  const reference = {};
  const prices = {}, recipes = {}, basket = {}, history = {};
  // 保留时点与基准价，不能用本期最低挂单反推本期。只收录同模式且确有扫描的记录。
  for (const mode of modes) {
    basket[mode] = {};
    for (const i of a.economy.items) {
      const p = i.p?.[mode];
      if (i.types?.includes('barter') && p?.offers >= 5 && p.base > 0 && snapshotOffer(i,mode,a.meta.economyAt)) {
        basket[mode][i.id] = p.base;
      }
    }
    // 参照品在同一时点定价。不能让其中一件商品的新挂单牵动整条配方链。
    reference[mode] = {};
    for (const item of b.economy.items) {
      const price = snapshotOffer(item,mode,b.meta.economyAt), q = item.p?.[mode];
      if (price && q.base > 0) reference[mode][item.id] = [price,q.base];
    }
    history[mode] = {};
    for (const i of early.economy.items) {
      const price = snapshotOffer(i,mode,early.meta.economyAt), q = i.p?.[mode];
      if (price && q.base > 0) history[mode][i.id] = [Date.parse(q.scan),price,q.base];
    }
  }
  for (const item of a.economy.items) {
    const row = modes.map(mode => snapshotOffer(item, mode, a.meta.economyAt));
    if (row.some(Boolean)) prices[item.id] = row;
  }
  const names = new Map([...a.economy.items, ...b.economy.items].map(i => [i.id, i.name]));
  for (const mode of modes) recipes[mode] = compareRecipes(a.market, b.market, mode, names);
  // 保留 S1 的消耗关系，运行时才能拿刚刷新的配方重算。工具和重复报价不叠加。
  const inputs = {};
  for (const mode of modes) {
    const rows = new Set();
    for (const kind of ['barters', 'crafts']) for (const r of a.market[kind]) {
      if (r.mode !== mode || r.reward.length !== 1) continue;
      const product = r.reward[0];
      const materials = r.require.filter(n => !n.tool && n.count > 0).map(n => [n.item,n.count]).sort();
      if (materials.length) rows.add(JSON.stringify([kind === 'barters' ? 'trade' : 'craft',
        r.traderId || r.stationId, r.level, product.item, product.count, materials]));
    }
    inputs[mode] = [...rows].sort().map(line => JSON.parse(line));
  }
  const oldNames = new Map(a.economy.items.map(i=>[i.id,i.name]));
  for (const i of b.economy.items) oldNames.delete(i.id);
  const previousRecipes = Object.fromEntries(modes.map(mode=>[mode,previousOnly(a.market,b.market,mode,inputs[mode],oldNames)]));
  return { schema: 1, source: 'json.tarkov.dev', s1: a.meta, s2: b.meta, prices, recipes, inputs,
    basket, early:early.meta, history, season, reference, previousRecipes };
}

if (require.main === module) Promise.resolve().then(() => {
  const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3);
  const opts = { previous:arg('previous'), opening:arg('opening'), current:arg('current') };
  if (arg('season')) opts.season = Number(arg('season'));
  if (Object.values(opts).some(x => x != null) && (!opts.season || !opts.previous || !opts.opening || !opts.current)) {
    throw Error('新赛季需同时指定 --season、--previous、--opening、--current');
  }
  const result = build(opts);
  const bytes = JSON.stringify(result) + '\n';
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(out, 'utf8') !== bytes) throw Error('历史对照索引与指定快照不一致');
  } else fs.writeFileSync(out, bytes);
  console.log('单品', Object.keys(result.prices).length, '字节', Buffer.byteLength(bytes));
  for (const [i, mode] of modes.entries()) {
    const { uses, changes } = result.recipes[mode];
    console.log(mode, '挂单', Object.values(result.prices).filter(row => row[i]).length,
      '配方材料', Object.keys(uses).length, '用途有差异', Object.keys(changes).length);
  }
}).catch(error => { console.error(error); process.exitCode = 1; });

module.exports = { compareRecipes, build, previousOnly };
