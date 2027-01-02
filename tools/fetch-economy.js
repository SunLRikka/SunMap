#!/usr/bin/env node
/**
 * 经济数据快照（构建期跑一次，应用里完全离线）
 *
 * 数据源: json.tarkov.dev 的 {regular,pve,pvp-season}/{items,items_zh,traders,traders_zh}
 *   - items      物品 + 跳蚤/商人价格（三套模式各一份）
 *   - items_zh   中文名/短名/说明
 *   - traders(_zh) 商人昵称（sellFor 里只有商人 id）
 * 默认先读 build/upstream/<mode>-<name>.json 缓存（tools/fetch-upstream 下载），
 * 缓存没有再联网；--refresh 强制联网刷新缓存，--from-cache 仅离线重建。
 *
 * 输出: data/economy-dump.json
 *   { fetchedAt, source, attribution, modes, categories[], items[], ammo[], gear[], traders{} }
 *   items[].p = { regular: <price>, pve: <price>, pvps: <price> }
 *   （PVP = regular；PVPS = PVP 赛季，上游路径是 pvp-season，见 src/game-mode.js）
 *
 * 用法:
 *   node tools/fetch-economy.js [--refresh | --from-cache]
 */
const fs = require('fs');
const path = require('path');
const { MODES, UPSTREAM_MODE } = require('../src/game-mode');

const { syncWikiFlea } = require('../src/wiki-flea');
const REPO = path.join(__dirname, '..');
const BASE = 'https://json.tarkov.dev';
const CACHE = path.join(REPO, 'build', 'upstream');
const DATA = process.env.TARKOV_REFRESH_DIR || path.join(REPO, 'data');
const OUT = path.join(DATA, 'economy-dump.json');

const arg = (name, dflt) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}`));
  return a && a.includes('=') ? a.split('=')[1] : dflt;
};
const FROM_CACHE = process.argv.includes('--from-cache');
const REFRESH = !FROM_CACHE && process.argv.includes('--refresh');
const cachedTraderModes = new Set();
// 打包后 resources 目录不一定可写（主进程会传 TARKOV_NO_CACHE=1）：缓存只是省流量，
// 写不进去绝不能让抓取失败。
const NO_CACHE = process.env.TARKOV_NO_CACHE === '1';

/**
 * 原子写：应用现在每 10 分钟会在后台重跑本脚本，而资料库可能正好在读这个文件。
 * 直接 writeFileSync 有一瞬间文件是"写了一半"的，读到就 JSON 解析失败（页签显示数据缺失）。
 * 先写 .tmp 再 rename —— rename 在同一分区上是原子的，读到的永远是完整文件。
 */
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

const TRADER_ZH = {
  prapor: '俄商', therapist: '医生', fence: '商人', skier: '滑雪者', peacekeeper: '维和者',
  mechanic: '机械师', ragman: '拉格曼', jaeger: '猎人', lightkeeper: '灯塔商人',
  taran: '塔兰', 'radio-station': '无线电台', 'btr-driver': 'BTR 司机', ref: '竞技场裁判',
  'mr-kerman': '克尔曼', voevoda: '沃耶沃达', survivor: '幸存者',
};

// 只信上游实际返回的响应时间。离线重建沿用同一份原始数据记录的时间。
let economyFetchedAt = null;
async function get(mode, name) {
  const primary = mode === 'regular' && name === 'items';
  const file = path.join(CACHE, `${mode}-${name}.json`);
  if (!REFRESH && fs.existsSync(file) && fs.statSync(file).size > 1024) {
    const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (primary) economyFetchedAt = cached.sunmapFetchedAt || null;
    if (name === 'traders') cachedTraderModes.add(mode);
    return cached.data;
  }
  if (FROM_CACHE) throw new Error(`离线构建缺少有效缓存：${mode}-${name}.json`);
  // 内部模式键和上游路径名不是一回事：PVPS 在 json.tarkov.dev 上叫 pvp-season
  const upstream = UPSTREAM_MODE[mode] || mode;
  const url = `${BASE}/${upstream}/${name}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
  const text = await r.text();
  const parsed = JSON.parse(text);
  if (!parsed?.data) throw new Error(url + ' 缺少 data');
  if (primary) {
    const time = Date.parse(r.headers.get('date'));
    if (Number.isFinite(time)) economyFetchedAt = new Date(time).toISOString();
    parsed.sunmapFetchedAt = economyFetchedAt;
  }
  // 缓存写入失败（打包后 resources 只读）不能算抓取失败，否则永远拿不到新价
  if (!NO_CACHE) {
    try {
      fs.mkdirSync(CACHE, { recursive: true });
      writeAtomic(file, primary ? JSON.stringify(parsed) : text);
    } catch (e) { console.warn(`[warn] 缓存写入失败（忽略）：${e.message}`); }
  }
  console.log(`[fetch] ${mode}/${name} ${(text.length / 1048576).toFixed(1)} MB`);
  return parsed.data;
}

