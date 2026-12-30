'use strict';

// node tools/audit-market-spt.js [--database=.../database] [--refreshed=.../market-dump.json]
// SPT 是独立版本的静态参照。报告只写入 output，不把差异当成线上配方的修订指令。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const modes = ['regular', 'pve', 'pvps'];
const money = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);
const gp = '5d235b4d86f7742e017bc88a';
const uncertain = '?';
const unique = rows => [...new Set(rows)].sort();
const json = JSON.stringify;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const positive = n => Number.isFinite(n) && n > 0;

function materials(input) {
  const grouped = new Map();
  for (const { item, count, tool } of input) {
    if (!item || !positive(count)) return null;
    const key = json([item, !!tool]);
    grouped.set(key, (grouped.get(key) || 0) + count);
  }
  return [...grouped.keys()].sort().map(key => {
    const [item, tool] = JSON.parse(key);
    return { item, count: Number(grouped.get(key).toFixed(8)), tool };
  });
}

function prepare(rows, presets) {
  const included = [], excluded = [], reasons = {};
  for (const raw of rows) {
    const needs = materials(raw.needs);
    let reason = raw.skip;
    if (!reason && (!raw.site || !raw.product || !positive(raw.count) || !needs || !Number.isInteger(raw.level))) reason = 'invalid';
    if (!reason && raw.kind === 'barter' && !needs.length) reason = 'empty';
    if (!reason && raw.kind === 'barter' && needs.every(r => money.has(r.item))) reason = 'money';
    if (!reason && raw.kind === 'barter' && needs.every(r => money.has(r.item) || r.item === gp)) reason = 'gp';
    if (!reason && (raw.preset || presets.has(raw.product) || needs.some(r => presets.has(r.item)))) reason = 'preset';
    if (reason) {
      excluded.push({ id: raw.id, site: raw.site, product: raw.product, reason });
      reasons[reason] = (reasons[reason] || 0) + 1;
    } else {
      included.push({ id:raw.id, site:raw.site, product:raw.product, count:raw.count,
        level:raw.level, task:raw.task, needs });
    }
  }
  return { total:rows.length, included, excluded, reasons };
}

function task(id, quests) {
  return !id ? null : Object.hasOwn(quests, id) ? id : uncertain;
}

function snapshotRows(market, mode, kind, quests) {
  const offers = market[kind + 's'].filter(r => r.mode === mode);
  // 上游把同一弹药包再展开为 “原记录 ID-子弹 ID”。保留注明发数的记录。
  const packs = new Set(offers.filter(r => kind === 'barter' && r.reward[0]?.count > 1 &&
    r.id.endsWith('-' + r.reward[0].item)).map(r => r.id.slice(0,-r.reward[0].item.length - 1)));
  return offers.map(r => ({
    kind, id:r.id, site:kind === 'barter' ? r.traderId : r.stationId,
    product:r.reward[0]?.item, count:r.reward[0]?.count, level:r.level,
    needs:r.require, task:task(r.taskUnlock, quests),
    skip:r.reward.length !== 1 ? 'compoundReward' : packs.has(r.id) ? 'expandedPack' : undefined,
  }));
}

function barterRows(site, assort, unlock, templates, quests) {
  const products = new Map(assort.items.map(i => [i._id, i._tpl]));
  const parents = new Set(assort.items.map(i => i.parentId));
  const rows = [];
  for (const [id, sets] of Object.entries(assort.barter_scheme)) {
    let product = products.get(id), count = 1;
    // StackObjectsCount 是整店库存。单一弹药包按模板还原成与市场相同的散弹数量。
    const slots = templates[product]?._props?.StackSlots || [];
    const ammo = slots[0]?._props?.filters?.flatMap(f => f.Filter || []);
    if (slots.length === 1 && slots[0]._name === 'cartridges' && ammo?.length === 1 && positive(slots[0]._max_count)) {
      count = slots[0]._max_count;
      product = ammo[0];
    }
    const other = ['started','fail','achievement'].some(key => unlock[key]?.[id]);
    for (const [index, requirements] of sets.entries()) {
      rows.push({ kind:'barter', id:id + '/' + index, site, product, count, preset:count === 1 && parents.has(id),
        level:assort.loyal_level_items[id], task:other ? uncertain : task(unlock.success?.[id], quests),
        needs:requirements.map(i => ({ item:i._tpl, count:i.count })) });
    }
  }
  return rows;
}