const pick = (o, keys) => {
  const out = {};
  for (const k of keys) if (o && o[k] != null) out[k] = o[k];
  return out;
};

// 1.4 刚开服时中文表仍返回英文。只翻译有明确赛季后缀的文件，保留原始英文名和物品 ID。
const season2Names = new Map([
  ['Briefcase with documents', '装有文件的公文包'], ['Financial documents', '财务文件'],
  ['Medical documents', '医疗文件'], ['Technical documentation', '技术文档'],
  ['PMC personnel files', 'PMC 人员档案'], ['Project documentation', '项目文件'],
  ['Blueprints and technical documentation', '蓝图与技术文件'], ['Test documentation', '测试文件'],
  ['User documentation', '用户文档'],
]);
function documentName(zh, en) {
  const match = /^(.*) \(Season 2\)$/i.exec(en || '');
  if (!match) return zh;
  const name = zh && zh !== en && /[\u4e00-\u9fff]/.test(zh) ? zh : season2Names.get(match[1]);
  if (!name) return zh;
  // 中文表后来补上了「（第 2 赛季）」。已有后缀和旧快照叠加的后缀都统一一次，保留原译名。
  const base = name.trimEnd().replace(/(?:\s*[（(]\s*(?:第\s*[二2]\s*赛季|赛季\s*2|Season\s+2)\s*[）)])+$/i, '');
  return /第\s*[二2]\s*赛季|赛季\s*2|Season\s+2/i.test(base) ? base : base + '（第二赛季）';
}

const AMMO_KEYS = ['caliber', 'damage', 'armorDamage', 'fragmentationChance', 'ricochetChance',
  'penetrationPower', 'penetrationPowerDeviation', 'accuracyModifier', 'recoilModifier',
  'initialSpeed', 'lightBleedModifier', 'heavyBleedModifier', 'stackMaxSize', 'tracer', 'tracerColor',
  'projectileCount', 'ammoType'];

const GEAR_KEYS = ['class', 'durability', 'material', 'zones', 'armorType', 'speedPenalty',
  'turnPenalty', 'ergoPenalty', 'blindnessProtection', 'blocksEarpiece', 'blocksEyewear',
  'blocksFaceCover', 'blocksHeadwear', 'defaultPreset'];

/**
 * 跳蚤价格。changeLast48hPercent 在 tarkov.dev 里**已经是百分数**（-0.96 = -0.96%，
 * 与 changeLast48h/价格 对得上），原样透传即可 —— 早期版本在这里多乘了一次 100，导致涨跌幅放大 100 倍。
 */
function priceOf(it) {
  if (!it) return null;
  const vendorOf = (s) => (s.vendor && (s.vendor.name || s.vendor.id)) || s.trader || null;
  return {
    base: it.basePrice ?? null,
    last: it.lastLowPrice ?? null,
    avg: it.avg24hPrice ?? null,
    low24: it.low24hPrice ?? null,
    high24: it.high24hPrice ?? null,
    ch48: it.changeLast48h ?? null,
    ch48p: it.changeLast48hPercent == null ? null : Math.round(it.changeLast48hPercent * 100) / 100, // tarkov.dev 这里**已经是百分数**（-0.96 = -0.96%），别再多乘 100
    offers: it.lastOfferCount ?? null,
    updated: it.updated ?? null,
    scan: it.lastScan ?? null,
    sell: (it.sellFor || it.sellToTrader || []).map((s) => ({ t: vendorOf(s), p: s.priceRUB ?? s.price ?? null })).filter((s) => s.t && s.p),
    buy: (it.buyFor || it.buyFromTrader || []).map((s) => ({
      t: s.vendor?.id || vendorOf(s), p: s.priceRUB ?? s.price ?? null,
      level: s.minTraderLevel ?? s.vendor?.minTraderLevel ?? null,
      taskUnlock: Object.hasOwn(s, 'taskUnlock') ? s.taskUnlock : s.vendor?.taskUnlock,
    })).filter((s) => s.t && s.p),
  };
}