function craftRows(recipes, areas, templates, quests) {
  const facilities = new Map(areas.map(a => [a.type, a._id]));
  return recipes.map(r => {
    const req = r.requirements;
    const gates = req.filter(i => i.type === 'QuestComplete');
    const gate = gates.length === 1 && gates[0].questId ? task(gates[0].questId, quests)
      : gates.length || r.locked ? uncertain : null;
    const level = req.find(i => i.type === 'Area' && i.areaType === r.areaType)?.requiredLevel;
    const needs = req.filter(i => ['Item','Tool','Resource'].includes(i.type)).map(i => ({
      item:i.templateId, tool:i.type === 'Tool',
      count:i.type === 'Resource' ? i.resource / templates[i.templateId]?._props?.MaxResource : i.count ?? 1,
    }));
    return { kind:'craft', id:r._id, site:facilities.get(r.areaType), product:r.endProduct, count:r.count,
      level:level ?? 1, task:gate, needs };
  });
}

function group(rows) {
  const index = new Map();
  for (const r of rows) {
    const key = json([r.site, r.product]);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(r);
  }
  for (const rows of index.values()) rows.sort((a,b) => compare(a.id,b.id));
  return index;
}

// 先比较整组备选方案，避免同一商人同一产物的第二个方案覆盖第一个。
// 配方完全相同的重复行保留原始 ID，但只算一种取得方式。
function classify(a, b) {
  if (!a.length || !b.length) return { status:a.length ? 'marketOnly' : 'sptOnly' };
  const dimensions = ['needs','count','level'];
  const project = (rows, fields) => unique(rows.map(r => json(fields.map(f => r[f]))));
  const differs = fields => json(project(a, fields)) !== json(project(b, fields));
  if (differs(dimensions)) {
    const fields = dimensions.filter(f => differs([f]));
    return { status:'different', fields:fields.length ? fields : ['combination'] };
  }
  if (!differs([...dimensions, 'task']) && !a.some(r => r.task === uncertain)) return { status:'same' };
  for (const variant of project(a, dimensions)) {
    const tasks = rows => rows.filter(r => json(dimensions.map(f => r[f])) === variant).map(r => r.task);
    const x = tasks(a), y = tasks(b);
    if ([ [x,y], [y,x] ].some(([left,right]) => !right.includes(uncertain) &&
      left.some(v => v !== uncertain && !right.includes(v)))) return { status:'different', fields:['task'] };
  }
  return { status:'taskUnknown' };
}

function audit(snapshot, reference, names, sites, bases = {}) {
  const x = group(snapshot.included), y = group(reference.included);
  const blocked = data => new Set(data.excluded.filter(r => r.reason === 'preset')
    .map(r => json([r.site, bases[r.product] || r.product])));
  const excludedMarket = blocked(snapshot), excludedSpt = blocked(reference);
  const counts = { same:0, taskUnknown:0, different:0, marketOnly:0, sptOnly:0, incomparablePreset:0 };
  const groups = unique([...x.keys(), ...y.keys()]).map(key => {
    const [site, product] = JSON.parse(key);
    const market = x.get(key) || [], spt = y.get(key) || [];
    const comparison = (!market.length && excludedMarket.has(key)) || (!spt.length && excludedSpt.has(key))
      ? { status:'incomparablePreset' } : classify(market, spt);
    counts[comparison.status]++;
    return { site, siteName:sites.get(site), product, name:names.get(product), ...comparison, market, spt };
  });
  return { counts, total:groups.length, marketRows:snapshot.total, comparableRows:snapshot.included.length,
    exclusions:snapshot.reasons, excluded:snapshot.excluded, groups };
}

function example(g, names) {
  const format = rows => rows.map(r => {
    const needs = r.needs.map(i => (names.get(i.item) || i.item) + '×' + i.count + (i.tool ? '（工具）' : ''));
    return 'Lv' + r.level + ' ' + needs.join(' + ') + ' → ' + r.count + '件';
  }).join(' / ') || '无';
  return [g.siteName, g.name, g.status, '市场 ' + format(g.market), 'SPT ' + format(g.spt)].join(' | ');
}