(async () => {
  const [itemsR, itemsP, itemsS, zhR, enR, tradersR, tradersZh, tradersP, tradersS] = await Promise.all([
    get('regular', 'items'),
    get('pve', 'items'),
    // 赛季价：上游单独一份（pvp-season）。抓不到就退回 PVP 那套，别让整份快照失败
    get('pvps', 'items').catch((e) => {
      console.warn(`[warn] 赛季价抓取失败，PVPS 暂时按 PVP 显示：${e.message}`);
      return { items: {} };
    }),
    get('regular', 'items_zh'),
    get('regular', 'items_en').catch(() => ({})),
    get('regular', 'traders'),
    get('regular', 'traders_zh'),
    get('pve', 'traders').catch(() => null),
    get('pvps', 'traders').catch(() => null),
  ]);

  const listR = Object.values(itemsR.items || itemsR);
  const listP = Object.values(itemsP.items || itemsP);
  if (![listR, listP].every(list => list.length && list.every(item => item?.id))) {
    throw new Error('物品列表为空或损坏，保留上次快照');
  }
  const byP = new Map(listP.map((x) => [x.id, x]));
  const byS = new Map(Object.values(itemsS.items || itemsS).map((x) => [x.id, x]));
  const zh = zhR || {};
  const en = enR || {};
  // tarkov.dev 的 items 里 name/shortName 是 **i18n 键**（"<id> Name"），不是人名；
  // 没翻译到的物品会原样漏到界面上（"69bb3f… Name" 这种），所以两边都做一次兜底。
  const isKey = (s) => !s || /^[0-9a-f]{24} /.test(String(s));
  const zhName = (id) => zh[`${id} Name`] || null;
  const zhShort = (id) => zh[`${id} ShortName`] || null;
  const enName = (id) => en[`${id} Name`] || null;
  const enShort = (id) => en[`${id} ShortName`] || null;

  // 商人昵称
  if (process.env.TARKOV_TRADER_TIMES && REFRESH) {
    const modes = {};
    for (const [mode,source] of Object.entries({regular:tradersR,pve:tradersP,pvps:tradersS})) {
      modes[mode] = Object.values(source?.traders || source || {}).filter(t=>t?.id && t.resetTime)
        .map(({id,resetTime})=>({id,resetTime}));
    }
    try { writeAtomic(process.env.TARKOV_TRADER_TIMES,JSON.stringify({at:Date.now(),modes})); }
    catch (e) { console.warn('[traders] ' + e.message); }
  }
  const traders = {};
  for (const t of Object.values(tradersR.traders || tradersR)) {
    traders[t.id] = {
      slug: t.normalizedName || null,
      name: TRADER_ZH[t.normalizedName] || tradersZh[`${t.id} Nickname`] || t.normalizedName || t.id,
    };
  }

  // sellFor 只有一档。刷新时把各模式忠诚度对应的回收百分数一起带回，旧包仍可离线使用。
  for (const [mode, source] of Object.entries({ regular:tradersR, pve:tradersP, pvps:tradersS })) {
    for (const t of Object.values(source?.traders || source || {})) {
      if (!traders[t?.id] || !Array.isArray(t.levels)) continue;
      const rates = [1,2,3,4].map(level => t.levels.find(l => l?.level === level)?.payRate);
      if (rates.some(r => !(r > 0 && r <= 1) || Math.abs(r * 100 - Math.round(r * 100)) > 1e-6)) continue;
      // 旧缓存把同一档重复四次（如猎人全是 48%），会压过离线内置的分级比例。允许相邻等级同价。
      if (cachedTraderModes.has(mode) && rates.every(r => r === rates[0])) continue;
      (traders[t.id].payRates ||= {})[mode] = rates.map(r => Math.round(r * 100));
    }
  }

  // 分类（itemCategories 是"槽位/类型"树，handbookCategories 是图鉴分类）
  // itemCategories / handbookCategories 都是 { id: {...} } 对象
  const cats = new Map();
  const addCats = (obj, kind) => {
    for (const c of Object.values(obj || {})) {
      if (!c || !c.id) continue;
      const name = zh[`${c.id} Name`] || zh[c.name] || c.name || c.id;
      if (cats.has(c.id)) { if (kind === 'handbook') cats.get(c.id).handbook = true; continue; }
      cats.set(c.id, { id: c.id, name, parent: (c.parent && c.parent.id) || c.parent || null, kind, handbook: kind === 'handbook' });
    }
  };
  addCats(itemsR.itemCategories, 'item');
  addCats(itemsR.handbookCategories, 'handbook');

  const items = [];
  const ammo = [];
  const gear = [];
  const keys = [];
  for (const it of listR) {
    const other = byP.get(it.id) || {};
    const season = byS.get(it.id) || {};
    const types = it.types || [];
    const props = it.properties || {};
    const propsType = props.propertiesType || null;
    const original = isKey(it.name) ? enName(it.id) : it.name;
    const name = documentName(zhName(it.id), original) || original || it.id;
    const short = zhShort(it.id) || (isKey(it.shortName) ? enShort(it.id) : it.shortName) || null;
    const rec = {
      id: it.id,
      name,
      short,
      nameEn: original,
      shortEn: isKey(it.shortName) ? enShort(it.id) : it.shortName,
      w: it.width || 1,
      h: it.height || 1,
      weight: it.weight ?? null,
      bg: it.backgroundColor || null,
      types,
      cat: (it.categories && it.categories[0]) || null,
      cats: it.handbookCategories || [],
      propsType,
      wiki: it.wikiLink || null,
      minFlea: it.minLevelForFlea ?? null,
      icon: `${it.id}-icon.webp`,
      grid: `${it.id}-grid.webp`,
      // 赛季价整份没抓到（网络/上游抽风）时写 null 而不是"一整套 null 字段"：
      // priceRec 的 `item.p[mode] || item.p.regular` 才会退回 PVP，而不是满屏"无跳蚤价"
      p: { regular: priceOf(it), pve: priceOf(other), pvps: byS.size ? priceOf(season) : null },
    };
    if (propsType === 'ItemPropertiesPainkiller' && props.cures?.includes('Pain') && props.uses > 0 && props.painkillerDuration > 0) {
      rec.painkiller = { uses:props.uses, seconds:props.painkillerDuration, energy:props.energyImpact,
        water:props.hydrationImpact, delay:props.useTime };
    }
    items.push(rec);

    if (props.grids?.length && props.capacity > 0) {
      rec.storage = { capacity:props.capacity, grids:props.grids.map(g => [g.width, g.height]) };
    }
    if (propsType === 'ItemPropertiesAmmo') {
      ammo.push({ id: it.id, name, short, weight: it.weight ?? null, ...pick(props, AMMO_KEYS), p: rec.p });
    }
    if (propsType === 'ItemPropertiesKey') {
      keys.push({ id: it.id, name, short, uses: props.uses ?? null, weight: it.weight ?? null, p: rec.p });
    }
    if (['ItemPropertiesArmor', 'ItemPropertiesHelmet', 'ItemPropertiesChestRig', 'ItemPropertiesArmorAttachment', 'ItemPropertiesBackpack'].includes(propsType)) {
      gear.push({ id: it.id, name, short, propsType, types, weight:rec.weight, ...pick(props, GEAR_KEYS), p: rec.p });
    }
  }

  require('../renderer/common/ammo-pack-bases').applyAmmoPackBases(items);
  require('../src/econ-index').fillHandbookCategories(items, cats.values());

  // --wiki-mode=pve --wiki-ids=id1,id2 可定向刷新。离线构建不发额外请求。
  const ids = process.argv.includes('--background') || FROM_CACHE ? '' : arg('wiki-ids', '');
  let previous;
  try { previous = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  const updated = await syncWikiFlea(items, previous, {
    fetchedAt: economyFetchedAt,
    mode: ids ? arg('wiki-mode', 'regular') : null,
    ids: ids ? new Set(ids.split(',')) : null,
    // 只有源码维护命令能显式指定，打包版不依赖维护脚本。
    fetchPage: ids ? (url, opts) => require('./lib/wiki-fetch').wikiFetch(url, {
      headers: opts.headers, variant: arg('wiki-mode', 'regular'),
    }) : undefined,
  });
  console.log('[wiki] 中文 Wiki 跳蚤行情更新 ' + updated + ' 件');
  const payload = {
    fetchedAt: economyFetchedAt,
    source: 'json.tarkov.dev (tarkov.dev)',
    attribution: '跳蚤历史价格及报价数补充自中文 Wiki（www.eftarkov.com），物品与价格数据来自 tarkov.dev（https://tarkov.dev），游戏素材版权归 Battlestate Games 所有。',
    modes: MODES,
    traders,
    categories: [...cats.values()].sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh')),
    items,
    keys: keys.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh')),
    ammo: ammo.sort((a, b) => (b.penetrationPower || 0) - (a.penetrationPower || 0) || String(a.name).localeCompare(String(b.name), 'zh')),
    gear,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  writeAtomic(OUT, JSON.stringify(payload));

  // 轻量价格索引：主地图窗口只为了"任务要交的东西值多少钱"就要解析 8MB 太浪费，
  // 这里出一份只含价格的小文件（~0.3MB），渲染层按需加载。
  const idx = {};
  for (const it of items) {
    const trip = (q) => {
      if (!q) return [null, null, null];
      let trader = null;
      for (const s of q.sell || []) if (s.p != null && (trader == null || s.p > trader)) trader = s.p;
      return [q.last ?? null, q.avg ?? null, trader];
    };
    idx[it.id] = [...trip(it.p.regular), ...trip(it.p.pve), ...trip(it.p.pvps)];
  }
  const IDX = path.join(DATA, 'price-index.json');
  writeAtomic(IDX, JSON.stringify({
    fetchedAt: payload.fetchedAt,
    note: '物品 -> [pvp当前价, pvp24h均价, pvp最高商人收购, pve当前价, pve24h均价, pve最高商人收购, pvps当前价, pvps24h均价, pvps最高商人收购]',
    attribution: payload.attribution,
    data: idx,
  }));
  console.log(`[out] ${IDX} ${(fs.statSync(IDX).size / 1024).toFixed(0)} KB（${Object.keys(idx).length} 件）`);
  // 缺图不能使已经落盘的价格快照被报告为刷新失败。
  if (!FROM_CACHE) {
    try {
      const bundled = process.env.TARKOV_REFRESH_DIR ? await require('../src/refresh-data').readRefreshInput() : [];
      await require('./fetch-item-icons').syncItemIcons(items, {
        dir: path.join(DATA, 'item-icons'), bundled, background: process.argv.includes('--background'), upstream: listR,
      });
    } catch (error) { console.warn('[warn] 物品图标补拉失败：' + error.message); }
  }
  const withPrice = items.filter((i) => i.p.regular.last || i.p.regular.avg).length;
  console.log(`[out] ${OUT} ${(fs.statSync(OUT).size / 1048576).toFixed(2)} MB`);
  console.log(`[out] 物品 ${items.length}（有价 ${withPrice}）分类 ${payload.categories.length} 弹药 ${ammo.length} 防具 ${gear.length} 钥匙 ${keys.length}`);
  console.log(`[out] 上游 updated 示例: ${items[0] && items[0].p.regular.updated}`);
})();