function run() {
  const arg = (key, fallback) => path.resolve(process.argv.slice(2).find(s => s.startsWith('--'+key+'='))?.slice(key.length + 3) || fallback);
  const db = arg('database', path.join(root,'../SPT/SPT_Runtime/SPT_Data/database'));
  const refresh = arg('refreshed', path.join(process.env.TAKOV_USER_DATA || path.join(root,'SunMap_data'),'refreshed-data/market-dump.json'));
  const files = {};
  function read(file, label) {
    const bytes = fs.readFileSync(file);
    files[label] = createHash('sha256').update(bytes).digest('hex');
    return JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
  }
  const spt = file => read(path.join(db,file),'spt/'+file);
  const economy = read(path.join(root,'data/economy-dump.json'),'economy');
  const datasets = { bundled:read(path.join(root,'data/market-dump.json'),'bundled') };
  if (fs.existsSync(refresh) || process.argv.some(a=>a.startsWith('--refreshed='))) datasets.refreshed = read(refresh,'refreshed');
  const templates = spt('templates/items.json'), quests = spt('templates/quests.json');
  const bases = Object.fromEntries(Object.entries(spt('globals.json').ItemPresets)
    .map(([id,p]) => [id,p._items.find(i => i._id === p._parent)?._tpl]));
  const areas = [...spt('hideout/areas.json'), ...spt('hideout/customAreas.json')];
  const names = new Map(economy.items.map(i => [i.id, i.name]));
  const locale = spt('locales/global/ch.json');
  for (const id of Object.keys(templates)) if (!names.has(id)) names.set(id, locale[id + ' Name'] || templates[id]._name);
  const presets = new Set(economy.items.filter(i => i.types?.includes('preset')).map(i => i.id));
  const sites = new Map();
  for (const data of Object.values(datasets)) {
    for (const b of data.barters) sites.set(b.traderId,b.trader);
    for (const m of data.hideout.modules) sites.set(m.id,m.normalizedName);
  }
  const trades = [];
  for (const id of fs.readdirSync(path.join(db,'traders')).sort()) {
    const dir = 'traders/' + id + '/';
    if (!fs.existsSync(path.join(db,dir+'assort.json'))) continue;
    const unlock = fs.existsSync(path.join(db,dir+'questassort.json')) ? spt(dir+'questassort.json') : {};
    trades.push(...barterRows(id, spt(dir+'assort.json'), unlock, templates, quests));
  }
  const reference = { barter:prepare(trades, presets),
    craft:prepare(craftRows(spt('hideout/production.json').recipes,areas,templates,quests),presets) };
  const version = Object.keys(spt('../../SPT.Server.deps.json').libraries).find(k => k.startsWith('SPT.Server/'));
  const report = { schema:1, version, game:spt('../configs/core.json').compatibleTarkovVersion, files,
    notes:['按商人或设施与产物 ID 分组，比较完整备选材料、数量、工具、等级及可核实任务。',
      '任务 ? 代表缺失或无法映射。单份 SPT 静态清单按同一口径对照三个模式，不判断实时有效性。',
      '排除纯货币、纯 GP 币及预设。忽略工时、库存、限购、耐久、游戏版本与活动开放状态。'],
    reference:{}, datasets:{} };
  const examples = new Set(economy.items.filter(i => /SJ6|一罐酸黄瓜/.test(i.name)).map(i => i.id));
  for (const [kind,{total, included, reasons, excluded}] of Object.entries(reference)) {
    report.reference[kind] = { total, comparableRows:included.length, reasons, excluded };
    console.log('SPT',kind,total,included.length,json(reasons));
  }
  const relevant = new Set();
  for (const [source,data] of Object.entries(datasets)) {
    const result = report.datasets[source] = { fetchedAt:data.fetchedAt, modes:{} };
    for (const mode of modes) {
      const entries = result.modes[mode] = {};
      for (const [kind,ref] of Object.entries(reference)) {
        const rows = snapshotRows(data, mode, kind, quests);
        if (!rows.length) throw new Error(source+' '+mode+' 缺少 '+kind);
        const part = entries[kind] = audit(prepare(rows,presets), ref, names, sites, bases);
        part.examples = [];
        for (const [index,g] of part.groups.entries()) {
          relevant.add(g.product);
          const needs = [...g.market,...g.spt].flatMap(r => r.needs);
          for (const item of needs) relevant.add(item.item);
          if (examples.has(g.product) || needs.some(i => examples.has(i.item))) part.examples.push(index);
        }
        console.log(source,mode,kind,part.comparableRows+'/'+part.marketRows,json(part.counts));
      }
    }
  }
  report.names = Object.fromEntries([...relevant].sort().map(id => [id,names.get(id) ?? id]));
  for (const part of Object.values(report.datasets.bundled.modes.regular)) {
    for (const index of part.examples) console.log('bundled regular', example(part.groups[index], names));
  }
  const out = path.resolve(root,'output/value-work/audit-market-spt.json');
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.writeFileSync(out, json(report)+'\n');
  console.log(path.relative(root,out));
}

if (require.main === module) run();
module.exports = { materials, prepare, snapshotRows, barterRows, craftRows, classify, audit };
