import { setupItemPresentation, showItemFootprint, fillLibraryStats } from './common/item-presentation.js';
import { itemArt } from './common/item-art.js';
setupItemPresentation((...args) => referenceViewer.open(...args));
import { taskWikiOptions, wikiButtonsHtml } from './common/wiki-links.js';
import { bindReferenceViewer, wireLightboxImage } from './common/phase6-map-ui.js';
import { bossDetailHtml, bossPortrait, libraryBossRows } from './common/boss-library.js';
import { mascotActive, traderPortraitUrl } from './common/mascot-portraits.js';
import { buildPovodyrReport } from './common/boss-supplement.js';
import { loadBossDetails } from './common/boss-wiki-details.js';
'use strict';

import { isEditableKeyEvent, wireLocalHotkeys } from './common/keyboard-input.js';
wireLocalHotkeys(window, key => window.api.localHotkey(key));
import { groupZones, zonesText, zonesTitle } from './common/gear-zones.js';
import { completeEquipment, loadContainerLayouts, showContainerLayout, weightText } from './common/container-space.js';

/* ===========================================================================
 * 塔科夫资料库（独立窗口）—— renderer/library.html 的脚本
 *
 * 为什么这么写：
 *  - 无框架、原生 DOM：和 renderer/map.js 一个路子，加一列只改一个数组，不用再学一层东西。
 *  - 数据全部 fetch('app://data/xxx.json')（主进程注册的 app:// 协议），运行时不联网；
 *    本文件里不允许出现任何外部网址的 fetch —— 外链一律交给 api.openExternal。
 *  - economy-dump.json 8MB 启动时只读一次并缓存在 state.data.economy；
 *    market / bosses 等页签第一次点开时懒加载，省首屏时间也省内存。
 *  - 任何数据文件缺失都只让"当前页签"显示中文占位，绝不让窗口白屏：
 *    render() 把每个页签的渲染都包在 try/catch 里。
 *  - 所有进入 innerHTML 的动态字符串必须过 escapeHtml（用全名而不是短别名，
 *    review 时一眼能看出哪里漏了转义）。
 * =========================================================================== */

import { foldText } from './common/search-fold.js';
import { ITEM_SEARCH_KEYS, queryTokens, matchText, matchFields } from './common/item-search.js';
import { chanceSpotsText } from './common/key-chance.js';
import './common/display-names.js';
import './common/story-items.js';
import './common/trader-level.js';
import { mountPlayerStatusEditor } from './common/player-status-editor.js';
import { skillInfo } from './common/skill-catalog.js';
import { matchSkills, skillListHtml, skillDetailHtml } from './common/skill-library.js';
import './common/flea-market.js';
import { priceAnalysis, chartHtml, comparisonRows } from './common/price-analysis.js';
import './common/trader-payout.js';
const { traderOffers } = globalThis.SunMapTraderPayout;
import { itemCategories, categoryTreeHtml, categorySubset, categoryView, restoreCategoryView,
  categoryDepth, categoryDepthHtml, categoryTable } from './common/item-categories.js';
import { priceReasonHtml, bindRecipeTrial, marketRecipeCard } from './common/price-reason.js';
import { refreshListPage, refreshDetailBody, preserveReport } from './common/library-refresh.js';
import { renderCarryOffers } from './common/carry-offers.js';
import { createLedger } from './common/market-insights-ui.js';
import './common/field-contract.js';
import './common/stock-progress.js';
const stockProgress = globalThis.SunMapStockProgress;
import './common/ammo-pack-bases.js';
import { mountLootSources } from './common/loot-sources.js';
import { containersAt, roomLootLines, roomLootNote } from './common/key-room-loot.js';
import './common/library-filters.js';
import './common/craft-favorites.js';
const { blockedOnFlea, fleaBuyLevel, hasFleaQuote, fleaDisplayPrice, fleaQuote, snapshotOffer, fleaDiscount, feeSourcesHtml, FLEA_MAX_DISCOUNT, fleaProfit, listingOutcome, bestFleaListing } = globalThis.AquaFleaMarket;
import { cashOfferSnapshotFor, offerMissingUnlocks, traderIdFor, unlockContext } from './common/offer-unlocks.js';
import { resaleOffers, filterResale } from './common/library-resale.js';
import { goalPlan, goalRecipes } from './common/hideout-goal.js';
import { recipeAccess } from './common/recipe-access.js';
import { christmasCraftHint, christmasTreeStationId, christmasGate, holidayIds } from './common/christmas-crafts.js';
import { RUB_ID, hideoutLevelPlan, materialFleaReason, aggregateCollection, collectionProgress, collectionCoverage,
  collectionAllocation, unfinishedLevels, remainingHideoutCost } from './common/library-collection.js';

import { createRitualUI } from './common/ritual-ui.js';
import { fleaSearchTerm, fleaCopyHint } from './common/flea-search.js';
import { stashMoney } from './common/stash-money.js';
import { mountHideoutGrid } from './common/hideout-grid.js';
import { bindNeedOwner, openSquadCarry } from './common/squad-needs.js';
import { createFacilityOwners, peerFacilities } from './common/peer-facilities.js';
import { bindAppearance } from './common/library-appearance.js';

const api = window.api;
const ledger = createLedger(async request => api.fieldNotes(request));
const { formatTraderLevel } = globalThis.AquaTraderLevel;
const $ = function (sel) { return document.querySelector(sel); };

/* ===========================================================================
 * 1. 转义 / 格式化
 * =========================================================================== */

// 与 map.js 的 escapeHtml 完全一致：只放行 < > & " 之外的字符
function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
    return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
  });
}

function toNum(n) {
  if (n == null || n === '') return null;
  const v = Number(n);
  return isFinite(v) ? v : null;
}

// 价格/数量统一千分位。数据里 null 极多（没成交的弹药、买不到的物品），
// 必须显示破折号而不是 "NaN" 或 "0 ₽"。
function num(n) {
  const v = toNum(n);
  return v == null ? '—' : Math.round(v).toLocaleString('en-US');
}
function rub(n) {
  const v = toNum(n);
  return v == null ? '—' : num(v) + '\u00a0₽';
}
// 跳蚤市场的"在卖几件"（上游 lastOfferCount，抓取时那一瞬间的挂单数）。
// 买不到的东西上游根本不给这个字段（任务锁定 / 只能以物易物）——
// 那就留破折号。**不要显示 0**：0 会被读成"有货但没人卖"，而真实含义是"跳蚤里买不到"。
// 也不能拿"最低价有没有"去反推：有些东西有价无市（价格是 24h 均价推的），反推会凭空造出数字。
function offersCell(n) {
  const v = toNum(n);
  if (v == null || v <= 0) return '<span class="cell-sub">—</span>';
  return '<span title="跳蚤市场当前在卖的挂单数（抓取时的快照）">' + num(v) + '</span>';
}

// noFlea 的物品 id 集合。**keys 数组里没有 types**（只有 id/name/short/uses/weight/p），
// 所以钥匙那边要回 items 里按同一个 id 查。缓存按 economy 对象引用判断，
// 数据换了一份（重新加载/换模式重取）就自动重建。
let noFleaCache = null;
function noFleaIdSet() {
  const econ = state.data && state.data.economy;
  if (!noFleaCache || noFleaCache.src !== econ) {
    const ids = new Set();
    for (const x of (econ && econ.items) || []) {
      if (blockedOnFlea(x)) ids.add(x.id);
    }
    noFleaCache = { src: econ, ids: ids };
  }
  return noFleaCache.ids;
}
// 禁售物品也可能残留报价数，物品限制与报价分开判断。
function cannotBuyOnFlea(item) {
  if (!item) return true;
  if (blockedOnFlea(item)) return true;
  return noFleaIdSet().has(item.id);
}
function fleaLevelText(item) {
  if (cannotBuyOnFlea(item)) return '不可交易';
  const level = fleaBuyLevel(item);
  return level == null ? '—' : 'Lv ' + level;
}
// 交换/制作里的 count 可能是小数（ref 的以物易物有 155.1 这种）
function countText(n) {
  const v = toNum(n);
  if (v == null) return '—';
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}
// 0~1 的比例 -> 整数百分比（刷新率、碎弹率、跳弹率）
function pctInt(x) {
  const v = toNum(x);
  return v == null ? '—' : Math.round(v * 100) + '%';
}
// 0~1 的比例 -> 一位小数百分比（惩罚类）
function pct1(x) {
  const v = toNum(x);
  return v == null ? '—' : (v * 100).toFixed(1) + '%';
}
// 小数修正值（弹药的精度/后座修正是 -0.1、0.28 这种，用整数 num() 会被抹成 0）
function dec2(x) {
  const v = toNum(x);
  return v == null ? '—' : v.toFixed(2);
}
// 跳蚤 48h 变化：ch48p 本身就是百分数（37.43 = +37.43%），原样用。
// 这里别乘/除 100：tools/fetch-economy.js 早期版本多乘过一次 100，
// 脚本已修正（见该文件 72~73 行注释），当前 economy-dump.json 是修正后重新生成的。
function ch48Percent(q) {
  if (!q || q.ch48p == null) return null;
  const v = Number(q.ch48p);
  return isFinite(v) ? v : null;
}
function changeHtml(q) {
  const p = ch48Percent(q);
  if (p == null) return '—';
  const cls = p > 0 ? 'up' : (p < 0 ? 'down' : '');
  const abs = q && q.ch48 != null ? '（' + (q.ch48 > 0 ? '+' : '') + num(q.ch48) + ' ₽）' : '';
  return '<span class="chg ' + cls + '">' + (p > 0 ? '+' : '') + p.toFixed(2) + '%</span>' + abs;
}
function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  const p = function (v) { return String(v).length < 2 ? '0' + v : String(v); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function fmtDuration(sec) {
  const s = toNum(sec);
  if (s == null || s <= 0) return '—';
  if (s < 3600) return Math.round(s / 60) + ' 分钟';
  return (s / 3600).toFixed(1) + ' 小时';
}
function debounce(fn, ms) {
  let t = 0;
  return function () {
    const args = arguments;
    clearTimeout(t);
    t = setTimeout(function () { fn.apply(null, args); }, ms);
  };
}
// 模式短标签：PVP / PVE / PVPS（PVP 赛季）。渲染层不能 require src/game-mode.js，
// 规则那边有一份权威版（src/game-mode.js），这里只做"键 -> 标签"。
function modeLabel(mode = state.mode) { return mode === 'pve' ? 'PVE' : mode === 'pvps' ? 'PVPS' : 'PVP'; }
// 新快照的制作和交换按三种模式区分，旧快照和 Boss 仍按两种模式查表。
function recipeMode(mode, table) { return mode === 'pvps' && !table?.some(r => r?.mode === 'pvps') ? 'regular' : mode; }
// 搜索一律走 foldText（见 renderer/common/search-fold.js）：括号/引号/全角/空格都统一，
// 所以搜 `3-[b-TG`、`hawk 火药`、`"hawk"火药` 都能命中带括号引号的物品名。
//
// 查询串按空格拆成**多个词**，每个词都必须出现（词序无关）—— 和 OCR 查价的口径一致。
// 只按整串连续匹配的话，从查价浮窗点「搜」带过来的 `RSP-30 反应式信号弹（红色）`
// 只能命中名字一模一样的那一条，词序或空格稍有不同就搜不到；拆成词之后稳得多。
/* ===========================================================================
 * 2. 常量表
 * =========================================================================== */

// 每组首项声明分组名。导航和跨页跳转继续使用同一份按显示顺序排列的注册表。
const TABS = [
  { id: 'items', label: '物品', dumps: ['economy'], ph: '搜索物品', group: '物品装备' },
  { id: 'ammo', label: '弹药', dumps: ['economy'], ph: '搜索弹药' },
  { id: 'gear', label: '防具', dumps: ['economy'], ph: '搜索防具、胸挂或背包' },
  { id: 'keys', label: '钥匙', dumps: ['economy'], ph: '搜索钥匙' },
  { id: 'collect', label: '收集', dumps: ['economy', 'market'], ph: '搜索物品', group: '基地' },
  { id: 'hideout', label: '藏身处', dumps: ['economy', 'market'], ph: '搜索设施' },
  { id: 'ritual', label: '仪式圈', dumps: ['economy'], ph: '搜索物品' },
  { id: 'craft', label: '制作', dumps: ['economy', 'market'], ph: '搜索配方', group: '制作交易' },
  { id: 'barter', label: '交换', dumps: ['economy', 'market'], ph: '搜索交换' },
  { id: 'resale', label: '倒卖', dumps: ['economy', 'market'], ph: '搜索物品、商人或兑换材料' },
  { id: 'ledger', label: '跳蚤账本', dumps: ['economy'], ph: '搜索成交记录或查询物品估价' },
  { id: 'player-status', label: '角色状态', dumps: [], ph: '此页无需搜索', group: '角色' },
  { id: 'skills', label: '技能', dumps: ['quests'], ph: '搜索技能、效果或提升方式' },
  { id: 'traits', label: '特质', dumps: ['traits'], ph: '搜索特质' },
  { id: 'boss', label: 'BOSS', dumps: ['bosses', 'economy'], ph: '搜索 BOSS', group: '地图资料' },
  { id: 'btr', label: 'BTR', dumps: ['btr'], ph: '搜索地图' },
  { id: 'source', label: '来源', dumps: ['economy'], ph: '无需搜索' },
];

const DUMPS = {
  // script = 缺数据时告诉用户跑哪条命令（tools/fetch-*.js，见 README"数据更新"一节）
  economy: { file: 'economy-dump.json', script: 'npm run fetch:economy' },
  market: { file: 'market-dump.json', script: 'npm run fetch:market' },
  marketBaseline: { file: 'market-baseline.json', script: 'node tools/build-market-baseline.js' },
  quests: { file: 'quests-dump.json', script: 'npm run fetch:quests' },
  cashUnlocks: { file: 'cash-offer-unlocks.json', script: 'node tools/fetch-cash-offer-unlocks.js' },
  bosses: { file: 'bosses-dump.json', script: 'npm run fetch:bosses' },
  btr: { file: 'btr-dump.json', script: 'npm run fetch:btr' },
  requirements: { file: 'requirements-dump.json', script: 'npm run fetch:requirements' },
  traits: { file: 'traits-dump.json', script: 'npm run fetch:traits' },
};


// 藏身处模块中文名：key 就是 dump 里的 normalizedName（dump 的 name 是 hideout_area_5_name 这种占位符）
// 注意：主进程里还有一份（src/hideout-names.js，OCR 浮窗的需求提示用）。
// 两边必须一致 —— test/hideout-names.test.js 会对着比，改一边忘了另一边会直接测试失败。
const HIDEOUT_NAMES = {
  stash: '仓库', security: '安保', illumination: '照明', 'shooting-range': '靶场', heating: '供暖',
  vents: '通风', 'nutrition-unit': '营养部', lavatory: '卫生间', 'rest-space': '休息区',
  medstation: '医疗站', generator: '发电机', workbench: '工作台', 'water-collector': '集水器',
  'intelligence-center': '情报中心', 'defective-wall': '易碎墙', gym: '健身区',
  'bitcoin-farm': '比特币矿场', 'booze-generator': '酿酒处', library: '图书馆',
  'solar-power': '太阳能', 'weapon-rack': '武器架', 'gear-rack': '装备架',
  'hall-of-fame': '荣耀展柜', 'air-filtering-unit': '空气过滤单元', 'scav-case': 'Scav宝箱',
  'cultist-circle': '仪式圈',
  'christmas-tree': '圣诞树',
};

// 口径：dump 里是 Caliber762x51 这种 graphql 枚举名，直接显示不好读
const CALIBER_ZH = {
  'Caliber127x99': '12.7×99', 'Caliber86x70': '8.6×70（.338 LM）', 'Caliber762x54R': '7.62×54R',
  'Caliber762x51': '7.62×51', 'Caliber545x39': '5.45×39', 'Caliber762x39': '7.62×39',
  'Caliber127x33': '12.7×33', 'Caliber556x45NATO': '5.56×45 NATO', 'Caliber93x64': '9.3×64',
  'Caliber9x39': '9×39', 'Caliber46x30': '4.6×30', 'Caliber58x42': '5.8×42', 'Caliber762x35': '7.62×35',
  'Caliber68x51': '6.8×51', 'Caliber127x55': '12.7×55', 'Caliber784x49': '7.84×49',
  'Caliber366TKM': '.366 TKM', 'Caliber23x75': '23×75', 'Caliber9x19PARA': '9×19 PARA',
  'Caliber1143x23ACP': '11.43×23 ACP', 'Caliber9x21': '9×21', 'Caliber12g': '12 号铅弹',
  'Caliber57x28': '5.7×28', 'Caliber762x25TT': '7.62×25 TT', 'Caliber9x33R': '9×33R',
  'Caliber20g': '20 号铅弹', 'Caliber9x18PM': '9×18 PM', 'Caliber40x46': '40×46',
  'Caliber20x1mm': '20×1mm', 'Caliber26x75': '26×75', 'Caliber40mmRU': '40mm RU',
};
function caliberLabel(c) {
  if (!c) return '—';
  return CALIBER_ZH[c] || String(c).replace(/^Caliber/, '');
}

// 防具类型：以 propsType 为准（types[] 里有些头盔没有 helmet 标记，靠它分不出来）
const GEAR_TYPES = [
  { key: 'helmet', label: '头盔', props: 'ItemPropertiesHelmet', type: 'helmet' },
  { key: 'armor', label: '防弹衣', props: 'ItemPropertiesArmor', type: 'armor' },
  { key: 'rig', label: '胸挂', props: 'ItemPropertiesChestRig', type: 'rig' },
  { key: 'backpack', label: '背包', props: 'ItemPropertiesBackpack', type: 'backpack' },
  { key: 'plate', label: '附加装甲', props: 'ItemPropertiesArmorAttachment', type: '' },
];
function gearTypeOf(g) {
  for (const t of GEAR_TYPES) if (t.props === g.propsType) return t;
  const types = g.types || [];
  for (const t of GEAR_TYPES) if (t.type && types.indexOf(t.type) >= 0) return t;
  return { key: 'other', label: '其他', props: '', type: '' };
}

const SOURCE_LINKS = [
  { label: 'tarkov.dev（数据源）', url: 'https://tarkov.dev' },
  { label: '逃离塔科夫中文 Wiki', url: 'https://www.eftarkov.com' },
  { label: 'Battlestate Games（版权方）', url: 'https://www.escapefromtarkov.com' },
];

const LS_MODE = 'tarkov-lib-mode';
const LS_FLEA_MATERIALS = 'sunmap.library.onlyFleaMaterials';
const LS_HIDE_DISTANT = 'sunmap.collect.hideDistant';
const LS_COLLECT = 'tarkov-lib-collect-overrides-v2';
const LS_TRAITS = 'tarkov-lib-traits-v1';
const PAGE_SIZE = 100;

/* ===========================================================================
 * 3. 全局状态与本地存储
 * =========================================================================== */

const state = {
  mode: 'pve',   // 和主进程的 DEFAULT_MODE 一致：拿不到主状态时先按 PVE 渲染，别闪一帧 PVP
  tab: 'items',
  q: '',
  skillQuery: '',
  sel: {},       // { 页签: 选中行 key }，切页签/切模式后据此恢复详情
  sorts: {},     // { 页签: { key, dir } }
  pages: {},     // { 页签: 页码 }
  filters: { category: '', caliber: '', gearType: '', station: '', trader: '' },
  data: {},      // 按需读取的快照，quests 只保留任务名和链接索引
  loadErr: {},   // 加载失败的 dump，避免每次渲染都重试同一个 404
  loading: {},   // 进行中的加载 Promise
  collection: null, // 主进程的当前模式、库存、设施等级和任务进度快照
  collectionEntries: new Map(),
  collectionDirty: true,
  facilityOwners: createFacilityOwners(),
  collectionBusy: false,
  collectionError: '',
  collect: {}, // 按模式保存手动覆盖，仅影响勾选状态
  gameMode: null,
  fleaLedger: globalThis.SunMapFieldDefaults.fleaLedger,
  priceReasons: globalThis.SunMapFieldDefaults.priceReasons,
  libraryLegacyRecipes: globalThis.SunMapFieldDefaults.libraryLegacyRecipes,
  progressKey: null,
  playerContexts: new Map(),
  offerContext: null,
  communityNames: true,
  onlyUnlocked: false,
  recipeAccess: 'all',
  traits: { selected: [], budget: 20 },   // 特质模拟器（选择 + 点数预算）
  btrSort: { key: 'spawnTime', dir: 'asc' }, // BTR 路线表排序（本地偏好，不落 localStorage）
  keyMaps: null, // { 钥匙id: [地图名] }：主进程从 maps-dump 的锁算出来的（搜索"海岸线"能筛出钥匙）
  keyExtraSeq: 0, // 钥匙详情的异步加载序号（切到别的钥匙时丢掉过期结果）
};

let renderSeq = 0;      // 渲染序号：异步加载期间用户又切了页签时，丢掉过期的那次渲染
let pendingGoto = null; // 主进程在窗口刚打开就发来的跳转请求，等 economy 到货再执行

function lsGet(key, dflt) {
  try {
    const v = localStorage.getItem(key);
    return v == null ? dflt : v;
  } catch (e) { return dflt; }
}
function lsSet(key, val) {
  try { localStorage.setItem(key, val); } catch (e) { /* 配额满/隐私模式：只是记不住，不影响用 */ }
}

function loadCollect() {
  try { state.collect = JSON.parse(lsGet(LS_COLLECT, '{}')) || {}; } catch (e) { state.collect = {}; }
}
function saveCollect() { lsSet(LS_COLLECT, JSON.stringify(state.collect)); }
function applyCollectionResets(epochs) {
  const key = LS_COLLECT + '-reset';
  const applied = JSON.parse(lsGet(key, '{}')) || {};
  let changed = false;
  for (const mode of ['regular', 'pve', 'pvps']) {
    if (!epochs?.[mode] || epochs[mode] === applied[mode]) continue;
    delete state.collect[mode];
    applied[mode] = epochs[mode];
    changed = true;
  }
  if (changed) {
    saveCollect();
    lsSet(key, JSON.stringify(applied));
  }
}
const OFFER_TABS = ['craft', 'barter', 'resale'];
const PRICE_TABS = ['items', 'ammo', 'gear', 'keys'];
let mountedPlayerEditor = null;

function collectionTab() { return state.tab === 'collect' || state.tab === 'hideout'; }
let filtersForMode;
const tabFilter = { items: 'category', ammo: 'caliber', gear: 'gearType', craft: 'station',
  barter: 'trader', hideout: 'hideoutStatus', skills: 'skillGroup' };
const resaleDefaults = {resaleTraders:'',resaleLevel:'',resaleKind:'',resaleHideDirect:false,resalePriced:false};
// 旧版只存这两个全局开关。没在当前模式改过时继承旧值，之后仅写回对应模式。
const legacyFleaMaterials = lsGet(LS_FLEA_MATERIALS, '0') === '1';
const legacyHideDistant = lsGet(LS_HIDE_DISTANT, '0') === '1';
let hideDistant = false;
function currentFilters() {
  return filtersForMode(collectionTab() ? state.collection.mode : state.mode);
}
function bypassLibraryFilters() {
  return state.searchAll && !!(state.tab === 'skills' ? state.skillQuery : state.q)?.trim();
}
function restoreLibraryFilters() {
  const { filters } = currentFilters();
  const bypass = state.temporaryFilter || bypassLibraryFilters();
  const field = tabFilter[state.tab];
  if (state.tab === 'resale') {
    for (const [key,value] of Object.entries(resaleDefaults)) state.filters[key] = bypass ? value : filters[key] ?? value;
  }
  if (['ammo','gear','keys'].includes(state.tab)) {
    const key = state.tab + 'Category';
    if (bypass || !filters[key]) delete state.filters[key];
    else state.filters[key] = filters[key];
  }
  if (field) {
    let value = bypass ? '' : filters[field] || '';
    // 快照变更可能下架口径、设施等选项。隐藏的无效条件不能继续把整张列表筛空。
    if (value && field === 'category' && value !== 'uncategorized' && !state.data.economy.categories?.some(c => c.handbook && c.id === value)) value = '';
    if (value && field === 'caliber' && !state.data.economy.ammo?.some(c => c.caliber === value)) value = '';
    if (value && (field === 'station' || field === 'trader')) {
      const entries = field === 'station' ? state.data.market.crafts : state.data.market.barters;
      const mode = recipeMode(state.mode, entries);
      if (!entries?.some(r => (!r.mode || r.mode === mode) && r[field + 'Id'] === value)) value = '';
    }
    state.filters[field] = value;
  }
  state.onlyUnlocked = bypass ? false : filters.onlyUnlocked ?? false;
  state.favoriteCrafts = filters.favoriteCrafts;
  state.favoriteCraftsOnly = !bypass && filters.favoriteCraftsOnly === true;
  if (bypass && ['craft','barter'].includes(state.tab)) { state.onlyUnlocked = false; state.recipeAccess = 'all'; return; }
  state.recipeAccess = filters.recipeAccess || ((filters.onlyFleaMaterials ?? legacyFleaMaterials) ? 'reachable' : 'all');
  hideDistant = !bypass && (filters.hideDistant ?? legacyHideDistant);
  state.collectUnfinished = !bypass && !!filters.collectUnfinished;
}
function changeLibraryFilter(key, value) {
  state.searchAll = false;
  state.temporaryFilter = false;
  currentFilters().saveFilters({ [key]: value });
  state.pages[state.tab] = 1;
  restoreLibraryFilters();
}
function collectionOverrides() {
  const mode = state.collection.mode;
  if (!state.collect[mode]) state.collect[mode] = {};
  return state.collect[mode];
}
function collectionLevels() { return state.collection.hideoutLevels?.[state.collection.mode] || {}; }

// 位置等高频 state 广播不触发资料库 IO；只有模式或任务完成进度改变才刷新。
const syncAppearance = bindAppearance(document.documentElement, $('#library-theme'), null, patch => api.setConfig(patch));
function collectionStateChanged(st) {
  if (st?.config) syncAppearance(st.config);
  if (typeof st?.config?.libraryLegacyRecipes === 'boolean' && state.libraryLegacyRecipes !== st.config.libraryLegacyRecipes) {
    state.libraryLegacyRecipes = st.config.libraryLegacyRecipes;
    if (['craft','barter','ledger'].includes(state.tab)) void render(true);
  }
  if (st?.config) {
    const refresh = ['hideoutCombineRub','hideoutTopThree'].some(k => typeof st.config[k] === 'boolean' && state[k] !== st.config[k]);
    for (const key of ['materialPopup','hideoutCombineRub','hideoutTopThree']) {
      if (typeof st.config[key] === 'boolean') state[key] = st.config[key];
    }
    if (refresh && state.tab === 'hideout' && state.collection) render(true);
  }
  if (typeof st?.config?.libraryWideDetail === 'boolean') {
    state.wideDetail = st.config.libraryWideDetail;
    paintListChoice();
  }
  if (typeof st?.config?.libraryWeekChart === 'boolean' && state.weekChart !== st.config.libraryWeekChart) {
    state.weekChart = st.config.libraryWeekChart;
    chartWindow = state.weekChart ? 168 : 24;
    selectChart($('#detail .market-card'));
  }
  const reasonsChanged = typeof st?.config?.priceReasons === 'boolean' && state.priceReasons !== st.config.priceReasons;
  if (reasonsChanged) {
    state.priceReasons = st.config.priceReasons;
    updatePriceReason();
  }
  if (st?.config && ((Object.hasOwn(st.config, 'logsPath') && state.ledgerLogs !== st.config.logsPath) ||
      (typeof st.config.fleaLedger === 'boolean' && state.fleaLedger !== st.config.fleaLedger))) {
    if (Object.hasOwn(st.config, 'logsPath')) state.ledgerLogs = st.config.logsPath;
    if (typeof st.config.fleaLedger === 'boolean') state.fleaLedger = st.config.fleaLedger;
    if (state.tab === 'ledger') document.querySelector('.ledger')?.remove();
    ledger.reset();
    if (state.tab === 'ledger') render();
  } else if (reasonsChanged && state.tab === 'ledger') render();
  let namesChanged = false;
  if (st?.config) {
    if (Object.hasOwn(st.config, 'nameSchemes')) {
      // IPC 每次都复制配置。按引用判断会在无关广播时重建物品页，丢掉挂价输入焦点。
      const names = globalThis.AquaDisplayNames;
      const key = names.activeNameSignature(st.config.nameSchemes);
      if (state.nameSchemeKey !== key) {
        state.nameSchemeKey = key;
        names.setNameScheme(st.config.nameSchemes);
        namesChanged = true;
      }
    }
    const active = mascotActive(st.config);
    document.body.classList.toggle('mascot-active', active);
    const enabled = active && st.config.mascotBoss === true;
    if (state.costumes !== enabled) {
      state.costumes = enabled;
      if (state.data && state.tab === 'boss') render();
    }
  }
  if (ritualUI.observe(st?.config) && state.tab === 'ritual') render();
  let changed = false;
  if (st?.gameMode && st.gameMode !== state.gameMode) {
    state.facilityOwners?.invalidate(true);
    state.gameMode = st.gameMode;
    changed = true;
  }
  if (st?.config?.quests) {
    const key = JSON.stringify(['regular', 'pve', 'pvps'].map(mode => [collectionProgress(st.config.quests, mode), st.config.quests.byMode?.[mode]?.checked]));
    if (key !== state.progressKey) {
      state.progressKey = key;
      changed = true;
    }
  }
  if (typeof st?.config?.communityNames === 'boolean' && st.config.communityNames !== state.communityNames) {
    state.communityNames = st.config.communityNames;
    changed = true;
    if (!collectionTab() && state.tab !== 'player-status' && !OFFER_TABS.includes(state.tab) && !PRICE_TABS.includes(state.tab)) render();
  }
  if (changed || namesChanged) invalidateCollection();
  if (namesChanged && state.tab === 'boss') render();
}
function invalidateCollection(playerStatusMode) {
  state.collectionDirty = true;
  state.playerContexts.clear();
  if (mountedPlayerEditor && mountedPlayerEditor.mode === playerStatusMode) mountedPlayerEditor = null;
  // 选行直接画详情，不会再取角色等级。缓存作废时把当前报价和后续选行共用的进度一起刷新。
  if (collectionTab() || ((PRICE_TABS.includes(state.tab) || OFFER_TABS.includes(state.tab)) && state.data.economy)) renderKeepCollectionScroll();
  else if (state.tab === 'ledger' && (!playerStatusMode || playerStatusMode === state.mode)) {
    if (playerStatusMode) void ledger.refreshStanding($('#list-host'), state.mode);
    if (state.priceReasons) void ledger.refreshReason($('#list-host'), { mode: state.mode, escapeHtml, priceContext: priceReasonContext(state.mode) });
  } else if (OFFER_TABS.includes(state.tab) || state.tab === 'skills' || (state.tab === 'player-status' && state.mode === playerStatusMode)) render();
}
function renderKeepCollectionScroll(localEdit = false) {
  const tab = state.tab;
  const scroll = $('#list-host').querySelector('.table-wrap');
  const detail = $('#detail .detail-body');
  const top = scroll?.scrollTop || 0, left = scroll?.scrollLeft || 0, detailTop = detail?.scrollTop || 0;
  // 收藏、勾选只改本地行。外部库存和角色变化则要重取「获取渠道」的解锁和缺口。
  render(localEdit).then(function () {
    if (tab !== state.tab) return;
    const next = $('#list-host').querySelector('.table-wrap');
    if (next) { next.scrollTop = top; next.scrollLeft = left; }
    const body = $('#detail .detail-body');
    if (body) body.scrollTop = detailTop;
  });
}
function collectionTools(tab, text) {
  const label = tab === 'stash' ? '仓库截图识别' : '藏身处截图识别';
  return '<div class="hideout-summary collection-tools"><span>' + text + '</span>' +
    '<button class="recognition-entry" type="button" data-act="collection-shot" data-tab="' + tab + '">' + label + '</button>' +
    '<span class="collection-status" role="status">' + escapeHtml(state.collectionError) + '</span></div>';
}
async function collectionAction(action) {
  if (state.collectionBusy || !state.collection || state.collectionDirty) return;
  state.collectionBusy = true;
  state.collectionError = '';
  for (const el of document.querySelectorAll('[data-act="collection-adjust"], .library-facilities button, [data-act="collection-shot"]')) el.disabled = true;
  try { await action(state.collection.mode); }
  catch (err) { state.collectionError = '更新失败，请重试。'; console.warn('[资料库] 收集状态更新失败', err); }
  finally {
    state.collectionBusy = false;
    invalidateCollection();
  }
}

function loadTraitsState() {
  try {
    const raw = JSON.parse(lsGet(LS_TRAITS, '{}')) || {};
    state.traits.selected = Array.isArray(raw.selected)
      ? raw.selected.filter(function (x) { return typeof x === 'string'; })
      : [];
    const b = toNum(raw.budget);
    state.traits.budget = b == null ? 20 : Math.max(0, Math.round(b));
  } catch (e) {
    state.traits.selected = [];
    state.traits.budget = 20;
  }
}
function saveTraitsState() { lsSet(LS_TRAITS, JSON.stringify(state.traits)); }

/* ===========================================================================
 * 4. 数据加载与索引
 * =========================================================================== */

async function ensureDump(key, refresh = false) {
  if (state.data[key] && !refresh) return state.data[key];
  if (state.loadErr[key]) return null;
  if (!state.loading[key]) {
    // 刷新期间可能还在读取上一版。旧请求的结果、报错和 finally 都不能覆盖新请求。
    const request = Promise.resolve().then(async function () {
      const meta = DUMPS[key];
      try {
        const res = await fetch('app://data/' + meta.file);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const dump = await res.json();
        if (state.loading[key] !== request) return;
        if (key === 'economy') {
          storyItemsPromise ||= globalThis.SunMapStoryItems.loadStoryItems(async file => (await fetch('app://data/' + file)).json());
          const [items, layouts] = await Promise.all([storyItemsPromise, loadContainerLayouts()]);
          if (state.loading[key] !== request) return;
          storyItems = items;
          // 只扩充物品页的候选集，避免无行情的剧情物品混入仪式圈、配方和仓库估价。
          for (const item of storyItems.values()) {
            item.search = (item.taskOnly ? '任务物品 ' : '') + (item.storyUses.length ? '剧情所需 ' : '') +
              item.storyUses.map(use => use.name + ' ' + use.title).join(' ');
          }
          globalThis.SunMapAmmoPacks.applyAmmoPackBases(dump.items);
          econIndex = indexEconomy(dump);
          completeEquipment(dump, econIndex, layouts);
          storyExtras = [...storyItems.values()].filter(it => !econIndex.has(it.id));
        }
        // 解锁条件和收集详情只用任务名和链接，不必常驻目标、前置和整份任务物品表。
        state.data[key] = key === 'quests'
          ? new Map((dump.tasks || []).map(({ id, name, nameEn, wiki, trader, prestigeStage, wikiBrief }) => [id, {
            id, name, nameEn, wiki,
            ...(trader && { trader }),
            ...(prestigeStage && { prestigeStage }),
            ...(wikiBrief && { wikiBrief: { original: wikiBrief.original, provisional: wikiBrief.provisional } }),
          }]))
          : dump;
      } catch (e) {
        if (state.loading[key] !== request) return;
        // 只记警告 + 占位，不抛：某个数据缺失不应该让整个资料库不可用
        console.warn('[资料库] 数据缺失 ' + meta.file, e);
        if (refresh && state.data[key]) return;
        state.loadErr[key] = e;
        state.data[key] = null;
      } finally {
        if (state.loading[key] === request) state.loading[key] = null;
      }
    });
    state.loading[key] = request;
  }
  await state.loading[key];
  return state.data[key] || null;
}

let econIndex = null;
let storyItemsPromise, storyItems = new Map(), storyExtras = [];

function indexEconomy(dump) {
  const byId = new Map(dump.items.map(item => [item.id, item]));
  // fetch-economy 生成时共用同一份报价，JSON 往返后变成了多份。兼容旧快照中单独的报价。
  for (const group of [dump.ammo, dump.gear, dump.keys]) {
    for (const row of group || []) {
      const item = byId.get(row.id);
      if (Number.isFinite(item?.weight)) row.weight = item.weight;
      const price = item?.p;
      if (price && row.p && JSON.stringify(price) === JSON.stringify(row.p)) row.p = price;
    }
  }
  return byId;
}
// 后台刷新期间继续用上一轮已解析数据。切换页签、滚动或输入不会把列表换成加载占位。
let reloadSequence = 0;
function invalidatePriceDumps() {
  const seq = ++reloadSequence;
  const market = state.data.market || state.loading.market;
  state.loading.economy = state.loading.market = null;
  state.loadErr.economy = null;
  state.loadErr.market = null;
  noFleaCache = null;
  if (!econIndex) {
    listPages.clear();
    state.data.economy = state.data.market = null;
    return render();
  }
  return Promise.all([ensureDump('economy', true), market && ensureDump('market', true)]).then(() => {
    if (seq !== reloadSequence) return;
    noFleaCache = null;
    for (const id of listPages.keys()) if (id !== state.tab) listPages.delete(id);
    paintDataTime();
    ritualUI.pricesChanged();
    if (PRICE_TABS.includes(state.tab) || OFFER_TABS.includes(state.tab) || collectionTab()) return render(true);
    if (state.tab === 'source' || state.tab === 'ledger') return render(true);
  });
}

function itemById(id) {
  if (!state.data.economy) return null;
  return econIndex.get(id) || storyItems.get(id) || null;
}

function priceRec(item, mode) {
  if (!item || !item.p) return null;
  return item.p[mode] || (mode === 'pvps' ? null : item.p.regular) || null;
}
function currentFleaPrice(item, mode, average = false) {
  const record = item.p?.[mode];
  if (cannotBuyOnFlea(item) || !hasFleaQuote(record)) return null;
  if (average && Number.isSafeInteger(record.avg) && record.avg > 0) return record.avg;
  return fleaDisplayPrice(record);
}
// 统一"用哪个价"：当前最低价 -> 24h 均价 -> 基准价。所有成本/利润都走这里，
// 免得各页签各写一套导致同一件物品在不同页签价格不一致。
function fleaPrice(item, mode) {
  if (item && item.id === RUB_ID) return 1;
  const q = priceRec(item, mode);
  if (!q) return 0;
  if (q.last != null) return q.last;
  if (q.avg != null) return q.avg;
  if (q.base != null) return q.base;
  return 0;
}
function priceById(id, mode) {
  if (id === RUB_ID) return 1;
  return fleaPrice(itemById(id), mode);
}
function bestSell(item, mode) {
  return sellOffers(item.p?.[mode], mode)[0] || null;
}
const traderSlugsById = new Map(Object.entries(globalThis.AquaPlayerState.TRADER_IDS).map(([slug, id]) => [id, slug]));
function traderName(value) {
  const id = traderIdFor(value);
  const entry = state.data.economy?.traders?.[id];
  const slug = entry?.slug || traderSlugsById.get(id);
  // Older snapshots use community names in `name` even before the toggle existed.
  const upstreamName = entry?.nameEn || slug || String(value ?? '');
  const fallback = state.communityNames ? entry?.name || upstreamName : upstreamName;
  return globalThis.AquaDisplayNames.traderName(id, fallback, state.communityNames);
}

/* ===========================================================================
 * 5. 详情面板（物品/弹药/防具/钥匙/藏身处共用）
 * =========================================================================== */

let referenceViewer;
function paintListChoice() {
  if (materialPreview) return;
  const panel = $('#detail'), btn = panel.querySelector('[data-act="toggle-list"]');
  if (!btn) return;
  const wide = state.wideDetail !== false;
  panel.classList.toggle('wide-item', wide);
  btn.setAttribute('aria-expanded', String(!wide));
  btn.textContent = wide ? '展开列表' : '收起列表';
}
let detailMarkup, materialPreview, materialReturn;
function openMaterialDetail(id) {
  if (!itemById(id)) return;
  if (state.materialPopup !== false) return showMaterialPreview(id);
  openLibraryItem(id);
}
function openLibraryItem(id) {
  if (!id || (state.data.economy && !itemById(id))) return;
  if (materialPreview) {
    showItemDetail(id);
    $('#detail [data-act="toggle-list"]')?.remove();
    $('#detail .detail-close')?.focus();
    return;
  }
  // 一条配方可能连续查看几件材料。只保留第一次离开时的页面，关闭最后一件就回到原行。
  if (!materialReturn && state.tab !== 'items') {
    const host = $('#list-host'), panel = $('#detail');
    const positions = [...host.querySelectorAll('.table-wrap,.ledger,.ledger-table,.legacy-recipes ol,.library-facilities')]
      .map(node=>[node,node.scrollLeft,node.scrollTop]);
    materialReturn = { tab:state.tab, mode:state.mode, q:state.q, skillQuery:state.skillQuery,
      searchAll:state.searchAll, query:state.returnQuery, temporary:state.temporaryFilter,
      selected:state.sel[state.tab], number:state.pages[state.tab], focus:document.activeElement,
      nodes:[...host.childNodes], positions, hostTop:host.scrollTop,
      top:panel.querySelector('.detail-body')?.scrollTop || 0, body:[...panel.childNodes],
      markup:detailMarkup, page:listPages.get(state.tab), economy:state.data.economy, context:state.playerContexts.get(state.mode),
      legacy:state.libraryLegacyRecipes };
    const back = $('#material-back');
    back.textContent = '‹ 返回' + TABS.find(t=>t.id===state.tab).label;
    back.hidden = false;
  }
  onGoto({tab:'items', id, mode:collectionTab() ? state.collection.mode : state.mode}, true);
}
function returnToMaterials() {
  const saved = materialReturn;
  if (!saved) return;
  materialReturn = null;
  $('#material-back').hidden = true;
  ++renderSeq;
  pendingGoto = null;
  Object.assign(state, {tab:saved.tab,mode:saved.mode,q:saved.q,skillQuery:saved.skillQuery,searchAll:saved.searchAll,
    returnQuery:saved.query,temporaryFilter:saved.temporary,pendingRowId:null,priceReportTarget:null});
  state.sel[saved.tab] = saved.selected;
  state.pages[saved.tab] = saved.number;
  $('#q').value = saved.tab === 'skills' ? saved.skillQuery : saved.q;
  $('#library-search-all').checked = !!saved.searchAll;
  $('#list-host').replaceChildren(...saved.nodes);
  if (saved.page) listPages.set(saved.tab,saved.page);
  const panel = $('#detail');
  panel.replaceChildren(...saved.body);
  panel.classList.toggle('hidden',!saved.body.length);
  detailMarkup = saved.markup;
  paintTabs(); paintMode(); paintListChoice(); restoreLibraryFilters();
  $('#q').placeholder = TABS.find(t=>t.id===saved.tab).ph;
  for (const [node,left,top] of saved.positions) { node.scrollTop = top; node.scrollLeft = left; }
  $('#list-host').scrollTop = saved.hostTop;
  const body = $('#detail .detail-body');
  if (body) body.scrollTop = saved.top;
  if (saved.focus?.isConnected) saved.focus.focus({preventScroll:true});
  if (saved.tab === 'hideout' || (collectionTab() && state.collectionDirty) || state.data.economy !== saved.economy ||
      saved.context !== state.playerContexts.get(saved.mode) || saved.legacy !== state.libraryLegacyRecipes) render(true);
}
function closeLibraryDetail() {
  if (materialReturn && !materialPreview) return returnToMaterials();
  hideDetail();
}
function showMaterialPreview(id) {
  if (materialPreview) return;
  ++renderSeq;
  const panel = $('#detail'), dialog = document.createElement('dialog');
  dialog.className = 'material-preview';
  dialog.setAttribute('aria-label','物品详情');
  const placeholder = panel.cloneNode(false);
  placeholder.removeAttribute('id');
  const saved = materialPreview = {panel,dialog,placeholder,mode:state.mode,markup:detailMarkup,
    report:state.priceReportTarget,focus:document.activeElement,top:panel.querySelector('.detail-body')?.scrollTop || 0};
  panel.replaceWith(placeholder);
  placeholder.append(...panel.childNodes);
  document.body.append(dialog);
  dialog.append(panel);
  dialog.addEventListener('cancel', e=>{ e.preventDefault(); closeMaterialPreview(); });
  dialog.addEventListener('click', e=>{ if (e.target===dialog) closeMaterialPreview(); });
  state.mode = state.collection.mode;
  state.priceReportTarget = null;
  dialog.showModal();
  try { showItemDetail(id); }
  catch (err) { closeMaterialPreview(); throw err; }
  panel.classList.add('wide-item');
  panel.querySelector('[data-act="toggle-list"]')?.remove();
  panel.querySelector('.detail-close')?.focus();
}
function closeMaterialPreview() {
  const saved = materialPreview;
  if (!saved) return;
  materialPreview = null;
  const { panel,dialog,placeholder } = saved;
  dialog.close();
  panel.replaceChildren(...placeholder.childNodes);
  panel.className = placeholder.className;
  placeholder.replaceWith(panel);
  dialog.remove();
  state.mode = saved.mode;
  state.priceReportTarget = saved.report;
  detailMarkup = saved.markup;
  paintListChoice();
  const body = panel.querySelector('.detail-body');
  if (body) body.scrollTop = saved.top;
  if (saved.focus?.isConnected) saved.focus.focus({preventScroll:true});
  if (saved.dirty) void render(true);
}
function showDetail(html) {
  const d = $('#detail');
  const key = [state.tab, state.mode, state.sel[state.tab]].join(':');
  const body = d.querySelector('.detail-body');
  if (refreshingPrices && body && detailMarkup?.key === key) {
    const changed = detailMarkup.html !== html;
    if (changed) {
      const fee = body.querySelector('.market-fee');
      refreshDetailBody(body, html);
      const next = body.querySelector('.market-fee');
      if (next && next === fee) next.dispatchEvent(new Event('input'));
      else wireFeeCalculator(next);
      detailMarkup.html = html;
    }
    updatePriceReason(true, changed);
    return;
  }
  detailMarkup = {key, html};
  const previous = d.querySelector('.market-fee');
  const previousItem = d.querySelector('[data-price-item]')?.dataset;
  const wide = state.wideDetail !== false;
  d.classList.toggle('wide-item', wide);
  d.classList.remove('hidden');
  d.innerHTML = '<div class="detail-head"><span>详情</span>' +
    '<button type="button" data-act="fold-detail">全部折叠</button>' +
    '<button type="button" data-act="detail-top">回到顶部</button>' +
    '<button type="button" data-act="toggle-list" aria-controls="list-pane" aria-expanded="'+!wide+'">' +
    (wide ? '展开列表' : '收起列表') + '</button>' +
    '<button type="button" class="detail-close" data-act="close-detail" title="收起详情（Esc）">×</button></div>' +
    '<div class="detail-body">' + html + '</div>';
  // 真正的滚动容器是刚重建的 .detail-body。给外壳写 scrollTop 会强制整张表同步排版。
  wireImages(d);
  for (const img of d.querySelectorAll('.detail-title img.boss-hero')) {
    wireLightboxImage(img, (...args) => referenceViewer.open(...args),
      img.closest('.detail-title').querySelector('.detail-name')?.textContent || '物品大图');
  }
  updatePriceReason();
  const box = d.querySelector('.market-fee');
  const item = d.querySelector('[data-price-item]')?.dataset;
  // 角色进度广播不应清掉正在试算的挂价。切物品或切市场时则从新报价开始。
  if (box && previous && item?.priceItem === previousItem?.priceItem && item?.mode === previousItem?.mode) {
    for (const selector of ['[data-fee-price]', '[data-fee-discount]']) {
      const before = previous.querySelector(selector);
      if (before.value !== before.defaultValue) box.querySelector(selector).value = before.value;
    }
    box.open = previous.open;
  }
  wireFeeCalculator(box);
}
let priceReasonSeq = 0;
const priceReports = new WeakMap();
function priceReasonContext(mode) {
  return {
    item: id => itemById(id)?.name,
    image: id => {
      const item = itemById(id);
      return itemImageUrl(item?.icon) || itemImageUrl(item?.grid);
    },
    portrait: (id,kind) => {
      if (kind === 'craft') {
        const station = hideoutModules().find(m=>m.id === id);
        return station && facilityIconUrl(station);
      }
      return traderPortraitUrl(state.data.economy?.traders?.[id]?.slug || traderSlugsById.get(id));
    },
    recipe: entry => {
      const list = state.data.market?.[entry.kind === 'craft' ? 'crafts' : 'barters'];
      const scope = recipeMode(mode,list);
      const recipe = entry.recipeId && list?.find(r=>r.id === entry.recipeId && r.mode === scope);
      if (!recipe) return null;
      const tree = christmasTreeStationId(state.data.market,mode);
      const hint = tree && recipe.stationId === tree ? christmasCraftHint(recipe,mode,state.playerContexts.get(mode)) : '';
      const label = (entry.kind === 'craft' ? stationLabel(recipe.stationId) : traderName(recipe.traderId)) +
        (recipe.level ? ' ' + recipe.level + ' 级' : '');
      const unlock = tree && recipe.stationId === tree ? christmasGate(recipe,mode).taskUnlock : recipe.taskUnlock;
      const taskIds = [...new Set([unlock].flat().filter(Boolean))];
      return {...recipeSummary(recipe,null,false), hint, label, taskIds};
    },
    task: id => state.data.quests?.get(id)?.name || Object.keys(holidayIds).find(name=>holidayIds[name]===id),
    taskIds: name => [...(state.data.quests?.values() || [])].filter(t=>t.name===name).map(t=>t.id),
  };
}

async function saveStablePremium(form, reset = false) {
  const mode = form.dataset.mode;
  if (mode !== state.mode || !['regular','pve'].includes(mode) || form.dataset.busy) return;
  const input = form.querySelector('input');
  if (!reset && !input.reportValidity()) return;
  const stablePremium = reset ? 0 : input.valueAsNumber;
  const output = form.querySelector('output');
  form.dataset.busy = 'true';
  try {
    const saved = await api.setConfig({libraryFilters:{[mode]:{stablePremium}}});
    if (saved?.libraryFilters?.[mode]?.stablePremium !== stablePremium) throw Error('未保存');
    if (mode !== state.mode || !form.isConnected) return;
    input.value = String(stablePremium);
    output.textContent = '已应用';
    await updatePriceReason(true,true);
    if (mode === state.mode && state.tab === 'ledger' && state.priceReasons) {
      await ledger.refreshReason($('#list-host'), {mode,escapeHtml,priceContext:priceReasonContext(mode)});
    }
  } catch {
    output.textContent = '请核对涨幅并重试';
  } finally {
    delete form.dataset.busy;
  }
}

async function updatePriceReason(preserve = false, redrawChart = false) {
  const seq = ++priceReasonSeq;
  const host = $('#detail [data-price-item]');
  if (!host) return;
  if (!preserve || !state.priceReasons) {
    priceReports.delete(host);
    host.replaceChildren();
  }
  const { mode, priceItem: itemId } = host.dataset;
  const economy = state.data.economy;
  const target = state.priceReportTarget;
  if (target && (!state.priceReasons || target.id !== itemId || target.mode !== mode)) state.priceReportTarget = null;
  if (!itemId || !economy || mode !== state.mode) return;
  const card = host.closest?.('.market-card');
  const chart = card?.querySelector('[data-chart]') && itemById(itemId);
  const current = () => seq === priceReasonSeq && host.isConnected && mode === state.mode && economy === state.data.economy;
  try {
    // 本地历史随行情独立显示。关闭价格说明时保留扫描点，移除模型给出的参考线。
    const [result] = await Promise.all([
      state.priceReasons && api.priceInsight({ mode, itemId }),
      chart && !state.data.marketBaseline && ensureDump('marketBaseline'),
    ]);
    if (!current()) return;
    const previous = priceReports.get(host);
    const mid = result?.report?.stable?.mid;
    if (chart && (!preserve || redrawChart || previous?.mid !== mid)) drawEstimate(card, chart, mid);
    if (!state.priceReasons) return;
    if ((result?.report?.paths?.length || result?.report?.brief?.direct?.length) && !state.data.quests) await ensureDump('quests');
    if ((result?.report?.paths?.length || result?.report?.evidence?.some(e=>e.kind)) && !state.data.market && host.isConnected && seq === priceReasonSeq) {
      await ensureDump('market');
    }
    // 键盘连选、切模式、刷新快照以及关闭后重开说明，都可能先于上一条请求返回。
    if (!current()) return;
    const html = priceReasonHtml(result, escapeHtml, true, priceReasonContext(mode));
    const signature = html + JSON.stringify(result?.report?.routes || []);
    if (preserve && !target && previous?.signature === signature && previous.mid === mid) return;
    const restore = preserve && host.firstElementChild ? preserveReport(host, previous?.routes) : null;
    host.innerHTML = html;
    priceReports.set(host, {signature, mid, routes:result?.report?.routes});
    if (result?.report?.routes?.length) bindRecipeTrial(host, result.report.routes, escapeHtml);
    restore?.();
    // 从物品页直接查看报告时可能尚未加载任务索引，展开后才补齐按钮名。
    if (!state.data.quests && result?.report?.evidence?.some(e => e.taskIds?.length)) {
      const panel = host.querySelector('.price-reason');
      panel?.addEventListener('toggle', async () => {
        if (!panel.open) return;
        await ensureDump('quests');
        if (!panel.isConnected || mode !== state.mode) return;
        for (const button of panel.querySelectorAll('.price-evidence [data-kind="task"]')) {
          const task = state.data.quests?.get(button.dataset.id);
          if (task) button.textContent = globalThis.AquaDisplayNames.taskName(task) + ' ↗';
        }
      }, { once: true });
    }
    // 资料库首次启动和切模式都可能重画详情。只让本次 F3 跳转在最终报告挂载后定位一次。
    if (target && target === state.priceReportTarget) {
      state.priceReportTarget = null;
      const panel = host.querySelector('.price-reason');
      if (panel) panel.open = true;
      else host.textContent = '暂时没有可显示的价格报告。';
      (panel || host).scrollIntoView({ block: 'start', inline: 'nearest' });
    }
  } catch (error) {
    if (chart && current()) drawEstimate(card, chart);
    console.warn('[资料库] 价格说明不可用', error);
  }
}
function hideDetail() {
  if (materialPreview) return closeMaterialPreview();
  state.priceReportTarget = null;
  const d = $('#detail');
  d.classList.add('hidden');
  d.innerHTML = '';
  $('#list-host tr.selected')?.classList.remove('selected');
  $('#list-host .sk-card[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
  state.sel[state.tab] = null;
}
// 大图缺失时退回图标，两者都缺失才用占位图。这里用 addEventListener 而不是 <img onerror>，
// 因为 CSP 的 script-src 不含 'unsafe-inline'，内联事件处理器会被直接拦掉。
function wireImages(root) {
  for (const img of root.querySelectorAll('img')) {
    if (img.dataset.wired) continue;
    img.dataset.wired = '1';
    img.addEventListener('error', () => fallbackImage(img));
    if (img.complete && img.naturalWidth === 0) fallbackImage(img);
  }
}
function fallbackImage(img) {
  if (img.dataset.fallback) {
    img.src = img.dataset.fallback;
    if (img.dataset.last) {
      img.dataset.fallback = img.dataset.last;
      delete img.dataset.last;
    } else delete img.dataset.fallback;
    return;
  }
  if (img.classList?.contains('trait-icon')) {
    // 没有匹配 ID 的特质不借用其他图标。保留点数和冲突提示，后续补图无需改特质快照。
    const note = document.createElement('span');
    note.className = 'trait-tag';
    note.textContent = '图标待补';
    img.replaceWith(note);
    return;
  }
  if (img.getAttribute('src') !== LIBRARY_PLACEHOLDER) img.src = LIBRARY_PLACEHOLDER;
}
// 详情和账本的任务用料路径都在首轮 wireImages 后才异步插入。部分物品只有本地大图。
function fallbackPathImage(event) {
  const img = event.target;
  if (img.tagName !== 'IMG' || img.dataset.wired) return;
  const step = img.closest('.price-chain .price-item');
  if (!step) return;
  const item = itemById(step.dataset.id);
  const grid = itemImageUrl(item?.grid);
  if (grid && grid !== img.src && img.src === itemImageUrl(item?.icon)) img.dataset.fallback = grid;
  fallbackImage(img);
}
function statGrid(pairs) {
  let html = '<div class="stat-grid">';
  for (const p of pairs) {
    html += '<div class="stat"><span class="stat-k">' + escapeHtml(p[0]) + '</span><span class="stat-v">' + p[1] + '</span></div>';
  }
  return html + '</div>';
}
function intelligenceLevel() {
  const levels = state.playerContexts.get(state.mode)?.hideoutLevels || {};
  return Number(levels['intelligence-center'] ?? levels['5d484fdf654e7600691aadf8']) || 0;
}

function hideoutManagementLevel() {
  return state.playerContexts.get(state.mode)?.playerStatus?.skills?.HideoutManagement?.level;
}

function playerFleaDiscount(intelligence) {
  return fleaDiscount(intelligence, hideoutManagementLevel());
}

function feeLossLabel(outcome) {
  return outcome?.net < 0 ? '按最低价成交仍亏 ' + rub(-outcome.net) : '';
}

function feeCalculatorHtml(base, last, withAmmo) {
  const level = intelligenceLevel();
  const peak = fleaProfit(base, null, level, hideoutManagementLevel());
  if (!peak) return '';
  const { extra } = playerFleaDiscount(level);
  const current = listingOutcome(base, last, level, extra);
  const loss = '<span class="fee-loss">' + feeLossLabel(current) + '</span>';
  return '<details class="market-fee" data-base="' + base + '">' +
    '<summary>手续费试算' + loss + '</summary>' + feeSourcesHtml(level, hideoutManagementLevel()) +
    (withAmmo ? '<div class="detail-note">含弹计费基价 ' + rub(base) + '</div>' : '') +
    '<div class="fee-inputs">' +
    '<label>单件挂价（₽）<input data-fee-price type="number" min="1" step="1" required placeholder="输入挂价" value="' +
    (current?.price ?? '') + '"></label>' +
    '<label>试算总减免（%）<input data-fee-discount type="number" min="0" max="' + FLEA_MAX_DISCOUNT + '" step="any" value="' + peak.discount + '"></label></div>' +
    '<div data-fee-result role="status"></div>' +
    '<div class="fee-ceiling"><div><b>单件理论最高到手</b><strong>' + rub(peak.net) + '</strong></div>' +
    '<div><span>对应挂价 ' + rub(peak.price) + '</span><span>手续费 ' + rub(peak.fee) + '（减免 ' + peak.discount + '%）</span></div>' +
    '<small>假设单件按此价成交，未计成本和流拍损失。</small></div>' +
    '<button type="button" data-fee-best>填入净到手最高的挂价</button></details>';
}

// 手动调整只影响试算，保留角色实际减免来源。
function wireFeeCalculator(box) {
  if (!box) return;
  const price = box.querySelector('[data-fee-price]');
  const discount = box.querySelector('[data-fee-discount]');
  const loss = box.querySelector('summary .fee-loss');
  const output = box.querySelector('[data-fee-result]');
  const fill = box.querySelector('[data-fee-best]');
  function update(useBest = false) {
    const base = Number(box.dataset.base);
    const reduction = discount.valueAsNumber / 100;
    loss.textContent = feeLossLabel(listingOutcome(base, Number(price.defaultValue), 0, reduction));
    const best = bestFleaListing(base, 0, reduction);
    const ceiling = box.querySelector('.fee-ceiling');
    if (ceiling) ceiling.hidden = discount.valueAsNumber !== Number(discount.defaultValue);
    fill.disabled = !best;
    if (!best) {
      output.textContent = '请填写 0 至 ' + FLEA_MAX_DISCOUNT + ' 之间的减免百分比。';
      return;
    }
    if (useBest) price.value = String(best.price);
    const trial = listingOutcome(base, price.valueAsNumber, 0, reduction);
    const result = trial ? '<div class="fee-totals"><span>手续费<strong>' + rub(trial.fee) +
      '</strong></span><span' + (trial.net < 0 ? ' class="fee-loss"' : '') + '>成交到手<strong>' + rub(trial.net) +
      '</strong></span></div>' + (trial.net < 0 ? '<div class="fee-loss">手续费高于挂价，成交也会亏损。</div>' : '')
      : '请输入有效的正整数挂价。';
    output.innerHTML = result + (discount.valueAsNumber === Number(discount.defaultValue) ? '' :
      '<div class="fee-peak">按试算减免，挂 ' + rub(best.price) + ' 时最高到手 ' + rub(best.net) + '</div>');
  }
  box.addEventListener('toggle', () => { if (box.open) update(); });
  box.addEventListener('input', () => update());
  fill.addEventListener('click', () => update(true));
  if (discount.value !== discount.defaultValue || box.open) update();
}

function sellOffers(quote, mode) {
  return traderOffers(quote, state.playerContexts.get(mode)?.playerStatus, mode, state.data?.economy?.traders);
}

function sellLabel(offer) {
  return escapeHtml(traderName(offer.t));
}

function sellCell(row) {
  return row.seller ? rub(row.best) + '<span class="cell-sub">' + sellLabel(row.seller) + '</span>' : '—';
}

function sellTableHtml(item) {
  const q = item.p?.[state.mode] || {};
  const { level, extra } = playerFleaDiscount(intelligenceLevel());
  // 赛季市场以欧元成交，详情中的卢布估值不能当成玩家的实际挂价。
  const fee = state.mode === 'pvps' || cannotBuyOnFlea(item) || !hasFleaQuote(q) ? null :
    listingOutcome(q.feeBase ?? q.base, q.last, level, extra)?.fee ?? null;
  const sell = sellOffers(q, state.mode);
  const rows = comparisonRows({ ...q, sell }, fee);
  if (!rows.length) return '<div class="detail-note">没有可比较的收购价。</div>';
  return '<div class="sell-bars">' + rows.map(row =>
    '<div class="sell-row' + (row.best ? ' best' : '') + '"><span>' +
    (row.flea ? '跳蚤净卖价' : sellLabel(sell.find(s => s?.t === row.trader))) +
    '</span><span class="sell-track"><i style="width:' + row.percent + '%"></i></span><b>' +
    rub(row.value) + '</b></div>').join('') +
    (fee == null ? '' : '<div class="detail-note">按当前最低价估算，已扣手续费 ' + rub(fee) +
      (level >= 3 ? '（含<button type="button" class="requirement-link" data-act="open-unlock" data-kind="station" data-module="intelligence-center">情报中心</button>' +
        (extra ? '与<button type="button" class="requirement-link" data-act="skill" data-skill-id="HideoutManagement">藏身处管理</button>' : '') + '折扣）' : '') + '</div>') + '</div>';
}
const LIBRARY_PLACEHOLDER = 'app://renderer/common/item-placeholder.svg';

function libraryIconHtml(src, cls = '', fallback = '', last = '', short = '', artId = '') {
  return '<img class="thumb ' + cls + '" loading="lazy" decoding="async" alt="" src="' + escapeHtml(src || LIBRARY_PLACEHOLDER) + '"' +
    (fallback ? ' data-fallback="' + escapeHtml(fallback) + '"' : '') + (last ? ' data-last="' + escapeHtml(last) + '"' : '') +
    (artId ? ' data-art-id="' + escapeHtml(artId) + '"' : '') +
    (short ? ' data-item-short="' + escapeHtml(short) + '"' : '') + ' />';
}

function itemImageUrl(file) {
  return /^[\w.-]+$/.test(file || '') ? 'app://data/item-icons/' + file : '';
}
function itemIconHtml(it, cls) {
  const item = it?.id && (!it.icon || (cls === 'big' && !it.grid)) ? itemById(it.id) : it;
  const icon = itemImageUrl(it?.icon || item?.icon);
  const grid = itemImageUrl(it?.grid || item?.grid);
  const { sources:[src,fallback,last] } = itemArt(it?.id, cls === 'big' ? item || {} : {}, grid, icon);
  const image = libraryIconHtml(src, cls, fallback, last, item?.short || item?.name, it?.id);
  if (cls !== 'big' || !it?.id) return image;
  // 角标和价格刷新都可能替换图片节点，放大入口保留在外层按钮。
  return '<button type="button" class="item-zoom" data-act="item-zoom" title="放大查看物品图" aria-label="放大查看 '+
    escapeHtml(it.name || item?.name || '物品')+'">'+image+'</button>';
}

function storyBadge(id) {
  const item = storyItems.get(id);
  if (item?.storyUses?.length) return ' <span class="tag story-badge">剧情所需</span>';
  return item?.taskOnly && !econIndex?.has(id) ? ' <span class="tag story-badge">任务物品</span>' : '';
}
function storyDetails(id) {
  const uses = storyItems.get(id)?.storyUses;
  if (!uses?.length) return '';
  return '<h4>剧情所需</h4>' + uses.map(use => {
    const chapter = [use.name, !use.pages.includes(0) ? '分支' : '', ...use.maps].filter(Boolean).join(' · ');
    return '<div class="story-use"><button type="button" class="requirement-link" data-act="map-detail" data-kind="story" data-id="' +
      escapeHtml(use.key) + '" title="查看剧情步骤"><b>' + escapeHtml(chapter) + '</b></button>' +
      (use.count ? ' × ' + escapeHtml(String(use.count)) : '') + '<div>' + escapeHtml(use.title) + '</div></div>';
  }).join('');
}
function itemNameHtml(item, name, short) {
  const icon = itemIconHtml(item);
  // 弹药、防具和钥匙的行选择本身打开该类专属详情。
  const image = item?.id && !PRICE_TABS.includes(state.tab)
    ? '<button type="button" class="item-open" data-item-detail="'+escapeHtml(item.id)+'" title="查看物品详情">'+icon+'</button>' : icon;
  return '<span class="library-item">' + image + '<span><span class="cell-name" data-item-copy="'+escapeHtml(name)+'">' +
    escapeHtml(name) + '</span>' + storyBadge(item?.id) +
    (short ? '<span class="cell-sub" data-item-copy="'+escapeHtml(name)+'">' + escapeHtml(short) + '</span>' : '') + '</span></span>';
}
let chartWindow = 168;
function selectChart(card) {
  if (!card) return;
  for (const choice of card.querySelectorAll('[data-period]')) choice.setAttribute('aria-pressed', String(+choice.dataset.period === chartWindow));
  for (const panel of card.querySelectorAll('[data-chart]')) panel.hidden = +panel.dataset.chart !== chartWindow;
}
const drawnCharts = new WeakMap();
function marketChart(item, record, hours, estimate) {
  const context = { item, mode:state.mode, economy:state.data?.economy, baseline:state.data?.marketBaseline };
  return chartHtml(priceAnalysis(record, hours, context), rub, estimate);
}
function drawEstimate(card, item, estimate) {
  const record = item.p?.[state.mode];
  const q = { ...record, sell:sellOffers(record,state.mode) };
  for (const panel of card.querySelectorAll('[data-chart]')) {
    const html = marketChart(item, q, Number(panel.dataset.chart), estimate);
    if (drawnCharts.get(panel) === html) continue;
    panel.innerHTML = html;
    drawnCharts.set(panel, html);
  }
}
function fleaBlockHtml(item) {
  const record = item.p?.[state.mode];
  const q = { ...record, ...fleaQuote(record, { withCaution: true }), sell: sellOffers(record, state.mode) };
  const reason = '<div data-price-item="' + escapeHtml(item.id) + '" data-mode="' + escapeHtml(state.mode) + '"></div>';
  if (cannotBuyOnFlea(item)) {
    const best = comparisonRows(q, null)[0];
    return '<section class="market-card market-blocked"><div class="market-recovery"><strong>不可在跳蚤上架</strong>' +
      (best ? '<span>商人最高回收 <b>' + rub(best.value) + '</b> · ' + sellLabel(q.sell.find(s=>s.t === best.trader)) + '</span>'
        : '<span>暂无商人回收报价</span>') + (q.base ? '<span>基准价 ' + rub(q.base) + '</span>' : '') +
      '</div>' + reason + '</section>';
  }
  const last = hasFleaQuote(record) && Number.isSafeInteger(q.last) && q.last > 0 ? q.last : null;
  const quote = q.offers === 0 ? '暂无挂单' : rub(last);
  const hint = q.quoteCaution ? ' title="' + escapeHtml(q.quoteCaution) + '"' : '';
  let html = '<section class="market-card"><div class="market-price"><span>当前最低价<b' + hint + '>' + quote +
    '</b></span><span>48h 变化<b>' + changeHtml(q) + '</b></span></div>' + reason;
  const feeBase = q.feeBase ?? q.base;
  if (state.mode !== 'pvps' && (q.currency == null || q.currency === 'RUB') && Number.isSafeInteger(feeBase) && feeBase > 0) {
    html += feeCalculatorHtml(feeBase, last, feeBase !== q.base);
  }
  html += '<div class="market-windows">' + [24,168].map(h =>
    '<button type="button" data-period="' + h + '" aria-pressed="' + (chartWindow === h) + '">' +
    (h === 24 ? '24h' : '7d') + '</button>').join('') + '</div>';
  for (const h of [24,168]) html += '<div data-chart="' + h + '"' + (chartWindow === h ? '' : ' hidden') + '>' +
    marketChart(item, {...q, last}, h) + '</div>';
  html += '<div class="market-facts">' + [
    ['基准价', rub(q.base)], ['在卖（挂单数）', num(q.offers)],
    ['参考买价', rub(q.referenceBuy)], ['参考卖价', rub(q.referenceSell)],
    ['24h 均价', rub(q.avg)], ['24h 最低 / 最高', rub(q.low24) + ' / ' + rub(q.high24)],
  ].map(([label,value]) => '<div><span>' + label + '</span><strong>' + value + '</strong></div>').join('') +
    '</div></section>';
  return html + '<button type="button" data-act="ledger-item" data-id="' + escapeHtml(item.id) + '">成交与估价</button>';
}

$('#detail').addEventListener('click', event => {
  const button = event.target.closest('[data-period]');
  if (!button) return;
  chartWindow = +button.dataset.period;
  selectChart(button.closest('.market-card'));
});

/* ===========================================================================
 * 6. 通用表格：排序 + 分页 + 选行
 * =========================================================================== */

/**
 * 中文排序比较器。
 *
 * 每次按键都要对上千行排序，`String#localeCompare(…, 'zh-Hans-CN')` 每次调用都会
 * 现场建一个 Collator（实测比复用实例慢 5~10 倍）。排序 5000 行大约 6 万次比较，
 * 这一项就能差出一百多毫秒 —— 用户点名要优化的第 11 条。
 */
const ZH_COLLATOR = new Intl.Collator('zh-Hans-CN');

function sortRows(rows, sort, columns) {
  if (!sort || !sort.key) return rows.slice();
  const col = columns.flatMap(c => c.sorts || [c]).find(c => c.key === sort.key);
  const value = col && col.value ? col.value : function (r) { return r[sort.key]; };
  const dir = sort.dir === 'asc' ? 1 : -1;
  return rows.slice().sort(function (a, b) {
    let va = value(a);
    let vb = value(b);
    const na = va == null || va === '';
    const nb = vb == null || vb === '';
    if (na && nb) return 0;
    if (na) return 1;   // 缺值永远沉底，正序倒序都一样（否则升序时一排破折号会顶到最前）
    if (nb) return -1;
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    va = String(va);
    vb = String(vb);
    return ZH_COLLATOR.compare(va, vb) * dir;
  });
}

const tableFolds = new Map();
function tableDepth(tab) { return categoryDepth(localStorage.getItem('library.' + tab + '.depth'),0); }
function tableHtml(cfg, slice) {
  const sort = state.sorts[cfg.tabId] || {};
  let head = '<thead><tr>';
  for (const c of cfg.columns) {
    const selected = c.sorts?.find(o => o.key === sort.key);
    const metric = selected || c.sorts?.[0] || c;
    const active = sort.key === metric.key;
    const arrow = active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '';
    const clickable = c.sortable !== false;
    let cls = c.align === 'num' ? 'num' : '';
    if (clickable) cls += (cls ? ' ' : '') + 'sortable';
    if (active) cls += (cls ? ' ' : '') + 'active';
    head += '<th class="' + cls + '"' +
      (clickable ? ' data-sort="' + escapeHtml(metric.key) + '" data-dir="' + escapeHtml(metric.sortDir || 'desc') + '"' : '') +
      (active ? ' aria-sort="' + (sort.dir === 'asc' ? 'ascending' : 'descending') + '"' : '') +
      (c.width ? ' style="width:' + escapeHtml(c.width) + '"' : '') +
      (c.title ? ' title="' + escapeHtml(c.title) + '"' : '') + '>' +
      (c.sorts ? '<div class="column-sort">' + escapeHtml(c.label) + sortPicker([c],sort,c) + '</div>'
        : escapeHtml(c.label) + arrow) + '</th>';
  }
  head += '</tr></thead>';

  let body = '<tbody>';
  if (!slice.length) {
    body += '<tr class="empty-row"><td colspan="' + cfg.columns.length + '">' + escapeHtml(cfg.emptyText || '没有匹配的数据。') + '</td></tr>';
  } else {
    for (let i = 0; i < slice.length; i++) {
      const r = slice[i];
      const isSel = cfg.selectedKey != null && cfg.keyOf(r) === cfg.selectedKey;
      let hidden = false;
      const path = cfg.groups?.[i] || [];
      for (const [level,group] of path.entries()) {
        const expanded = !cfg.folded.has(group.id);
        if (cfg.groups[i-1]?.[level] !== group) {
          body += '<tr class="category-heading" data-level="'+level+'"'+(hidden?' hidden':'')+'><td colspan="'+cfg.columns.length+'">'+
            '<button type="button" data-fold-category="'+escapeHtml(group.id)+'" aria-expanded="'+expanded+'">'+
            escapeHtml(group.name)+' · '+group.count+'</button></td></tr>';
        }
        if (!expanded) hidden = true;
      }
      body += '<tr tabindex="0"' + (isSel ? ' class="selected"' : '') + (hidden?' hidden':'') +
        (path.length?' data-category-level="'+path.length+'"':'') + ' data-idx="' + i + '">';
      for (const c of cfg.columns) body += '<td class="' + (c.align === 'num' ? 'num' : '') + '">' + c.cell(r) + '</td>';
      body += '</tr>';
    }
  }
  body += '</tbody>';
  return '<table class="lib-table' + (['craft','barter'].includes(cfg.tabId) ? ' recipe-board' : cfg.tabId==='resale' ? ' resale-board' : '') + '">' + head + body + '</table>';
}

function pagerHtml(page, pages, total) {
  let html = '<div class="pager">';
  if (pages > 1) html += '<button type="button" data-page="prev"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>';
  html += '<span class="page-info">第 ' + page + ' / ' + pages + ' 页 · 共 ' + num(total) + ' 条</span>';
  if (pages > 1) html += '<button type="button" data-page="next"' + (page >= pages ? ' disabled' : '') + '>下一页</button>';
  return html + '</div>';
}

function selectHtml(id, options, value, allLabel) {
  let html = '<select id="' + escapeHtml(id) + '"><option value="">' + escapeHtml(allLabel) + '</option>';
  for (const o of options) {
    html += '<option value="' + escapeHtml(o.value) + '"' + (o.value === value ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>';
  }
  return html + '</select>';
}

function setListSort(tabId, key, dir) {
  const focus = document.activeElement?.closest('.sort-picker') ? document.activeElement.id : '';
  state.sorts[tabId] = { key, dir };
  state.pages[tabId] = 1;
  render().then(() => {
    if (focus && state.tab === tabId && document.activeElement === document.body) document.getElementById(focus)?.focus();
  });
}

function onSortClick(tabId, key, defaultDir) {
  const cur = state.sorts[tabId];
  const dir = cur?.key === key ? (cur.dir === 'desc' ? 'asc' : 'desc') : defaultDir || 'desc';
  setListSort(tabId,key,dir);
}

// 每个行情页只保留最近一页的列表节点。切走后节点脱离文档，返回时复用事件绑定；
// 详情、报价说明和钥匙用途仍按当前选中项重新取，避免把旧异步结果带回来。
const listPages = new Map();
let refreshingPrices = false;
function listInputs(tab) {
  const { data, mode, q, filters, pages, sorts } = state;
  const sort = sorts[tab];
  const inputs = [data.economy, mode, q, pages[tab], sort?.key, sort?.dir, state.communityNames, state.nameSchemeKey];
  if (PRICE_TABS.includes(tab)) inputs.push(state.playerContexts.get(mode)?.playerStatus?.traders,tableDepth(tab));
  if (tab === 'items') inputs.push(filters.category);
  if (['ammo','gear','keys'].includes(tab)) inputs.push(filters[tab + 'Category']);
  if (tab === 'ammo') inputs.push(filters.caliber);
  if (tab === 'gear') inputs.push(filters.gearType);
  if (tab === 'keys') inputs.push(state.keyMaps);
  if (tab === 'craft') inputs.push(state.favoriteCrafts, state.favoriteCraftsOnly);
  if (tab === 'resale') inputs.push(filters.resaleTraders,filters.resaleKind,filters.resaleLevel,filters.resaleHideDirect,filters.resalePriced);
  if (tab === 'craft' || tab === 'barter') inputs.push(state.libraryLegacyRecipes);
  if (OFFER_TABS.includes(tab)) inputs.push(data.market, data.quests, data.cashUnlocks,
    state.playerContexts.get(mode), state.onlyUnlocked, state.recipeAccess, filters.station, filters.trader);
  return inputs;
}

function restoreList(tab) {
  if (tab === 'hideout' || tab === 'collect') return false;
  const page = listPages.get(tab);
  if (!page || !listInputs(tab).every((value, i) => value === page.inputs[i])) return false;
  if (state.pendingRowId && (!page.ids.includes(state.pendingRowId) || tableFolds.get(tab)?.size)) return false;
  const host = $('#list-host');
  if (host.firstChild !== page.nodes[0]) host.replaceChildren(...page.nodes);
  host.querySelector('tr.selected')?.classList.remove('selected');
  const id = state.sel[tab];
  if (id && PRICE_TABS.includes(tab)) {
    const i = page.ids.indexOf(id);
    if (i >= 0) host.querySelector('tr[data-idx="' + i + '"]')?.classList.add('selected');
    ({ items: showItemDetail, ammo: showAmmoDetail, gear: showGearDetail, keys: showKeyDetail })[tab](id);
  } else hideDetail();
  return true;
}

// 缓存的表格会脱离文档，图标加载失败也要就地回退。只给表格绑一次事件，
// 避免每行、每张图都挂闭包，尤其不能让闭包经 cfg.rows 持有筛选前后的整张表。
function wireListTable(table, tabId, binding) {
  table.addEventListener('error', e => {
    if (e.target.tagName === 'IMG') fallbackImage(e.target);
  }, true);
  function pick(e) {
    if (e.target.closest('input, button, select, a, summary, [data-item-copy], [data-item-detail]')) return;
    const tr = e.target.closest('tbody tr[data-idx]');
    if (!tr) return;
    if (e.type === 'keydown') e.preventDefault();
    table.querySelector('tr.selected')?.classList.remove('selected');
    tr.classList.add('selected');
    binding.onSelect(binding.slice[Number(tr.dataset.idx)]);
  }
  table.addEventListener('click', e => {
    const button = e.target.closest('[data-fold-category]');
    if (button) {
      const folded = tableFolds.get(tabId), id = button.dataset.foldCategory;
      if (folded.has(id)) folded.delete(id); else folded.add(id);
      button.setAttribute('aria-expanded',String(!folded.has(id)));
      const closed = [];
      for (const row of table.tBodies[0].rows) {
        const level = row.dataset.level;
        closed.length = Number(level ?? row.dataset.categoryLevel ?? 0);
        row.hidden = closed.includes(true);
        if (level != null) closed.push(folded.has(row.querySelector('button').dataset.foldCategory));
      }
      return;
    }
    const th = e.target.closest('th[data-sort]');
    if (th && e.target.closest('select')) return;
    if (th) onSortClick(tabId, th.dataset.sort, th.dataset.dir);
    else if (binding.onSelect) pick(e);
  });
  if (binding.onSelect) table.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && !isEditableKeyEvent(e)) pick(e);
  });
}

// 一次渲染 = 工具条 + 汇总 + 表格 + 分页
function renderList(cfg) {
  const host = $('#list-host');
  const tabId = cfg.tabId;
  const pageSize = cfg.pageSize || PAGE_SIZE;
  let sort = state.sorts[tabId];
  if (!sort) {
    sort = { key: cfg.defaultSort.key, dir: cfg.defaultSort.dir };
    state.sorts[tabId] = sort;
  }
  let rows = sortRows(cfg.rows, sort, cfg.columns);
  const matched = rows.length;
  if (cfg.limit && rows.length > cfg.limit) rows = rows.slice(0, cfg.limit);
  if (PRICE_TABS.includes(tabId)) {
    const depth = tableDepth(tabId);
    cfg.tools = categoryDepthHtml(depth) + cfg.tools;
    if (depth) {
      const table = categoryTable(categoryTree(state.data.economy),rows,depth,cfg.keyOf);
      rows = table.rows;
      if (!tableFolds.has(tabId)) tableFolds.set(tabId,new Set());
      cfg.folded = tableFolds.get(tabId);
      cfg.groups = table.paths;
    }
  }
  let page = state.pages[tabId] || 1;
  if (state.pendingRowId && (PRICE_TABS.includes(tabId) || OFFER_TABS.includes(tabId))) {
    const index = rows.findIndex(row => cfg.keyOf(row) === state.pendingRowId);
    if (index >= 0) page = Math.floor(index / pageSize) + 1;
  }
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  if (page > pages) page = pages;
  if (page < 1) page = 1;
  state.pages[tabId] = page;
  const slice = rows.slice((page - 1) * pageSize, page * pageSize);
  if (cfg.groups) {
    cfg.groups = cfg.groups.slice((page - 1) * pageSize,page * pageSize);
    const target = state.pendingRowId && cfg.groups[slice.findIndex(r=>cfg.keyOf(r)===state.pendingRowId)];
    if (target) for (const group of target) cfg.folded.delete(group.id);
  }

  let summary = cfg.summary;
  if (summary == null) {
    summary = '共 ' + num(matched) + ' 条';
    if (cfg.limit && matched > cfg.limit) summary += '（按当前排序取前 ' + cfg.limit + ' 条）';
  }
  let html = '';
  if (cfg.tools) html += '<div class="list-tools">' + cfg.tools + '</div>';
  html += '<div class="list-summary">' + summary + '</div>';
  html += '<div class="table-wrap">' + tableHtml(cfg, slice) + '</div>';
  html += pagerHtml(page, pages, rows.length);
  const previous = refreshingPrices && listPages.get(tabId);
  const reuse = previous && previous.nodes[0] === host.firstChild && previous.inputs[1] === state.mode;
  const binding = reuse ? previous.binding : {};
  Object.assign(binding, {page, pages, onSelect:cfg.onSelect, slice:cfg.onSelect && slice});
  const ids = slice.map(cfg.keyOf);
  if (reuse) refreshListPage(host, previous, html, ids);
  else {
    host.innerHTML = html;
    wireListTable(host.querySelector('.lib-table'), tabId, binding);
    host.querySelector('.pager')?.addEventListener('click', e => {
      const action = e.target.closest('[data-page]')?.dataset.page;
      if (!action) return;
      const target = binding.page + (action === 'next' ? 1 : -1);
      if (target >= 1 && target <= binding.pages) { state.pages[tabId] = target; render(); }
    });
    if (cfg.wire) cfg.wire(host);
  }
  if (PRICE_TABS.includes(tabId) || OFFER_TABS.includes(tabId) || tabId === 'collect' || tabId === 'hideout') {
    listPages.set(tabId, { inputs: listInputs(tabId), nodes: [...host.childNodes], ids, html, binding });
    // 控件先变值，异步重画可能被另一次切页取消。这份列表不能再按旧筛选恢复。
    if (!reuse) host.querySelector('.list-tools')?.addEventListener('change', e => {
      if (tabId !== 'collect' || !e.target.matches('#collect-unfinished,#hide-distant')) listPages.delete(tabId);
    }, true);
  }
}

/* ===========================================================================
 * 7. 各页签
 * =========================================================================== */

function renderTab(tab) {
  switch (tab.id) {
    case 'items': renderItems(); break;
    case 'ammo': renderAmmo(); break;
    case 'gear': renderGear(); break;
    case 'keys': renderKeys(); break;
    case 'hideout': renderHideout(); break;
    case 'craft': renderCraft(); break;
    case 'barter': renderBarter(); break;
    case 'resale': renderResale(); break;
    case 'player-status': renderPlayerStatus(); break;
    case 'skills': renderSkills(); break;
    case 'collect': renderCollect(); break;
    case 'ritual': renderRitual(); break;
    case 'traits': renderTraits(); break;
    case 'boss': renderBoss(); break;
    case 'btr': renderBtr(); break;
    case 'source': renderSource(); break;
    default: $('#list-host').innerHTML = '<div class="placeholder">未知页签。</div>';
  }
}

/* ---------- 7.1 物品 ---------- */

const categoryCache = new WeakMap();
function categoryTree(economy) {
  if (!categoryCache.has(economy)) categoryCache.set(economy,itemCategories(economy,storyExtras));
  return categoryCache.get(economy);
}

/**
 * itemRow 的结果缓存（用户点名要优化的第 11 条）。
 *
 * 资料库搜索是**每敲一个字**就重跑一次 `renderItems()`，而它要对全部 5498 件物品
 * 各建一个行对象 —— 里面 `bestSell()` 还要遍历这件的全部商人报价。这些值在
 * "物品不变 + 价格模式不变"时完全一样，每次按键重算纯属浪费。
 * 挂到物品对象上用 WeakMap：价格数据刷新后 dump 换了一批新对象，旧缓存自动回收；
 * 切模式或更新商人忠诚度时也要重算，否则详情和列表的最佳收购价不同。
 */
const ITEM_ROW_CACHE = new WeakMap();

function itemRow(it) {
  const hit = ITEM_ROW_CACHE.get(it);
  const traders = state.playerContexts.get(state.mode)?.playerStatus?.traders;
  if (hit && hit.mode === state.mode && hit.traders === traders) return hit.row;
  const flea = currentFleaPrice(it, state.mode);
  const cells = (it.w || 0) * (it.h || 0);
  const best = bestSell(it, state.mode);
  const row = {
    it: it, key: it.id, name: it.name, cells: cells,
    flea: flea == null ? null : flea,
    // 挂单数跟着模式走（PVE 和 PVP 是两套市场，同一个物品数量差很多）；
    // 买不到的一律 null（见 cannotBuyOnFlea），表格里就是破折号。
    offers: cannotBuyOnFlea(it) ? null : fleaQuote(it.p?.[state.mode]).offers,
    perSlot: flea != null && cells > 0 ? flea / cells : null,
    best: best ? best.p : null, seller: best,
    weight: it.weight,
  };
  ITEM_ROW_CACHE.set(it, { mode: state.mode, traders, row });
  return row;
}

function footprintButton(item) {
  if (!item.w || !item.h) return '—';
  return '<button type="button" class="footprint-button" data-act="item-footprint" data-id="' +
    escapeHtml(item.id)+'" aria-haspopup="dialog" data-sun-tip="查看占格示意">'+escapeHtml(item.w+'×'+item.h)+'</button>';
}

function spaceButton(item) {
  if (!item.container) return '—';
  return '<button type="button" class="space-button" data-act="container-layout" data-id="'+escapeHtml(item.id)+
    '" data-sun-tip="查看内部排版" aria-haspopup="dialog" aria-label="查看 ' + item.container.capacity +
    ' 格内部排版">' + item.container.capacity + ' 格</button>';
}

const SPACE_COLUMN = { key:'capacity', label:'提供空间', align:'num', sortDir:'desc',
  value:r => (r.it || r.g).container?.capacity, cell:r => spaceButton(r.it || r.g) };
const WEIGHT_COLUMN = { key:'weight', label:'重量', align:'num', sortDir:'asc',
  value:r => r.weight, cell:r => '<span class="item-weight">' + weightText(r.weight) + '</span>' };

const ITEM_COLUMNS = [
  { key: 'icon', label: '', sortable: false, width: 'var(--item-thumb)', cell: function (r) { return itemIconHtml(r.it); } },
  { key: 'name', label: '名称', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) {
    return '<span class="cell-name" data-item-copy="'+escapeHtml(r.name)+'">' + escapeHtml(r.name) + '</span>' +
      storyBadge(r.it.id) + '<span class="cell-sub" data-item-copy="'+escapeHtml(r.name)+'">' + escapeHtml(r.it.short || '') + '</span>';
  } },
  { key: 'cells', label: '外部占格', sortDir: 'desc', align: 'num', value: function (r) { return r.cells; }, cell: function (r) { return footprintButton(r.it); } },
  SPACE_COLUMN,
  { key: 'flea', label: '当前跳蚤价', sortDir: 'desc', align: 'num', value: function (r) { return r.flea; }, cell: function (r) { return rub(r.flea); } },
  { key: 'offers', label: '在卖', title: '跳蚤市场当前在卖的挂单数；买不到的东西不显示', sortDir: 'desc', align: 'num', value: function (r) { return r.offers; }, cell: function (r) { return offersCell(r.offers); } },
  { key: 'perSlot', label: '单格价值', sortDir: 'desc', align: 'num', value: function (r) { return r.perSlot; }, cell: function (r) { return rub(r.perSlot); } },
  { key: 'best', label: '商人收购', sortDir: 'desc', align: 'num', value: function (r) { return r.best; }, cell: sellCell },
  WEIGHT_COLUMN,
];

/** 物品页参与搜索的字段（顺序无关，命中任一即可） */

function tabCategories(tab, all) {
  const tree = categorySubset(categoryTree(state.data.economy), all);
  const selected = tree.nodes.get(state.filters[tab + 'Category']);
  return {
    html: categoryTreeHtml(tree, selected?.id || '', escapeHtml),
    includes: row => !selected || selected.items.has(row.id),
  };
}

function renderItems() {
  const all = (state.data.economy?.items || []).concat(storyExtras);
  const q = queryTokens(state.q);
  const cat = state.filters.category;
  const tree = categoryTree(state.data.economy);
  const category = tree.nodes.get(cat);
  const rows = [];
  for (const it of all) {

    if (!matchFields(it, ITEM_SEARCH_KEYS, q) &&
        !(storyItems.has(it.id) && matchFields(storyItems.get(it.id), ['search'], q))) continue;
    if (category && category.items.size && !category.items.has(it.id)) continue;
    rows.push(itemRow(it));
  }
  const tools = categoryTreeHtml(tree, category?.items.size ? cat : '', escapeHtml);
  // 搜的正好是钥匙？物品页已经不列钥匙了，空列表要指路 —— 否则"搜不到"看着像功能坏了
  renderList({
    tabId: 'items', columns: ITEM_COLUMNS, rows: rows, defaultSort: { key: 'perSlot', dir: 'desc' },
    tools: tools, keyOf: function (r) { return r.key; }, selectedKey: state.sel.items,
    emptyText: '没有匹配的物品。',
    onSelect: function (r) { state.sel.items = r.key; showItemDetail(r.key); },
  });
  if (state.sel.items) showItemDetail(state.sel.items);
}

// 快照有同一商人重复发布的兑换。只合并整批产出、材料与解锁条件完全一致的配方。
function uniqueItemOffers(sources) {
  const seen = new Set();
  return sources.filter(offer => {
    if (offer.kind !== 'barter' || !offer.materials?.length) return true;
    const key = JSON.stringify([offer.traderId || offer.name, offer.level, offer.reward, offer.scaled,
      (offer.tasks || []).map(task => task.id).sort(), offer.materials.map(m => [m.id, m.count]).sort()]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function libraryMapDetail(kind, id, mapId) {
  api.openLibraryMapDetail({ kind, id, mapId })
    .then(ok => { if (!ok) appDialog.alert('无法打开主地图上的详情'); })
    .catch(error => appDialog.alert(error.message));
}

function supplyPanel(id) {
  const key = state.data.economy?.keys?.some(k => k.id === id);
  return '<details id="item-supply"><summary>获取渠道</summary>' +
    '<details class="fir-source"><summary>战局搜刮 · 可以带 √</summary><div data-loot-host></div></details>' +
    '<details class="craft-source" hidden><summary>藏身处制作 · 产物带 √</summary><div data-craft-host></div></details>' +
    '<details class="trade-source"><summary>购买和兑换 · 不带 √</summary><div class="carry-report"></div></details></details>' +
    (key ? '<div id="key-extra"><div class="detail-note">正在查开锁位置…</div></div>' : '');
}
function bindItemSupply(panel, id, mode) {
  if (refreshingPrices && panel.dataset.bound) return;
  panel.dataset.bound = '1';
  if ($('#key-extra')) loadKeyExtra(id);
  const report = panel.querySelector('.carry-report');
  const actions = {
    showStock: false,
    materials(host, rows) {
      // 携带查询已扣掉预留，不能拿配方页的总库存重新算缺口。
      host.innerHTML = '<span class="supply-note">仓库可用 / 兑换需要</span>' + recipeItems(rows.map(m => ({
        item:itemById(m.id), name:m.name, count:m.count, held:m.available, recorded:true, gap:m.lacking,
        source:!m.lacking ? 'stock' : m.source?.kind === 'buy' ? 'trader' : m.source?.kind === 'flea' ? 'flea' : 'missing',
        traderId:m.source?.traderId, buyUnit:m.source?.price, reason:'需收集',
      })), true);
    },
    task: taskId => libraryMapDetail('task', taskId),
    portrait(offer) {
      const img = document.createElement('img');
      img.className = 'trader-portrait';
      img.alt = offer.name;
      img.title = offer.name + ' · 中键放大';
      img.onerror = () => { img.hidden = true; };
      const url = traderPortraitUrl(offer.slug);
      if (url) img.src = url;
      else img.hidden = true;
      return img;
    },
  };
  function button(label, title, click) {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    el.title = title;
    el.onclick = click;
    return el;
  }
  // 键盘快速选行时不逐件计算库存。展开后复用本轮结果，换物品、市场或库存快照时跟随详情重建。
  let requested = false;
  panel.addEventListener('toggle', async () => {
    if (!panel.open || requested || !panel.isConnected || mode !== state.mode) return;
    requested = true;
    report.textContent = '正在查询获取渠道…';
    try {
      const loot = panel.querySelector('[data-loot-host]');
      const hasLoot = mountLootSources(loot, { id, name:itemById(id)?.name, mode }).catch(error => {
        console.warn('[资料库] 战局来源不可用', error);
        loot.textContent = '战局来源暂不可用';
        return true;
      });
      const [supply, market, recipes] = await Promise.all([
        api.carrySupply(mode, [id]), api.keyFlea([id], mode), ensureDump('market'), ensureDump('quests'),
      ]);
      if (!panel.isConnected || mode !== state.mode) return;
      const entry = supply[id], access = market[id];
      if (!entry || !access) throw new Error('缺少获取渠道数据');
      const level = state.playerContexts.get(mode)?.playerStatus?.pmcLevel;
      const sources = uniqueItemOffers(entry.sources || []);
      const scope = recipeMode(mode, recipes?.crafts);
      const crafts = (recipes?.crafts || []).filter(r => r.mode === scope && r.reward?.some(p => p.item === id));
      const craft = panel.querySelector('[data-craft-host]');
      if (crafts.length) {
        const context = priceReasonContext(mode);
        panel.querySelector('.craft-source').hidden = false;
        craft.innerHTML = '<ol class="price-evidence">' +
          crafts.map(r => '<li>' + marketRecipeCard(r,escapeHtml,context,id) + '</li>').join('') + '</ol>';
      }
      panel.querySelector('.fir-source').hidden = !(await hasLoot);
      if (!panel.isConnected || state.mode !== mode) return;
      renderCarryOffers(report, [{ ...entry, ...access, protected: access.protect,
        levelUnknown: !(level > 0) && !!access.buy, sources: sources.filter(s => s.kind !== 'craft') }], 1, actions, button);
    } catch (error) {
      requested = false;
      if (!panel.isConnected || mode !== state.mode) return;
      report.textContent = '获取渠道暂不可用，收起后重新展开可重试。';
      console.warn('[资料库] 获取渠道不可用', error);
    }
  });
}

function showItemDetail(id) {
  const it = itemById(id);
  if (!it) { hideDetail(); return; }
  const flea = currentFleaPrice(it, state.mode);
  const cells = (it.w || 0) * (it.h || 0);
  const perSlot = flea != null && cells > 0 ? flea / cells : null;
  let html = '<div class="detail-title">' + itemIconHtml(it, 'big') +
    '<div><div class="detail-name" data-item-copy="'+escapeHtml(it.name)+'">' + escapeHtml(it.name) + '</div>' +
    '<div class="detail-sub">' + escapeHtml(it.short || '') + '</div>' +
    '</div>' + (it.storyOnly ? '' : copyNameButton(it.name, it.short)) + '</div>';
  html += '<button type="button" class="inspect-item-btn" data-inspect-item="' + escapeHtml(id) + '">检视物品</button>';
  html += storyDetails(id);
  if (it.storyOnly || it.taskOnly) {
    if (it.description) html += '<div class="detail-note">' + escapeHtml(it.description) + '</div>';
    const stats = [];
    if (it.w && it.h) stats.push(['外部占格',footprintButton(it)]);
    if (Number.isFinite(it.weight)) stats.push(['重量',weightText(it.weight)]);
    if (stats.length) html += statGrid(stats);
    const note = it.taskOnly ? '任务物品，无法在跳蚤市场交易。' : '剧情道具，无法在跳蚤市场交易。';
    showDetail(html + '<div class="detail-note">' + note + '</div><div class="detail-actions">' +
      wikiButtonsHtml({ type: 'item', id: it.id, en: it.wiki }, 'link-btn') + '</div>');
    return;
  }
  const keepOpen = $('#item-supply')?.open && $('#detail [data-price-item]')?.dataset.priceItem === id;
  html += supplyPanel(id);
  html += '<h4>物品属性</h4><div class="inspection-stats library-inspect" data-inspection-stats="'+escapeHtml(it.id)+'"></div>';
  html += '<h4 class="flea-label">跳蚤市场（' + escapeHtml(modeLabel()) + '）</h4>' + fleaBlockHtml(it);
  html += '<h4>各商人收购价</h4>' + sellTableHtml(it);
  html += '<div class="detail-actions">' +
    wikiButtonsHtml({ type: 'item', id: it.id, en: it.wiki }, 'link-btn') +
    '</div>';
  showDetail(html);
  const host=$('#detail [data-inspection-stats]');
  const attribute = (label,value) => '<div class="inspection-stat"><span>'+escapeHtml(label)+'</span><strong>'+value+'</strong></div>';
  host.innerHTML=(it.container?attribute('提供空间',spaceButton(it)):'')+
    attribute('外部占格',footprintButton(it)) + attribute('重量',weightText(it.weight)) +
    attribute('单格价值',rub(perSlot)) + (state.mode==='pvps'?attribute('跳蚤市场','维和者全局任务后 · 欧元'):attribute('跳蚤解锁等级',fleaLevelText(it)));
  void fillLibraryStats(host,it);
  const panel = $('#item-supply');
  bindItemSupply(panel, id, state.mode);
  if (keepOpen) panel.open = true;
}

/* ---------- 7.2 弹药 ---------- */

function ammoCaliberOptions(all) {
  const set = {};
  for (const a of all) if (a.caliber) set[a.caliber] = 1;
  const arr = [];
  for (const c of Object.keys(set)) arr.push({ value: c, label: caliberLabel(c) });
  arr.sort((a, b) => ZH_COLLATOR.compare(a.label, b.label));
  return arr;
}

function renderAmmo() {
  const all = (state.data.economy && state.data.economy.ammo) || [];
  const q = queryTokens(state.q);
  const cal = state.filters.caliber;
  const rows = [];
  let noFlea = 0;
  const categories = tabCategories('ammo', all);
  for (const a of all) {
    if (!categories.includes(a)) continue;
    if (cal && a.caliber !== cal) continue;
    if (!matchFields(a, ['name', 'short', 'id'], q)) continue;
    const p = priceRec(a, state.mode) || {};
    const best = bestSell(a, state.mode);
    const avg = currentFleaPrice(a, state.mode, true);
    if (avg == null && p.base != null) noFlea++;
    rows.push({
      a: a, key: a.id, name: a.name, caliber: caliberLabel(a.caliber), weight: a.weight,
      pen: a.penetrationPower, dmg: a.damage, armor: a.armorDamage,
      frag: a.fragmentationChance, ric: a.ricochetChance,
      acc: a.accuracyModifier, recoil: a.recoilModifier, speed: a.initialSpeed,
      avg: avg, base: p.base == null ? null : p.base, best: best ? best.p : null, seller: best,
    });
  }
  const columns = [
    { key: 'name', label: '名称', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) {
      return itemNameHtml(r.a, r.name, r.a.short);
    } },
    { key: 'caliber', label: '口径', sortDir: 'asc', value: function (r) { return r.caliber; }, cell: function (r) { return escapeHtml(r.caliber); } },
    { key: 'pen', label: '穿透', sortDir: 'desc', align: 'num', value: function (r) { return r.pen; }, cell: function (r) { return num(r.pen); } },
    { key: 'dmg', label: '肉伤', sortDir: 'desc', align: 'num', value: function (r) { return r.dmg; }, cell: function (r) { return num(r.dmg); } },
    { key: 'armor', label: '甲伤', sortDir: 'desc', align: 'num', value: function (r) { return r.armor; }, cell: function (r) { return num(r.armor); } },
    { key: 'frag', label: '碎弹%', sortDir: 'desc', align: 'num', value: function (r) { return r.frag; }, cell: function (r) { return pctInt(r.frag); } },
    { key: 'ric', label: '跳弹%', sortDir: 'desc', align: 'num', value: function (r) { return r.ric; }, cell: function (r) { return pctInt(r.ric); } },
    { key: 'acc', label: '精度', sortDir: 'desc', align: 'num', value: function (r) { return r.acc; }, cell: function (r) { return dec2(r.acc); } },
    { key: 'recoil', label: '后座', sortDir: 'asc', align: 'num', value: function (r) { return r.recoil; }, cell: function (r) { return dec2(r.recoil); } },
    WEIGHT_COLUMN,
    { key: 'speed', label: '初速', sortDir: 'desc', align: 'num', value: function (r) { return r.speed; }, cell: function (r) { return num(r.speed); } },
    { key: 'avg', label: '跳蚤均价', sortDir: 'desc', align: 'num', value: function (r) { return r.avg != null ? r.avg : r.base; }, cell: function (r) {
      if (r.avg != null) return rub(r.avg);
      if (r.base != null) return '<span class="muted" title="暂无跳蚤成交价，显示基准价">' + rub(r.base) + ' *</span>';
      return '—';
    } },
    { key: 'best', label: '最好的商人收购', sortDir: 'desc', align: 'num', value: function (r) { return r.best; }, cell: sellCell },
  ];
  const tools = '<label>口径 ' + selectHtml('f-caliber', ammoCaliberOptions(all), cal, '全部口径') + '</label>' +
    (noFlea ? '<span class="muted">带 * 暂无跳蚤成交价，显示基准价</span>' : '');
  renderList({
    tabId: 'ammo', columns: columns, rows: rows, defaultSort: { key: 'pen', dir: 'desc' },
    tools: categories.html + tools, keyOf: function (r) { return r.key; }, selectedKey: state.sel.ammo,
    emptyText: '没有匹配的弹药。',
    onSelect: function (r) { state.sel.ammo = r.key; showAmmoDetail(r.key); },
    wire: function (host) {
      const s = host.querySelector('#f-caliber');
      if (s) s.addEventListener('change', function () { changeLibraryFilter('caliber', s.value); render(); });
    },
  });
  if (state.sel.ammo) showAmmoDetail(state.sel.ammo);
}

function showAmmoDetail(id) {
  const a = ((state.data.economy && state.data.economy.ammo) || []).filter(function (x) { return x.id === id; })[0];
  if (!a) { hideDetail(); return; }
  let html = '<div class="detail-title">' + itemIconHtml(a, 'big') + '<div><div class="detail-name" data-item-copy="'+escapeHtml(a.name)+'">' + escapeHtml(a.name) + '</div>' +
    '<div class="detail-sub">' + escapeHtml(a.short || '') + ' · ' + escapeHtml(caliberLabel(a.caliber)) + '</div>' +
    '</div>' + copyNameButton(a.name, a.short) + '</div>';
  html += statGrid([
    ['穿透力', num(a.penetrationPower)],
    ['肉伤', num(a.damage)],
    ['甲伤', num(a.armorDamage)],
    ['碎弹率', pctInt(a.fragmentationChance)],
    ['跳弹率', pctInt(a.ricochetChance)],
    ['初速', num(a.initialSpeed) + ' m/s'],
    ['精度修正', dec2(a.accuracyModifier)],
    ['后座修正', dec2(a.recoilModifier)],
    ['堆叠上限', num(a.stackMaxSize)],
    state.mode === 'pvps' ? ['跳蚤市场', '维和者全局任务后 · 欧元'] : ['跳蚤解锁等级', fleaLevelText(itemById(id) || a)],
    ['重量', weightText(a.weight)],
  ]);
  html += '<h4>跳蚤 / 商人（' + escapeHtml(modeLabel()) + '）</h4>' + fleaBlockHtml(a);
  html += '<h4>各商人收购价</h4>' + sellTableHtml(a);
  showDetail(html);
}

/* ---------- 7.3 防具 ---------- */

function hasArmorInfo(g) {
  return !g.container || g.class != null || g.durability != null || !!g.material || !!g.zones?.length;
}

function renderGear() {
  const all = (state.data.economy && state.data.economy.gear) || [];
  const q = queryTokens(state.q);
  const typeFilter = state.filters.gearType;
  const rows = [];
  const categories = tabCategories('gear', all);
  for (const g of all) {
    if (!categories.includes(g)) continue;
    const t = gearTypeOf(g);
    if (typeFilter && t.key !== typeFilter) continue;
    if (!matchFields(g, ['name', 'short', 'id'], q)) continue;
    const best = bestSell(g, state.mode);
    rows.push({
      g: g, key: g.id, name: g.name, type: t.label, typeKey: t.key,
      cls: g.class, durability: g.durability, material: g.material,
      zones: (g.zones || []).length, ergo: g.ergoPenalty, speed: g.speedPenalty, turn: g.turnPenalty,
      weight: g.weight, avg: currentFleaPrice(g, state.mode, true), best: best ? best.p : null,
    });
  }
  const columns = [
    { key: 'name', label: '名称', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) {
      return itemNameHtml(r.g, r.name, r.g.short);
    } },
    { key: 'type', label: '类型', sortDir: 'asc', value: function (r) { return r.type; }, cell: function (r) { return escapeHtml(r.type); } },
    SPACE_COLUMN, WEIGHT_COLUMN,
    { key: 'cls', label: '防弹等级', sortDir: 'desc', align: 'num', value: function (r) { return r.cls; }, cell: function (r) { return r.cls == null ? '—' : 'Lv ' + r.cls; } },
    { key: 'durability', label: '耐久', sortDir: 'desc', align: 'num', value: function (r) { return r.durability; }, cell: function (r) { return num(r.durability); } },
    { key: 'material', label: '材质', sortDir: 'asc', value: function (r) { return r.material; }, cell: function (r) { return escapeHtml(r.material || '—'); } },
    { key: 'zones', label: '防护部位', sortDir: 'desc', value: function (r) { return r.zones; }, cell: function (r) {
      // 列表里直接写部位（"头部 · 眼部 · 耳部"），比一个"N 处"有用得多；
      // 排序仍按原始碰撞体数量（同一部位的多个碰撞体不该让它排得更前）。
      const txt = zonesText(r.g.zones);
      if (!txt) return '<span class="cell-sub">—</span>';
      return '<span title="' + escapeHtml(zonesTitle(r.g.zones)) + '">' + escapeHtml(txt) + '</span>';
    } },
    { key: 'ergo', label: '人机惩罚', sortDir: 'desc', align: 'num', value: function (r) { return r.ergo; }, cell: function (r) { return pct1(r.ergo); } },
    { key: 'speed', label: '移速惩罚', sortDir: 'desc', align: 'num', value: function (r) { return r.speed; }, cell: function (r) { return pct1(r.speed); } },
    { key: 'turn', label: '转向惩罚', sortDir: 'desc', align: 'num', value: function (r) { return r.turn; }, cell: function (r) { return pct1(r.turn); } },
    { key: 'avg', label: '跳蚤均价', sortDir: 'desc', align: 'num', value: function (r) { return r.avg != null ? r.avg : r.best; }, cell: function (r) { return rub(r.avg); } },
  ];
  const tools = '<label>类型 ' + selectHtml('f-gear-type', GEAR_TYPES.map(function (t) { return { value: t.key, label: t.label }; }), typeFilter, '全部类型') + '</label>';
  const armor = rows.some(row => hasArmorInfo(row.g));
  const storage = rows.some(row => row.g.container);
  const visible = columns.filter(c => c === SPACE_COLUMN ? storage :
    armor || !['cls','durability','material','zones'].includes(c.key));
  renderList({
    tabId: 'gear', columns: visible, rows: rows, defaultSort: { key: 'cls', dir: 'desc' },
    tools: categories.html + tools, keyOf: function (r) { return r.key; }, selectedKey: state.sel.gear,
    emptyText: '没有匹配的防具。',
    onSelect: function (r) { state.sel.gear = r.key; showGearDetail(r.key); },
    wire: function (host) {
      const s = host.querySelector('#f-gear-type');
      if (s) s.addEventListener('change', function () { changeLibraryFilter('gearType', s.value); render(); });
    },
  });
  if (state.sel.gear) showGearDetail(state.sel.gear);
}

function showGearDetail(id) {
  const g = ((state.data.economy && state.data.economy.gear) || []).filter(function (x) { return x.id === id; })[0];
  if (!g) { hideDetail(); return; }
  const zones = g.zones || [];
  let html = '<div class="detail-title">' + itemIconHtml(g, 'big') + '<div><div class="detail-name" data-item-copy="'+escapeHtml(g.name)+'">' + escapeHtml(g.name) + '</div>' +
    '<div class="detail-sub">' + escapeHtml(g.short || '') + ' · ' + escapeHtml(gearTypeOf(g).label) + '</div>' +
    '</div>' + copyNameButton(g.name, g.short) + '</div>';
  const protectedGear = hasArmorInfo(g);
  html += statGrid([
    ['重量', weightText(g.weight)],
    ...(g.container ? [['提供空间',spaceButton(g)], ['外部占格',footprintButton(g)]] : []),
    ...(protectedGear ? [
      ['防弹等级', g.class == null ? '—' : 'Lv ' + g.class],
      ['耐久', num(g.durability)],
      ['材质', escapeHtml(g.material || '—')],
      ['防护部位数', String(groupZones(zones).length)],
    ] : []),
    ['人机工效惩罚', pct1(g.ergoPenalty)],
    ['移速惩罚', pct1(g.speedPenalty)],
    ['转向惩罚', pct1(g.turnPenalty)],
  ]);
  if (protectedGear) html += '<h4>防护部位</h4>';
  if (protectedGear && !zones.length) html += '<div class="detail-note">没有部位数据。</div>';
  if (zones.length) {
    // 用户原话（2026-11-11）："资料库「护甲」的防护区域应该换成简单的部位，而不是一堆英文"。
    // 数据里是 `Collider Type RibcageUp` / `Armor Zone Plate_Granit_SSAPI_side_left_high`
    // 这种英文碰撞体名，折成"头部 / 胸部 / 左上臂"再看；原始细节（上胸/下胸）放 tooltip 里。
    let tags = '';
    for (const gz of groupZones(zones)) {
      const tip = gz.details.length > 1 ? `${gz.part}：${gz.details.join(' / ')}` : gz.part;
      tags += '<span class="tag" title="' + escapeHtml(tip) + '">' + escapeHtml(gz.part) + '</span>';
    }
    html += '<div>' + tags + '</div>';
  }
  html += '<h4>跳蚤 / 商人（' + escapeHtml(modeLabel()) + '）</h4>' + fleaBlockHtml(g);
  html += '<h4>各商人收购价</h4>' + sellTableHtml(g);
  showDetail(html);
}

/* ---------- 7.4 钥匙 ---------- */

/** 这把钥匙用到哪些地图（主进程算的索引；没到货就是空数组） */
function keyMapsOf(id) {
  const m = state.keyMaps && state.keyMaps[id];
  return Array.isArray(m) ? m : [];
}

function renderKeys() {
  const all = (state.data.economy && state.data.economy.keys) || [];
  const q = queryTokens(state.q);
  const rows = [];
  const categories = tabCategories('keys', all);
  for (const k of all) {
    if (!categories.includes(k)) continue;
    if (q) {
      // 除了名字，还能按"用在哪张图"搜（问"海岸线有什么钥匙"比问名字常见得多）
      const maps = keyMapsOf(k.id);
      const hit = matchFields(k, ['name', 'short', 'id'], q) ||
        maps.some(function (n) { return matchText(n, q); });
      if (!hit) continue;
    }
    const best = bestSell(k, state.mode);
    const maps = keyMapsOf(k.id);
    rows.push({
      k: k, key: k.id, name: k.name,
      uses: k.uses, weight: k.weight, maps: maps,
      flea: currentFleaPrice(k, state.mode),
      offers: cannotBuyOnFlea(k) ? null : fleaQuote(k.p?.[state.mode]).offers,
      best: best ? best.p : null, seller: best,
    });
  }
  const columns = [
    { key: 'name', label: '名称', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) {
      return itemNameHtml(r.k, r.name, r.k.short);
    } },
    { key: 'maps', label: '使用地点', sortDir: 'asc', value: function (r) { return r.maps.length; }, cell: function (r) {
      if (!r.maps.length) return '<span class="cell-sub">—</span>';
      const head = r.maps.slice(0, 2).map(escapeHtml).join('、');
      const more = r.maps.length > 2 ? ' 等 ' + r.maps.length + ' 张图' : '';
      return '<span class="cell-name">' + head + '</span><span class="cell-sub">' + more + '</span>';
    } },
    { key: 'uses', label: '使用次数', sortDir: 'desc', align: 'num', value: function (r) { return r.uses; }, cell: function (r) { return num(r.uses); } },
    WEIGHT_COLUMN,
    { key: 'flea', label: '跳蚤价', sortDir: 'desc', align: 'num', value: function (r) { return r.flea; }, cell: function (r) { return rub(r.flea); } },
    { key: 'offers', label: '在卖', title: '跳蚤市场当前在卖的挂单数；买不到的东西不显示', sortDir: 'desc', align: 'num', value: function (r) { return r.offers; }, cell: function (r) { return offersCell(r.offers); } },
    { key: 'best', label: '最好的商人收购', sortDir: 'desc', align: 'num', value: function (r) { return r.best; }, cell: sellCell },
  ];
  renderList({
    tabId: 'keys', columns: columns, rows: rows, defaultSort: { key: 'uses', dir: 'desc' },
    tools: categories.html, keyOf: function (r) { return r.key; }, selectedKey: state.sel.keys,
    emptyText: '没有匹配的钥匙。',
    onSelect: function (r) { state.sel.keys = r.key; showKeyDetail(r.key); },
  });
  if (state.sel.keys) showKeyDetail(state.sel.keys);
}

function showKeyDetail(id) {
  const k = ((state.data.economy && state.data.economy.keys) || []).filter(function (x) { return x.id === id; })[0];
  if (!k) { hideDetail(); return; }
  const best = bestSell(k, state.mode);
  let html = '<div class="detail-title" data-key-id="' + escapeHtml(k.id) + '">' + itemIconHtml(k, 'big') + '<div><div class="detail-name" data-item-copy="'+escapeHtml(k.name)+'">' + escapeHtml(k.name) + '</div>' +
    '<div class="detail-sub">' + escapeHtml(k.short || '') + '</div>' +
    '</div>' + copyNameButton(k.name, k.short) + '</div>';
  html += storyDetails(id);
  html += statGrid([
    ['使用次数', num(k.uses)],
    ['重量', weightText(k.weight)],
    ['当前跳蚤价', rub(currentFleaPrice(k, state.mode))],
    ['最好的商人收购', best ? rub(best.p) + '（' + sellLabel(best) + '）' : '—'],
  ]);
  // 用途 / 商人需求 / 获取：数据在主进程（maps-dump 的锁 + 交换配方 + 任务需求），异步补进来。
  // 放在「跳蚤市场」上面：查钥匙的人先要知道"这钥匙开哪儿、谁能给"，价格是第二步。
  html += supplyPanel(id);
  html += '<h4 class="flea-label">跳蚤市场（' + escapeHtml(modeLabel()) + '）</h4>' + fleaBlockHtml(k);
  html += '<h4>各商人收购价</h4>' + sellTableHtml(k);
  // 物品详情一直有「打开中文 Wiki」，钥匙这边漏了（用户 2026-11-11："也加一个打开中文wiki的按钮"）。
  // eftarkov.com 的物品页对钥匙同样适用（`/item/<id>`）：里面正好有刷点、任务开锁需求、商人售价
  // —— 这三样资料库里只算了一部分（刷点靠 maps-dump 的锁、需求靠任务数据），想看全的还是得去 wiki。
  html += '<div class="detail-actions">' +
    wikiButtonsHtml({ type: 'key', id: k.id, en: itemById(k.id)?.wiki }, 'link-btn') +
    '</div>';
  showDetail(html);
  bindItemSupply($('#item-supply'), id, state.mode);
}

/**
 * 钥匙详情的「用途 / 商人需求 / 获取」。
 * 异步拉主进程算好的结果，回来时如果用户已经点了别的钥匙就丢掉（否则会出现
 * "名字是 A、使用位置是 B"的错位）。
 */
async function loadKeyExtra(id) {
  const seq = ++state.keyExtraSeq;
  let info = null;
  try {
    // 带上资料库自己的临时模式：不然「获取方式」的跳蚤价会和下面「跳蚤市场」区块对不上
    info = await api.keyInfo(id, state.mode);
  } catch (e) {
    info = null;
  }
  if (seq !== state.keyExtraSeq || $('#detail [data-price-item]')?.dataset.priceItem !== id) return;
  const box = document.getElementById('key-extra');
  if (!box) return;
  box.innerHTML = keyExtraHtml(info);
  wireKeyJump(box, id);
  const acquisition = box.querySelector('[data-key-acquisition]');
  if (acquisition) {
    const parent = $('#item-supply');
    parent.querySelector('[data-key-acquisition]')?.remove();
    acquisition.querySelector('h4')?.remove();
    if (acquisition.childElementCount) {
      const section = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = '钥匙刷新位置';
      section.append(summary,acquisition);
      parent.querySelector('.trade-source').before(section);
    }
    else acquisition.remove();
  }
}

/**
 * 「在地图上查看」：切到主窗口、换到那张图、把视野对准这个点。
 * 以前这里显示的是一串坐标 —— 玩家要的是"带我去看"，不是读数字。
 */
function keyJumpButton(mapId, point, group, label = '定位') {
  if (!mapId || !Number.isFinite(point?.x) || !Number.isFinite(point?.z)) return '';
  return '<button type="button" class="key-jump" data-jump-map="' + escapeHtml(mapId) + '" data-jump-group="' +
    group + '" data-jump-x="' + point.x + '" data-jump-z="' + point.z + '" title="' + escapeHtml(point.locationHint || '在大地图上临时高亮') + '">' +
    escapeHtml(label) + '</button>';
}

function wireKeyJump(box, keyId) {
  for (const btn of box.querySelectorAll('button[data-jump-map]')) {
    btn.addEventListener('click', function () {
      const id = btn.getAttribute('data-jump-map');
      const x = Number(btn.getAttribute('data-jump-x'));
      const z = Number(btn.getAttribute('data-jump-z'));
      if (!id || !Number.isFinite(x) || !Number.isFinite(z)) return;
      api.gotoMap?.({ id, x, z, keyId, group: btn.dataset.jumpGroup, keyName: itemById(keyId)?.name });
    });
  }
}

/** 开门和上交可能属于同一任务，分开显示用途，复用收集页的商人和任务入口。 */
function keyNeedRows(info) {
  const amount = row => ' ×' + countText(row.count) + (row.fir ? '（需战局内带出）' : '');
  const rows = (info.tasks || []).map(t => [collectTrader(t), collectTaskLink(t) + amount(t)]);
  for (const h of info.hideout || []) {
    const station = h.moduleId ? collectStationLink(h.moduleId, h.module) : escapeHtml(h.module);
    rows.push(['藏身处', station + ' Lv' + escapeHtml(h.level) + amount(h)]);
  }
  return rows;
}

function keyExtraHtml(info) {
  if (!info) return '<div class="detail-note">查不到用途与获取方式（数据文件缺失？）。</div>';
  const groups = Array.isArray(info.groups) ? info.groups : [];
  let html = '';

  // 购买、兑换和制作统一走物品获取渠道。这里只补带定位的钥匙点。
  const spawnGroups = Array.isArray(info.spawns) ? info.spawns : [];
  html += '<div data-key-acquisition><h4>获取方式</h4>';
  const eftSpawns = Array.isArray(info.spawnLocations) ? info.spawnLocations : [];
  const eftSpawnByMap = new Map();
  for (const s of eftSpawns) if (s && s.mapId) eftSpawnByMap.set(s.mapId, s);
  const spawnRows = spawnGroups.map(function (g) {
    return { mapId: g.mapId, mapName: g.mapName, count: g.count, points: g.points };
  });
  for (const s of eftSpawns) {
    if (!spawnRows.some(function (r) { return r.mapId === s.mapId; })) {
      spawnRows.push({ mapId: s.mapId, mapName: s.map, count: s.count || 1 });
    }
  }
  if (spawnRows.length) {
    const totalSpots = spawnRows.reduce(function (n, r) { return n + r.count; }, 0);
    html += '<h4>固定位置刷新（' + totalSpots + ' 处）</h4>';
    html += '<table class="mini-table"><thead><tr><th>地图</th><th>楼层</th><th class="num">点位</th></tr></thead><tbody>';
    for (const r of spawnRows) {
      const e = eftSpawnByMap.get(r.mapId);
      const fl = e && Array.isArray(e.floors) && e.floors.length ? e.floors.join('、') : '';
      const buttons = (r.points || []).map((p, i) =>
        keyJumpButton(r.mapId, p, 'wikiKey', '定位' + (r.count > 1 ? ' ' + (i + 1) : ''))).join('');
      html += '<tr><td>' + escapeHtml(r.mapName) + '</td><td>' + escapeHtml(fl) + '</td>' +
        '<td class="key-points">' + (buttons || (countText(r.count) + ' 处 · 无坐标')) + '</td></tr>';
    }
    html += '</tbody></table>';
  } else if (info.chanceSpots?.length || !info.acquire) {
    html += '<div class="detail-note">' + escapeHtml(chanceSpotsText(info.chanceSpots)) + '</div>';
  }

  // ---- 使用位置（原「用途」）----
  html += '</div>';
  const total = (info.usage || []).length;
  // 用户 2026-11-17："钥匙的使用位置，如果有的话加一个定位"。
  // 2026-11-15 曾经把这里的跳地图按钮全删掉（当时锁没坐标，点了没反应）；
  // 现在按**每条锁自己的坐标**给按钮 —— 有坐标才有，没坐标那行只写文字、写"无坐标"。
  // 同图多把锁拆成多行（每处一个定位按钮）；没坐标的按锁类型归并成一行，免得一排重复。
  // 用户 2026-11-17："主要是获取与使用位置" —— 用 eftarkov 的钥匙页补两件事：
  //   ① **楼层**（上游 maps-dump 的 locks 只有坐标，没有楼层）；
  //   ② 上游**根本没收录的图**（保险箱/容器那类锁不在 locks 里，比如"疗养院西楼 321 房间保险箱钥匙"），
  //      那些没有坐标，只能写"这张图 N 处"。
  const eftLocs = Array.isArray(info.locations) ? info.locations : [];
  const eftByMap = new Map();
  for (const l of eftLocs) if (l && l.mapId) eftByMap.set(l.mapId, l);
  const floorsOf = function (mapId) {
    const e = eftByMap.get(mapId);
    return e && Array.isArray(e.floors) && e.floors.length ? e.floors.join('、') : '';
  };

  const usageRows = [];
  for (const g of groups) {
    const noPos = [];
    for (const l of g.locks) {
      if (Number.isFinite(l.x) && Number.isFinite(l.z)) {
        usageRows.push({
          mapId: g.mapId, mapName: g.mapName, text: l.lockTypeText,
          needsPower: l.needsPower === true, x: l.x, z: l.z,
        });
      } else {
        noPos.push(l);
      }
    }
    if (noPos.length) {
      const typeCount = {};
      for (const l of noPos) typeCount[l.lockTypeText] = (typeCount[l.lockTypeText] || 0) + 1;
      usageRows.push({
        mapId: g.mapId, mapName: g.mapName,
        text: Object.keys(typeCount).map(function (t) { return t + ' ×' + typeCount[t]; }).join('、'),
        needsPower: noPos.some(function (l) { return l.needsPower; }),
      });
    }
  }
  // eftarkov 有、上游没有的图（保险箱/容器锁）：补一行，没有坐标就只能写处数
  const eftOnly = eftLocs.filter(function (l) {
    return l && l.mapId && !groups.some(function (g) { return g.mapId === l.mapId; });
  });
  for (const l of eftOnly) {
    // approx = 只知道「这把钥匙属于哪张图」，具体楼层/处数没查到（eftarkov 也没收录）。
    // 这时候写「1 处」就是编数据了 —— 写「至少 1 处」并说明原因。
    // world = 上游没有锁点、但 wiki 地图上标了这个点，由 tools/build-coords.js 换算成游戏坐标
    // （例：检查哨站钥匙）。有它就给「定位」按钮，没有就老实写「无坐标」。
    const w = Number.isFinite(l.world?.x) && Number.isFinite(l.world?.z) ? l.world : null;
    usageRows.push({
      mapId: l.mapId, mapName: l.map,
      x: w ? Number(w.x) : undefined,
      z: w ? Number(w.z) : undefined,
      text: l.approx
        ? '至少 1 处（只确认了地图，具体位置还没收录）'
        : (l.count || 1) + ' 处' + (w ? '（坐标取自 wiki 标记点）' : '（上游地图数据没收录，无坐标）'),
    });
  }
  const canJump = usageRows.some(function (r) { return r.x != null; });
  html += '<h4>开锁位置' + (total ? '（' + groups.length + ' 张图 / ' + total + ' 处）' : '') + '</h4>';
  if (!usageRows.length) {
    html += '<div class="detail-note">地图数据里没有这把钥匙的锁 —— 可能是任务钥匙、或只用来开容器/保险箱。</div>';
  } else {
    html += '<table class="mini-table"><thead><tr><th>地图</th><th>楼层</th><th>锁</th>'
      + (canJump ? '<th>定位</th>' : '') + '</tr></thead><tbody>';
    let lastMap = null;
    for (const r of usageRows) {
      const power = r.needsPower ? '<span class="cell-sub">需供电</span>' : '';
      // 同一张图连着几行时后面留空：重复五遍「海关」很吵
      const mapCell = r.mapName === lastMap ? '' : escapeHtml(r.mapName);
      lastMap = r.mapName;
      let jump = '';
      if (canJump) {
        jump = keyJumpButton(r.mapId, r, 'lock') || '<span class="cell-sub">无坐标</span>';
      }
      const floorCell = escapeHtml(floorsOf(r.mapId));
      const boxes = containersAt(info, r.mapId, r);
      const loot = boxes.length ? '<details><summary>门后可搜容器</summary>' +
        roomLootLines(boxes).map(t=>'<div>'+escapeHtml(t)+'</div>').join('') +
        '<small>'+escapeHtml(roomLootNote)+'</small></details>' : '';
      html += '<tr><td>' + mapCell + power + '</td><td>' + floorCell + '</td>'
        + '<td>' + escapeHtml(r.text) + loot + '</td>'
        + (canJump ? '<td>' + jump + '</td>' : '') + '</tr>';
    }
    html += '</tbody></table>';
  }

  // ---- 商人需求（和"用途"挨着：都是"这把钥匙有什么用"）----
  const needRows = keyNeedRows(info);
  if (info.doors?.length) {
    html += '<h4>任务开锁</h4><table class="mini-table" data-key-doors><tbody>';
    for (const task of info.doors) {
      html += '<tr><td>' + collectTrader(task) + '</td><td>' + collectTaskLink(task) +
        '</td><td>' + escapeHtml(task.status || '') + '</td></tr>';
    }
    html += '</tbody></table>';
  }
  if (needRows.length || !info.doors?.length) html += '<h4>商人需求</h4>';
  if (!needRows.length && !info.doors?.length) {
    html += '<div class="detail-note">暂无已收录的开锁、上交或藏身处需求。</div>';
  } else if (needRows.length) {
    html += '<table class="mini-table" data-key-needs><thead><tr><th>商人</th><th>需要什么</th></tr></thead><tbody>';
    for (const r of needRows) html += '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>';
    html += '</tbody></table>';
  }

  // ---- 获取（商人出售 / 跳蚤 / 交换）已挪到最前面，见函数开头 ----

  // 「固定位置刷新」已并入上面的「获取方式」（用户 2026-11-15 要求排列方式与信息卡一致），
  // 这里不再单独一节。没有固定点位、也没有商人/跳蚤/交换时，上面会写「随机刷出」。
  return html;
}

/** 坐标显示：保留 1 位小数，避免 "12.300000000000001" 这种 */
function fmtCoord(n) {
  const v = Number(n);
  return Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '—';
}

/* ---------- 7.5 藏身处 ---------- */

function hideoutModules() {
  const m = state.data.market;
  return (m && m.hideout && m.hideout.modules) || [];
}
function hideoutName(mod) {
  return HIDEOUT_NAMES[mod.normalizedName] || mod.normalizedName || mod.name || mod.id;
}
function hideoutCurrentLevel(mod) { return collectionLevels()[mod.normalizedName] ?? 0; }
function hideoutLevelCost(lv) {
  let sum = 0;
  for (const r of (lv && lv.requirements) || []) sum += priceById(r.item, state.collection.mode) * (r.count || 0);
  return sum;
}
function hideoutModuleRemaining(mod) {
  return remainingHideoutCost(mod, collectionLevels(), id => priceById(id, state.collection.mode));
}
function hideoutRemainingTotal() {
  return hideoutModules().reduce((sum, mod) => sum + hideoutModuleRemaining(mod), 0);
}

function facilityIconUrl(mod) {
  if (mod.normalizedName === 'christmas-tree') return 'app://data/hideout-icons/christmas-tree.webp';
  return mod.iconItem ? 'app://data/item-icons/' + mod.iconItem + '-icon.webp' : 'app://data/hideout-icons/' + mod.id + '.webp';
}
function hideoutIcon(mod, cls) {
  return libraryIconHtml(facilityIconUrl(mod), cls);
}

function planUpgrade(level, modules, now) {
  return hideoutLevelPlan(level, state.collection, modules, itemById, (item, mode) =>
    snapshotOffer(item, mode, now, cannotBuyOnFlea(item) || fleaQuote(item.p?.[mode]).offers === 0));
}

const facilityGoals = new Map();
let facilityIndex;
function facilityGoalKey(key) { return state.collection.mode + ':' + key; }
function goalTarget(key, levels) {
  const wanted = facilityGoals.get(facilityGoalKey(key));
  return levels.find(l=>l.level===wanted)?.level || levels[0]?.level || 0;
}
function goalPicker(key, levels) {
  if (!levels.length) return '';
  const current = goalTarget(key,levels);
  return '<label class="goal-level">目标 <select data-goal="'+escapeHtml(key)+'">'+levels.map((l,i)=>
    '<option value="'+l.level+'"'+(current===l.level?' selected':'')+'>'+(i ? '' : '下一级 · ')+l.level+' 级</option>').join('')+'</select></label>';
}
function planForLevels(levels,modules) {
  const mode = state.collection.mode, market = state.data.market;
  if (facilityIndex?.market !== market || facilityIndex.mode !== mode) {
    facilityIndex = { market,mode,index:goalRecipes(market,mode,recipeMode),tree:christmasTreeStationId(market,mode) };
  }
  const now = new Date().toISOString();
  return goalPlan(levels, {collection:state.collection,index:facilityIndex.index,context:state.offerContext,
    itemById,combine:state.hideoutCombineRub !== false,planUpgrade:level=>planUpgrade(level,modules,now),
    gate:(recipe,kind)=>kind==='craft' && facilityIndex.tree && recipe.stationId===facilityIndex.tree && christmasGate(recipe,mode)?.hint});
}
function facilityMeter(dep) {
  if (!dep.mod) return '<span>未知设施 · '+dep.level+' 级</span>';
  return '<button type="button" class="goal-part" data-act="open-unlock" data-kind="station" data-id="'+
    escapeHtml(dep.mod.id)+'">'+hideoutIcon(dep.mod)+'<span>'+escapeHtml(hideoutName(dep.mod))+
    stockProgress({total:dep.current,totalRequired:dep.level},{compact:true})+'</span></button>';
}
function gapMeter(item,progress,money = false) {
  const id = item?.id;
  return '<div class="goal-part">'+(id && !money ? '<button class="gap-material" type="button" data-act="material-preview" aria-label="'+
    escapeHtml(item.name)+'" data-id="'+escapeHtml(id)+'">'+itemIconHtml(item)+'</button>' :
    item ? itemIconHtml(item) : '<strong>'+(money ? '₽' : '？')+'</strong>')+
    stockProgress(progress,{rub:money,compact:!money,uncapped:money})+'</div>';
}
function gapPreview(plan,limit,detail=false) {
  const parts = plan.dependencies.map(facilityMeter);
  const cash = plan.budget;
  const all = detail ? plan.gaps : plan.rows.filter(row=>row.stock.missing && row.req.item!==RUB_ID);
  for (const row of all) parts.push(gapMeter(row.item,detail && row.separate || row.progress));
  const amount = detail ? cash : plan.rubles;
  if (amount && (detail || amount > plan.total)) parts.push(gapMeter(itemById(RUB_ID),{total:plan.total,totalRequired:amount},true));
  if (!parts.length) return '<span class="goal-ready">'+(plan.missing ? '可直接制作或兑换' : '材料已齐')+'</span>';
  return '<div class="goal-parts">'+parts.slice(0,limit).join('')+(parts.length>limit ? '<b>+'+(parts.length-limit)+'</b>' : '')+'</div>';
}
function editFacility(f) {
  const dialog = document.createElement('dialog');
  dialog.className = 'edit-facility';
  dialog.setAttribute('aria-label',f.name+'等级');
  dialog.innerHTML = '<form method="dialog"><b>设置等级</b><button aria-label="关闭">×</button></form><div></div>';
  document.body.append(dialog);
  dialog.onclose = ()=>dialog.remove();
  mountHideoutGrid(dialog.lastChild,[f],collectionLevels(),{clear:true,stashLocked:state.collection.stashLocked,
    onChange: (key, value)=>{
      dialog.close();
      return collectionAction(mode=>api.updateHideoutLevels(mode,{[key]:value}));
    }});
  dialog.showModal();
}
function bindFacilityOwner() {
  const owners = state.facilityOwners;
  bindNeedOwner($('#facility-owner'), owners.peers, owners.peer?.id, id => {
    owners.select(id);
    state.pages['peer-hideout'] = 1;
    renderHideout();
    $('#facility-owner').focus({ preventScroll:true });
  });
}

function peerMaterial(req, peer) {
  const item = itemById(req.itemId);
  const label = escapeHtml(item?.name || req.itemId), id = escapeHtml(req.itemId);
  const name = item ? '<button type="button" class="upgrade-item" data-act="material-preview" data-id="'+id+'">'+
    itemIconHtml(item)+'<span data-item-copy="'+label+'">'+label+'</span></button>'+copyNameButton(item.name,item.short) : label;
  return '<div class="peer-material"><span>'+name+'</span><strong>'+
    (req.known === true ? '还缺 ' : '总需 ')+num(req.count)+'</strong>'+
    '<button type="button" data-act="squad-carry" data-squad-carry="'+id+'" data-peer="'+escapeHtml(peer.id)+'"'+
    (req.fir ? ' disabled title="需要队友在战局中找到">需战局中找到' : '>'+(peer.offline ? '备货' : '代带'))+'</button></div>';
}

async function preparePeerMaterial(el) {
  const peer = state.facilityOwners.peer;
  if (state.tab !== 'hideout' || !peer || peer.id !== el.dataset.peer || el.disabled) return;
  const row = peer.hideout?.find(r => r?.itemId === el.dataset.squadCarry && r.fir === false && r.count > 0);
  if (!row) return;
  const status = $('#list-host .collection-status');
  status.textContent = '';
  el.disabled = true;
  try {
    if (await openSquadCarry(api,peer,row) === false) status.textContent = '需求已变化，请重新核对。';
  } catch { status.textContent = '打开代带清单失败，请重试。'; }
  finally { el.disabled = false; }
}

function renderPeerHideout(peer, tools) {
  const { levels, rows } = peerFacilities(peer, hideoutModules());
  const q = queryTokens(state.q);
  for (const r of rows) {
    r.name = r.mod ? hideoutName(r.mod) : r.key;
    if (r.mod) r.icon = facilityIconUrl(r.mod);
  }
  const visible = rows.filter(r => !q || matchText(r.name,q) || matchText(r.key,q) ||
    r.needs.some(n => matchText(itemById(n.itemId)?.name || n.itemId,q)));
  const columns = [
    { key:'name', label:'设施', sortDir:'asc', cell:r => '<span class="library-item" data-peer-facility="'+escapeHtml(r.key)+'">'+
      (r.mod ? hideoutIcon(r.mod) : '')+escapeHtml(r.name)+'</span>' },
    { key:'current', label:'当前等级', align:'num', cell:r => r.current == null ? '未知' :
      (r.current+' 级'+(r.max ? ' · 已升满' : '')) },
    { key:'needs', label:'各级升级材料', sortable:false, cell:r => {
      if (!r.needs.length) return r.max ? '已升满' : peer.hideout == null ? '未共享材料' : '未报告材料缺口';
      return r.needs.map((need,i) => (r.needs[i-1]?.level === need.level ? '' :
        '<div class="peer-stage">升至 '+need.level+' 级</div>')+peerMaterial(need,peer)).join('');
    } },
  ];
  hideDetail();
  renderList({ tabId:'peer-hideout', columns, rows:visible, defaultSort:{key:'name',dir:'asc'}, keyOf:r=>r.key,
    tools:tools+'<span>只读 · 总需未扣除队友库存</span><span class="collection-status" role="status"></span>',
    emptyText:rows.length ? '没有匹配的设施或材料。' : peer.hideout == null ? '队友未共享藏身处。' : '暂无共享材料，设施等级未知。' });
  bindFacilityOwner();
  // 只读栏仍用公共设施顺序，点击定位到共享材料，绝不进入本人的等级编辑器。
  if (rows.length) mountLibraryFacilities(rows, levels, f => {
    const tr = $('#list-host').querySelector('[data-peer-facility="'+CSS.escape(f.key)+'"]')?.closest('tr');
    tr?.scrollIntoView({block:'center'});
    tr?.focus({preventScroll:true});
  }, peer.id);
}

function renderHideout() {
  const owner = '<label>查看 <select id="facility-owner" aria-label="查看藏身处"></select></label>';
  if (state.facilityOwners.peer) return renderPeerHideout(state.facilityOwners.peer, owner);
  const q = queryTokens(state.q);
  const rows = [], facilities = [], goals = [];
  const modules = new Map(hideoutModules().map(mod=>[mod.id,mod]));
  const filter = state.filters.hideoutStatus || '';
  for (const mod of modules.values()) {
    const name = hideoutName(mod), key=mod.normalizedName;
    const current = hideoutCurrentLevel(mod);
    const levels = unfinishedLevels(mod,collectionLevels());
    const target = goalTarget(key,levels);
    const selected = levels.filter(l=>l.level<=target);
    goals.push(...selected);
    const plan = levels.length ? planForLevels(selected,modules) : null;
    const status = !plan ? 'max' : plan.dependencies.length || plan.missing ? 'blocked' : 'available';
    const maxLevel = Math.max(0,...mod.levels.map(l=>l.level));
    facilities.push({key,name,icon:facilityIconUrl(mod),maxLevel,locked:!!plan?.dependencies.length && !current});
    if (q && !(matchText(name,q) || matchText(key,q))) continue;
    if (filter && (filter.startsWith('hide-') ? status === filter.slice(5) : status !== filter)) continue;
    rows.push({key,mod,name,status,levels,current,maxLevel,plan,remaining:plan?.budget || 0});
  }
  const columns = [
    {key:'name',label:'设施',sortDir:'asc',value:r=>r.name,cell:r=>'<span class="library-item">'+hideoutIcon(r.mod)+
      '<span class="cell-name">'+escapeHtml(r.name)+'</span></span>'},
    {key:'current',label:'等级',value:r=>r.current,cell:r=>stockProgress({totalRequired:r.maxLevel,total:r.current},{compact:true})+goalPicker(r.key,r.levels)},
    {key:'status',label:'升级缺口',sortable:false,cell:r=>r.plan ? gapPreview(r.plan,state.hideoutTopThree===false ? Infinity : 3) : '已升满'},
    {key:'remaining',label:'所需卢布',value:r=>r.remaining,cell:r=>r.plan?.budget ? stockProgress({totalRequired:r.plan.budget,total:r.plan.total},{rub:true,uncapped:true}) : '—'},
  ];
  const total = planForLevels(goals,modules);
  const tools = collectionTools('hideout','<span class="goal-total">剩余总造价'+stockProgress({totalRequired:total.budget,total:total.total},{rub:true,uncapped:true})+'</span>')+
    '<label>状态 '+selectHtml('f-hideout-status',[
      {value:'hide-max',label:'未满级'},{value:'available',label:'可升级'},{value:'blocked',label:'有缺口'},
      {value:'max',label:'已满级'},{value:'hide-blocked',label:'无缺口'}],filter,'全部')+'</label>'+
    '<label><input type="checkbox" id="facility-all"'+(state.hideoutTopThree===false?' checked':'')+'>显示全部缺口</label>';
  renderList({tabId:'hideout',columns,rows,defaultSort:{key:'remaining',dir:'desc'},tools:owner+tools,
    keyOf:r=>r.key,selectedKey:state.sel.hideout,emptyText:'没有匹配的设施。',
    onSelect:r=>{state.sel.hideout=r.key;showHideoutDetail(r.key);}});
  bindFacilityOwner();
  mountLibraryFacilities(facilities,collectionLevels(),editFacility);
  listPages.get('hideout').nodes = [...$('#list-host').childNodes];
  if (rows.some(r=>r.key===state.sel.hideout)) showHideoutDetail(state.sel.hideout);
  else if (!$('#detail').classList.contains('hidden')) hideDetail();
}
function mountLibraryFacilities(facilities,levels,onSelect,owner='') {
  const host = $('#list-host');
  let grid = host.querySelector('.library-facilities');
  if (!grid) {
    grid = document.createElement('div');
    grid.className = 'library-facilities';
    host.append(grid);
  }
  const key = JSON.stringify([owner,facilities.map(f=>[f.key,f.name,f.icon,f.maxLevel,f.locked]),levels]);
  if (grid.dataset.state !== key) {
    grid.dataset.state = key;
    mountHideoutGrid(grid,facilities,levels,{onSelect});
    grid.onwheel = e=>{
      if (e.deltaX || !e.deltaY || grid.scrollWidth<=grid.clientWidth) return;
      grid.scrollLeft+=e.deltaY;
      e.preventDefault();
    };
  }
}
function acquisitionLine(opt) {
  const title = opt.kind==='craft' ? '制作 · '+stationLabel(opt.recipe.stationId) :
    opt.kind==='barter' ? '兑换 · '+traderName(opt.recipe.traderId || opt.recipe.trader) :
    opt.kind==='trader' ? traderName(opt.mats[0].traderId) : '跳蚤市场';
  const text = escapeHtml(title)+' ×'+num(opt.count)+'　'+(opt.price==null?'缺原料':rub(opt.price))+
    (opt.duration?' · '+escapeHtml(fmtDuration(opt.duration)):'')+(opt.locked?' · 未解锁':'');
  if (!opt.recipe) return '<span>'+text+'</span>';
  const mats = opt.mats.map(m=>({item:m.item,count:m.count,name:m.item?.name||m.id,tool:m.tool}));
  return '<details class="goal-option"><summary>'+text+'</summary>'+recipeItems(mats)+
    '<button type="button" data-act="recipe-detail" data-kind="'+opt.kind+'" data-id="'+escapeHtml(opt.recipe.id)+'">查看配方 ›</button></details>';
}
function showHideoutDetail(norm) {
  const list = hideoutModules(), mod = list.find(m=>m.normalizedName===norm);
  if (!mod) { hideDetail(); return; }
  const modules = new Map(list.map(m=>[m.id,m]));
  const levels = unfinishedLevels(mod,collectionLevels()), target = goalTarget(norm,levels);
  const selected = levels.filter(l=>l.level<=target);
  const plan = planForLevels(selected,modules);
  let html = '<div class="detail-title facility-title">'+hideoutIcon(mod,'big')+'<div><div class="detail-name">'+escapeHtml(hideoutName(mod))+
    '</div>'+goalPicker(norm,levels)+'</div></div>';
  if (!levels.length) return showDetail(html+'<div class="detail-note">已升满</div>');
  const only = lsGet('library.hideout.gaps','0')==='1';
  function section(part,limit,primary) {
    const time = limit.reduce((sum,lv)=>sum+(lv.constructionTime||0),0);
    let body = '<section class="level-block facility-stage"><div class="level-head"><b class="lv-title">'+
      (limit.length>1 ? limit[0].level+' – ' : '')+limit.at(-1).level+' 级</b>'+
      (time ? '<span>建造 '+escapeHtml(fmtDuration(time))+'</span>' : '')+
      (primary ? '<label><input type="checkbox" data-act="hide-ready"'+(only?' checked':'')+'>只看缺口</label>' : '')+'</div>'+
      '<div class="upgrade-plan" data-upgrade-plan>'+gapPreview(part,Infinity,true)+'</div>';
    for (const r of part.rows) {
      const money = r.req.item === RUB_ID;
      const ready = !r.stock.missing;
      const label = escapeHtml(r.item?.name || (money ? '卢布' : r.req.item));
      const name = r.item && !r.stock.currency ? '<button type="button" class="upgrade-item" data-act="material-preview" data-id="'+escapeHtml(r.req.item)+'">'+
        itemIconHtml(r.item)+'<span data-item-copy="'+label+'">'+label+'</span></button>'+copyNameButton(r.item.name,r.item.short) : (r.item?itemIconHtml(r.item):'')+label;
      const hint = r.req.gold ? '需战局中找到'+(r.options.some(o=>o.kind==='craft')?'或自行制作':'') : r.emptyCheck ? '交付前清空容器' : '';
      body += '<div class="goal-material'+(ready?' req-done':'')+'"><div>'+name+(hint?'<small>'+hint+'</small>':'')+'</div>'+
        stockProgress(r.progress,{rub:money,uncapped:money})+'<div class="goal-options">'+r.options.map(acquisitionLine).join('')+
        (!ready && !r.options.length && !r.stock.currency ? escapeHtml(r.reason||'战局搜集') : '')+'</div></div>';
    }
    return body+'</section>';
  }
  html += section(plan,selected,true);
  for (const lv of levels.filter(l=>l.level>target)) {
    const cumulative = levels.filter(l=>l.level<=lv.level);
    html += '<details class="goal-later"><summary>升至 '+lv.level+' 级</summary>'+section(planForLevels(cumulative,modules),cumulative,false)+'</details>';
  }
  showDetail(html);
}
document.addEventListener('change',e=>{
  const el=e.target;
  if (el.matches('[data-act="hide-ready"]')) {
    lsSet('library.hideout.gaps',el.checked?'1':'0');
    return;
  }
  if (el.id==='f-hideout-status') {
    changeLibraryFilter('hideoutStatus',el.value);
    return renderHideout();
  }
  if (el.id==='facility-all') {
    state.hideoutTopThree = !el.checked;
    void api.setConfig({hideoutTopThree:state.hideoutTopThree});
  } else if (el.matches('[data-goal]')) {
    facilityGoals.set(facilityGoalKey(el.dataset.goal),Number(el.value));
  } else return;
  void render(true);
});

/* ---------- 技能与角色进度 ---------- */

function renderSkills() {
  const host = $('#list-host');
  const category = state.filters.skillGroup || '';
  const rows = matchSkills(state.skillQuery, category, state.sel.skills);
  const selected = rows.find(s => s.id === state.sel.skills);
  const context = state.playerContexts.get(state.mode);
  host.innerHTML = skillListHtml(rows, category, selected?.id, context?.playerStatus?.skills);
  if (selected) showSkill(selected);
  else { hideDetail(); host.scrollTop = 0; }
}

function showSkill(skill) {
  state.sel.skills = skill.id;
  $('#list-host .sk-card[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
  const card = $('#list-host [data-skill-id="' + skill.id + '"]');
  card?.setAttribute('aria-pressed', 'true');
  showDetail(skillDetailHtml(skill, state.playerContexts.get(state.mode), state.data.quests, HIDEOUT_NAMES));
  card?.scrollIntoView({ block:'nearest' });
}

function editSkill(id) {
  const row = $('#list-host [data-skill="' + id + '"]');
  if (!row) return;
  for (let node = row.closest('details'); node; node = node.parentElement.closest('details')) node.open = true;
  row.querySelector('[name=skillLevel]')?.focus();
  row.scrollIntoView({ block:'nearest' });
}

function renderPlayerStatus() {
  hideDetail();
  const host = $('#list-host');
  const mode = state.mode;
  // 查技能后返回同一角色时复用原表单，避免丢失尚未保存的经验和商人输入。
  if (mountedPlayerEditor?.mode === mode && mountedPlayerEditor.returnFromSkills) {
    mountedPlayerEditor.returnFromSkills = false;
    host.replaceChildren(mountedPlayerEditor.element);
  }
  if (mountedPlayerEditor?.mode === mode && mountedPlayerEditor.element.parentElement === host) return;
  const context = state.playerContexts.get(mode);
  if (!context) {
    host.innerHTML = '<div class="placeholder">暂时无法读取角色状态。<button type="button" data-act="retry-player-status">重试</button></div>';
    return;
  }
  const element = mountPlayerStatusEditor(host, { mode, context, api, traderName, onSaved(saved) {
    // A save can finish after another mode or tab has already been opened.
    state.playerContexts.set(mode, saved);
    if (state.mode === mode && (PRICE_TABS.includes(state.tab) || OFFER_TABS.includes(state.tab) || state.tab === 'skills')) render();
  } });
  mountedPlayerEditor = { mode, element };
}

function offerTools() {
  return '<label><input type="checkbox" data-act="only-unlocked"' + (state.onlyUnlocked ? ' checked' : '') +
    '> 仅已解锁</label><button type="button" data-act="open-player-status">编辑角色状态</button>';
}

const UNLOCK_COLUMN = {
  key: 'unlock', label: '解锁条件', sortable: false,
  cell: ({ missing }) => {
    if (!missing.length) return '<span class="unlocked-label">已解锁</span>';
    return '<ul class="missing-unlocks">' + missing.map(({ type, id, level, hint, onStart }) => {
      const task = type === 'task' && state.data.quests?.get(id);
      const message = type === 'station' ? stationLabel(id) + ' Lv ' + level
        : type === 'trader' ? traderName(id) + ' LL ' + formatTraderLevel(level)
          : type === 'pmc' ? '跳蚤需要 PMC Lv ' + level
          : type === 'task' ? (onStart ? '接取任务 · ' : '完成任务 · ') + (task ? globalThis.AquaDisplayNames.taskName(task) : Object.keys(holidayIds).find(k=>holidayIds[k]===id) || '查看详情')
            : type === 'christmas-tree' ? hint
            : type === 'peace-market' ? '维和者全局任务进度请在游戏内核对'
            : type === 'offer-unknown' ? '报价缺少解锁条件'
              : '角色进度暂不可用';
      const current = type === 'station' ? state.offerContext?.hideoutLevels?.[id] :
        type === 'trader' ? state.offerContext?.playerStatus?.traders?.[id]?.level : null;
      const short = ['craft','barter'].includes(state.tab) && (type === 'station' || type === 'trader');
      let content = escapeHtml(short ? (current == null ? '录入等级' : '当前 '+current+' 级') : message);
      if (type === 'trader' || type === 'pmc' || (type === 'station' && hideoutModules().some(module => module.id === id))) {
        content = '<button type="button" class="requirement-link" data-act="open-unlock" data-kind="' + type +
          '" data-id="' + escapeHtml(id) + '">' + content + '</button>';
      } else if (type === 'task' && /^[a-f0-9]{24}$/i.test(id)) {
        content = '<button type="button" class="requirement-link" data-act="map-detail" data-kind="task" data-id="' +
          escapeHtml(id) + '">' + content + ' ↗</button>';
        if (!['craft','barter'].includes(state.tab)) content += wikiButtonsHtml(taskWikiOptions(task || { id }), 'requirement-link');
      }
      return '<li>' + content + '</li>';
    }).join('') + '</ul>';
  },
};

function traderOfferCell(row, context) {
  const player = context?.playerStatus?.traders?.[traderIdFor(row.traderId)];
  const level = formatTraderLevel(player?.level);
  const standing = player?.standing ?? '—';
  return escapeHtml(row.trader) +
    '<span class="cell-sub">当前 LL ' + (level || '—') + ' · 声望 ' + escapeHtml(standing) + '</span>';
}

function stationLabel(stationId) {
  const mod = hideoutModules().filter(function (m) { return m.id === stationId; })[0];
  return mod ? hideoutName(mod) : (stationId || '—');
}
function pmcLabel(level) {
  return level == null ? 'PMC 等级未设置' : 'PMC Lv ' + countText(level);
}
function fleaBadge(reason) {
  return reason ? '<span class="flea-warning">' + escapeHtml(reason) + '</span>' : '';
}
function materialTools() {
  const choices = [['all','全部','显示所有配方'],['ready','库存够用','设施或商人已解锁，仓库够一批，含工具'],
    ['reachable','可补齐','已解锁，库存足够或能从商人及跳蚤买齐。限购余量需自行确认']];
  return '<div class="recipe-switch" role="group" aria-label="备料">' + choices.map(([key,text,hint]) =>
    '<button type="button" data-act="recipe-access" data-value="'+key+'" aria-pressed="'+((state.recipeAccess || 'all') === key)+
    '" title="'+hint+'">'+text+'</button>').join('') + '</div>' +
    '<label class="recipe-flag" title="按当前设施、商人和已完成任务判断"><input type="checkbox" data-act="only-unlocked"' +
    (state.recipeAccess && state.recipeAccess !== 'all' ? ' checked disabled' : state.onlyUnlocked ? ' checked' : '') +
    '>仅已解锁</label><button type="button" class="recipe-profile" data-act="open-player-status" title="编辑角色状态">'+
    pmcLabel(state.offerContext?.playerStatus?.pmcLevel)+' ↗</button>';
}
function copyNameButton(name, short) {
  const term = fleaSearchTerm({ name, short });
  const title = escapeHtml(name);
  return '<button type="button" class="copy-name" data-act="copy-name" data-name="' + title +
    '" data-term="' + escapeHtml(term) + '" title="' + escapeHtml(fleaCopyHint(term)) +
    '" aria-label="复制' + title + '">复制</button>';
}
function recipeItems(list, material = false) {
  if (!list?.length) return '<span class="muted">无</span>';
  return '<div class="recipe-items">' + list.map(row => {
    const id = escapeHtml(row.item?.id || '');
    const title = escapeHtml(row.name);
    const label = escapeHtml(row.item?.short || row.name);
    const held = row.held == null ? '—' : countText(row.held);
    const gap = row.gap > 0 ? '缺 '+countText(row.gap) : '';
    const channel = row.source === 'stock' ? '✓ 齐备' : row.source === 'trader' ? traderName(row.traderId)+'直购'
      : row.source === 'flea' ? '跳蚤' : row.reason;
    const help = material ? [row.tool && '工具，不消耗，不计入材料成本', row.held != null && !row.recorded && '库存未录，按 0 估算',gap, channel,
      row.buyUnit && rub(row.buyUnit)+'/件'].filter(Boolean).join(' · ') : '';
    return '<div class="recipe-item '+(material ? 'recipe-mat '+row.source : 'recipe-output')+'">'+
      '<button type="button" class="library-item" data-act="item-detail" data-id="'+id+'" title="'+title+
      (help ? ' · '+escapeHtml(help) : '')+'"'+(id ? '' : ' disabled')+'>'+
      (row.tool ? '<span class="recipe-tool" title="工具可重复使用，不计入材料成本">'+itemIconHtml(row.item)+'</span>' : itemIconHtml(row.item))+
      '<span class="recipe-name" data-item-copy="'+title+'">'+(material ? label : title)+'</span>'+
      '<b>'+(material ? held+' / ' : '×')+countText(row.count)+(row.tool ? ' · 工具' : '')+'</b>'+
      (material ? '<small>'+escapeHtml([gap,channel].filter(Boolean).join(' · '))+'</small>' : '')+'</button>'+
      copyNameButton(row.name,row.item?.short)+'</div>';
  }).join('')+'</div>';
}

function recipeSummary(recipe, context, checkStock = true) {
  const inputs = (recipe.require || []).map(r => {
    const item = itemById(r.item);
    return { id:r.item, unit:priceById(r.item,state.mode), item, name:item?.name || r.item, count:r.count, tool:!!r.tool };
  });
  const access = checkStock ? recipeAccess(inputs,state.mode,context,context?.cashSnapshot) : { mats:inputs };
  const filter = state.recipeAccess;
  if (checkStock && ((filter === 'ready' && !access.ready) || (filter === 'reachable' && !access.reachable))) return null;
  let cost = 0, value = 0, complete = true;
  for (const m of access.mats) {
    if (m.tool) continue;
    if (!(m.unit > 0)) complete = false;
    cost += m.unit * (m.count || 0);
  }
  const rewards = (recipe.reward || []).map(r => {
    const item = itemById(r.item);
    const unit = priceById(r.item,state.mode);
    if (!(unit > 0)) complete = false;
    value += unit * (r.count || 0);
    return { item, name:item?.name || r.item, count:r.count };
  });
  return { ...access, cost, value, rewards, profit:complete ? value-cost : null, complete };
}

function recipeTime(seconds) {
  const h = Math.floor(seconds/3600), m = Math.floor(seconds/60)%60, s = seconds%60;
  return [h && h+' 小时', m && m+' 分', s && s+' 秒'].filter(Boolean).join(' ') || '即时';
}

function recipeBudget(row) {
  const label = row.missingCount == null ? '库存未知' : row.ready ? '库存齐备' :
    row.reachable ? '补购 '+rub(row.materialBuyCost) : '还缺 '+row.missingCount+' 种';
  const profit = row.complete ? '<span class="chg '+(row.profit >= 0 ? 'up' : 'down')+'">'+rub(row.profit)+'</span>' : '—';
  return '<div class="recipe-budget"><b class="'+(row.ready?'covered':row.reachable?'available':'shortage')+'">'+escapeHtml(label)+'</b>'+
    (row.toolBuyCost > 0 ? '<span>另购工具 '+rub(row.toolBuyCost)+'</span>' : '')+
    '<details><summary>毛利 '+profit+'</summary>'+
    (row.complete ? '材料 '+rub(row.cost)+'<br>产出 '+rub(row.value)+(row.hours ? '<br>每小时 '+rub(row.perHour) : '') :
      '缺少完整报价')+'</details></div>';
}

function recipeCondition(row) {
  const where = row.station ? row.station+' '+row.stationLevel+' 级' : row.trader+' '+row.level+' 级';
  const done = row.taskIds.filter(id => !row.missing.some(m=>m.type==='task' && m.id===id));
  return '<div class="recipe-gate"><b>'+escapeHtml(where)+'</b>'+
    (row.craftIndex == null ? '' : '<div class="recipe-switch"><button type="button" data-act="favorite-craft" data-mode="'+
      escapeHtml(state.mode)+'" data-index="'+row.craftIndex+'" data-id="'+escapeHtml(row.recipeId || '')+
      '" aria-pressed="'+row.favorite+'" title="收藏后，仓库优先满足任务和藏身处需求，其余消耗材料默认保留">'+
      (row.favorite ? '★ 已收藏' : '☆ 收藏配方')+'</button></div>')+
    (row.station ? '<span>'+escapeHtml(recipeTime(row.duration))+'</span>' : '')+
    (row.missing.length ? UNLOCK_COLUMN.cell(row) : '<span class="unlocked-label">已解锁</span>')+
    done.map(id=>taskShortcut(id,'✓ ')).join('')+'</div>';
}

function taskShortcut(id, prefix = '') {
  const task = state.data.quests?.get(id);
  const name = task ? globalThis.AquaDisplayNames.taskName(task) : Object.keys(holidayIds).find(key=>holidayIds[key]===id);
  if (!/^[a-f0-9]{24}$/i.test(id)) return escapeHtml(prefix+(name || '任务待核实'));
  return '<button type="button" data-act="map-detail" data-kind="task" data-id="'+id+'" class="requirement-link">'+
    escapeHtml(prefix+(name || '查看任务'))+' ↗</button>';
}

function recipeColumns(craft) {
  const condition = [
    {key:'unlock', label:craft ? '设施名称' : '商人名称', sortDir:'asc', value:r=>r.station || r.trader},
    {key:craft ? 'stationLevel' : 'level', label:craft ? '设施等级' : '商人等级'},
  ];
  const budget = [
    {key:'profit', label:'整批毛利'},
    {key:'missingCount', label:'缺料种数', sortDir:'asc'},
    {key:'buyCost', label:'材料补购金额', sortDir:'asc', value:r=>r.materialBuyCost ?? r.buyCost},
    {key:'cost', label:'材料成本', sortDir:'asc', value:r=>r.complete ? r.cost : null},
    {key:'value', label:'产出价值', value:r=>r.complete ? r.value : null},
  ];
  if (craft) {
    condition.push({key:'hours', label:'制作耗时', sortDir:'asc'});
    budget.push({key:'perHour', label:'每小时毛利'});
  }
  return [
    { key:'mats', label:'材料 · 持有 / 需要', sortable:false, cell:r=>recipeItems(r.mats,true) },
    { key:'unlock', label:craft ? '制作条件' : '兑换条件', sorts:condition, cell:recipeCondition },
    { key:'reward', label:craft ? '产出' : '换取', sorts:[
      {key:'reward', label:craft ? '产出名称' : '换取名称', sortDir:'asc', value:r=>r.rewards[0]?.name},
      {key:'rewardCount', label:craft ? '产出数量' : '换取数量', value:r=>r.rewards[0]?.count},
    ], cell:r=>recipeItems(r.rewards) },
    { key:'profit', label:'备料与毛利', sorts:budget, cell:recipeBudget },
  ];
}

// 窄窗会收起表头，工具栏和合并列须共用指标、默认方向和当前选择。
function sortPicker(columns, sort, column) {
  const id = column ? 'column-'+column.key : 'recipe';
  const groups = columns.filter(c=>c.sorts);
  const active = groups.flatMap(c=>c.sorts).find(o=>o.key===sort.key);
  const metric = active || groups[0].sorts[0];
  const dir = active ? (sort.dir==='asc' ? 'desc' : 'asc') : metric.sortDir || 'desc';
  const hint = escapeHtml('按'+metric.label+(dir==='asc'?'升序':'降序')+'排列');
  const options = groups.map(c=>{
    const list = c.sorts.map(o=>'<option value="'+escapeHtml(o.key)+'" data-dir="'+(o.sortDir || 'desc')+'"'+
      (o===active?' selected':'')+'>'+escapeHtml(o.label)+'</option>').join('');
    return column ? list : '<optgroup label="'+escapeHtml(c.label)+'">'+list+'</optgroup>';
  }).join('');
  return '<span class="sort-picker"><select id="'+escapeHtml(id)+'-sort" data-act="'+(column?'column-sort':'recipe-sort')+
    '" aria-label="'+escapeHtml((column?.label || '配方')+'排序指标')+'">'+
    (active?'':'<option value="" disabled selected>排序</option>')+options+'</select>'+
    '<button type="button" id="'+escapeHtml(id)+'-dir"'+(column?'':' data-act="recipe-dir"')+
    ' aria-label="'+hint+'" title="'+hint+'">'+(active ? (sort.dir==='asc'?'▲':'▼') : '↕')+'</button></span>';
}

function toggleFavoriteCraft({ mode, index, id }) {
  const crafts = state.data.market?.crafts;
  const recipe = crafts?.[index];
  // 切换模式或价格刷新时，旧列表可能还在等新数据，不能把旧行写进新档。
  if (state.tab !== 'craft' || mode !== state.mode || !recipe || (recipe.id || '') !== id) return;
  const scope = recipeMode(mode, crafts);
  if (recipe.mode && recipe.mode !== scope) return;
  const store = currentFilters();
  const favoriteCrafts = globalThis.SunMapCraftFavorites.toggleFavorite(crafts, scope, store.filters.favoriteCrafts || [], recipe);
  store.saveFilters({ favoriteCrafts });
  renderKeepCollectionScroll(true);
}

function renderCraft() { renderRecipes(true); }
function renderBarter() { renderRecipes(false); }
// 历史参考独立于当前配方数组，不能参与收藏、备料、解锁、排序、计价或利润计算。
function previousRecipesHtml(craft, filter, query) {
  if (!state.libraryLegacyRecipes) return '';
  const baseline = state.data.marketBaseline;
  if (state.mode === 'pvps') return '<div>未收录 S1 赛季服配方。</div>';
  const archive = baseline?.season === 2 && baseline.previousRecipes?.[state.mode];
  if (!archive) return '<div>S1 旧配方快照不可用。</div>';
  const list = [];
  for (const [index,tools = []] of archive.rows) {
    const row = baseline.inputs[state.mode][index];
    if (!row) continue;
    const [kind,vendor,level,product,units,materials] = row;
    if (kind !== (craft ? 'craft' : 'trade') || (filter && vendor !== filter)) continue;
    const location = craft ? stationLabel(vendor) : traderName(vendor);
    const name = id=>itemById(id)?.name || archive.labels[id] || '未收录物品';
    const inputs = [...materials,...tools];
    if (query && ![location,name(product),...inputs.map(([id])=>name(id))].some(label=>matchText(label,query))) continue;
    const text = ([id,n])=>'<span data-item-copy="'+escapeHtml(name(id))+'">'+escapeHtml(name(id))+'</span> ×'+countText(n);
    list.push('<li><b>'+escapeHtml(location)+' '+countText(level)+' 级</b>　'+materials.map(text).join('、')+
      (tools.length ? '　工具 '+tools.map(text).join('、') : '')+' → '+text([product,units])+'</li>');
  }
  if (!list.length) return '';
  return '<details class="legacy-recipes"><summary>S1 旧'+(craft ? '制作' : '交换')+'配方 · 只读参考（'+list.length+
    '）</summary><p>S2 快照未收录以下配方。仅按设施、商人和搜索词筛选，库存、收藏和收益均按当前配方计算。</p><ol>'+
    list.join('')+'</ol></details>';
}
function renderRecipes(craft) {
  const mk = state.data.market || {};
  const q = queryTokens(state.q);
  const tab = craft ? 'craft' : 'barter';
  const entries = (craft ? mk.crafts : mk.barters) || [];
  const field = craft ? 'station' : 'trader';
  const filter = state.filters[field];
  const context = state.offerContext;
  const vendors = new Set(), rows = [];
  const treeId = craft && mk.hideout && christmasTreeStationId(mk, state.mode);
  const tableMode = recipeMode(state.mode, entries);
  const favorites = craft && state.favoriteCrafts?.length
    ? globalThis.SunMapCraftFavorites.favoriteMatches(entries, tableMode, state.favoriteCrafts) : new Map();
  for (const [index, recipe] of entries.entries()) {
    if (recipe.mode && recipe.mode !== tableMode) continue;
    const vendor = craft ? recipe.stationId : recipe.traderId;
    vendors.add(vendor);
    // 任务跳转的目标必须可见，保留玩家原本的筛选，下一次浏览仍沿用。
    const targeted = state.pendingRowId && state.pendingRowId === recipe.id+'|'+state.mode;
    if (!targeted && filter && vendor !== filter) continue;
    if (!targeted && craft && state.favoriteCraftsOnly && !favorites.has(recipe)) continue;
    const gate = treeId && vendor === treeId ? christmasGate(recipe,state.mode) : null;
    const taskUnlock = gate ? gate.taskUnlock : recipe.taskUnlock;
    const missing = offerMissingUnlocks(tab, gate ? {...recipe, taskUnlock:taskUnlock ?? null} : recipe, context);
    if (gate?.hint) missing.push({ type:'christmas-tree', hint:gate.hint });
    if (!targeted && (state.onlyUnlocked || (state.recipeAccess && state.recipeAccess !== 'all')) && missing.length) continue;
    const materials = recipeSummary(recipe,context);
    if (!materials) continue;
    const name = craft ? stationLabel(vendor) : traderName(vendor || recipe.trader);
    const taskIds = [...new Set([taskUnlock].flat().filter(Boolean))];
    if (q && !matchText(name,q) && !materials.mats.some(m=>matchText(m.name,q)) &&
        !materials.rewards.some(r=>matchText(r.name,q)) && !taskIds.some(id=>matchText(state.data.quests?.get(id)?.name || gate?.name || '',q))) continue;
    const duration = recipe.duration || 0;
    const hours = duration / 3600;
    const key = craft ? (recipe.id || 'craft-'+index)+'|'+state.mode : recipe.id+'|'+(recipe.mode || 'regular');
    rows.push({ ...materials, key, taskIds, missing,
      ...(craft ? {craftIndex:index,recipeId:recipe.id,favorite:favorites.has(recipe),
        station:name,stationId:vendor,stationLevel:recipe.level,duration,hours,
        perHour:materials.complete ? materials.profit/(hours || 1) : null}
        : {trader:name,traderId:vendor,level:recipe.level}) });
  }
  const options = [...vendors].map(id=>({value:id,label:craft ? stationLabel(id) : traderName(id)}));
  options.sort((a,b)=>ZH_COLLATOR.compare(a.label,b.label));
  const columns = recipeColumns(craft);
  const defaultSort = {key:craft?'perHour':'profit',dir:'desc'};
  const tools = '<label>'+(craft ? '设施 ' : '商人 ')+selectHtml('f-'+field, options,filter,craft ? '全部设施':'全部商人')+'</label>'+
    (craft ? '<div class="recipe-switch"><button type="button" data-act="favorite-crafts-only" aria-pressed="'+
      !!state.favoriteCraftsOnly+'">★ 只看收藏（'+favorites.size+'）</button></div>' : '')+
    materialTools()+'<label for="recipe-sort">排序</label>'+sortPicker(columns,state.sorts?.[tab] || defaultSort);
  const tree = treeId && (filter===treeId || (q && rows.length && rows.every(r=>r.stationId===treeId)));
  const tip = tree ? ' · '+['圣诞晚餐','振奋精神','奢靡假期','非法伐木'].map(name=>
    taskShortcut(holidayIds[name], context?.doneTaskIds?.has(holidayIds[name]) ? '✓ ' : '')).join(' → ') :
    ' · 未录库存按 0 估算，毛利未扣工时与燃料';
  hideDetail();
  renderList({tabId:tab, columns, rows, defaultSort,
    selectedKey:state.pendingRowId, summary:'共 '+num(rows.length)+' 条'+tip+
      (craft ? ' · <span class="tool-key"></span> 工具可重复使用，默认不计入材料成本，缺少时单列购置费用' : '') +
      previousRecipesHtml(craft,filter,q), tools, keyOf:r=>r.key,
    emptyText: craft && state.favoriteCraftsOnly ? '没有符合条件的收藏配方，取消「只看收藏」可查看其他配方。' :
      '暂无匹配配方，试试选择「全部」并取消「仅已解锁」。',
    wire(host) {
      const s = host.querySelector('#f-'+field);
      if (s) s.addEventListener('change',()=>{changeLibraryFilter(field,s.value); render();});
    },
  });
}

/* ---------- 7.8 倒卖 ---------- */

function resaleTools(ids, filters, sorts) {
  const active = new Set(filters.resaleTraders || ids);
  const single = active.size === ids.length ? '' : !active.size ? 'none' : active.size === 1 ? [...active][0] : 'multi';
  const options = ids.map(id=>({value:id,label:traderName(id)}));
  options.push({value:'none',label:'全不选'});
  if (single==='multi') options.push({value:'multi',label:'已选 '+active.size+' 名商人'});
  const portraits = ids.map(id=>{
    const name = escapeHtml(traderName(id));
    const url = traderPortraitUrl(state.data.economy?.traders?.[id]?.slug || traderSlugsById.get(id));
    return '<button type="button" data-act="resale-trader" data-id="'+escapeHtml(id)+'" aria-label="'+name+
      '" title="'+name+' · 点击切换" aria-pressed="'+active.has(id)+'">'+
      (url ? '<img src="'+escapeHtml(url)+'" alt="">' : name)+'</button>';
  }).join('');
  const level = [1,2,3,4].map(n=>({value:String(n),label:'LL '+n}));
  const kind = [{value:'cash',label:'现金购买'},{value:'barter',label:'以物兑换'}];
  return '<label>商人 '+selectHtml('resaleTraders',options,single,'全部商人')+'</label>'+
    '<div class="resale-vendors" role="group" aria-label="选择参与倒卖的商人">'+portraits+'</div>'+
    '<label>好感 '+selectHtml('resaleLevel',level,filters.resaleLevel,'全部等级')+'</label>'+
    '<label>来源 '+selectHtml('resaleKind',kind,filters.resaleKind,'购买与兑换')+'</label>'+
    '<label><input id="resaleHideDirect" type="checkbox"'+(filters.resaleHideDirect?' checked':'')+'> 隐藏一级免任务直购价不高于挂价的报价</label>'+
    '<label><input id="resalePriced" type="checkbox"'+(filters.resalePriced?' checked':'')+'> 仅材料有在售报价</label>'+
    offerTools()+'<label for="recipe-sort">排序</label>'+sortPicker(sorts,state.sorts.resale || {key:'profit',dir:'desc'});
}

function resaleCard(r) {
  const url = traderPortraitUrl(state.data.economy?.traders?.[r.traderId]?.slug || traderSlugsById.get(r.traderId));
  const recipe = r.recipe ? '<button type="button" data-act="recipe-detail" data-kind="barter" data-id="'+
    escapeHtml(r.recipe.id)+'">兑换配方 ↗</button>' : '现金购买';
  return '<div class="resale-card"><div class="resale-title">'+itemNameHtml(r.it,r.name,r.it.short)+
    '<strong class="chg up">+'+rub(r.profit)+'<small>净利润 · '+r.margin.toFixed(1)+'%</small></strong></div>'+
    '<div class="resale-source">'+(url ? '<img alt="" src="'+escapeHtml(url)+'">' : '')+
    '<span>'+traderOfferCell(r,state.offerContext)+'</span><b>LL '+(r.level || '—')+'</b>'+recipe+'</div>'+
    '<div class="resale-money"><span>成本<b>'+rub(r.buy)+'</b></span><span>挂价 ×'+r.count+'<b>'+rub(r.flea)+
    '</b></span><span>手续费<b>'+rub(r.fee)+'</b></span></div>'+
    '<div class="resale-access"><span>上架 '+(r.sellLevel ? 'Lv '+r.sellLevel : '等级未知')+'</span>'+UNLOCK_COLUMN.cell(r)+'</div>'+
    (r.direct ? '<small>一级商人免任务直购 '+rub(r.direct)+'，可能难以按挂价成交</small>' : '')+
    (r.estimated ? '<small>部分材料没有在售报价，成本为估算值</small>' : '')+'</div>';
}

function renderResale() {
  const discount = playerFleaDiscount(intelligenceLevel());
  const {rows:all,traders,skipped,fetchedAt} = resaleOffers(state.data,state.mode,state.offerContext,discount);
  const filters = {...state.filters};
  const ids = [...traders].sort((a,b)=>ZH_COLLATOR.compare(traderName(a),traderName(b)));
  if (filters.resaleTraders?.length && !filters.resaleTraders.some(id=>traders.has(id))) filters.resaleTraders = '';
  const q = queryTokens(state.q);
  const rows = filterResale(all,filters,state.onlyUnlocked).filter(r=>{
    r.trader = traderName(r.traderId);
    return !q || matchFields(r.it,ITEM_SEARCH_KEYS,q) || matchText(r.trader,q) ||
      r.recipe?.require?.some(m=>matchText(itemById(m.item)?.name || m.item,q));
  });
  const sorts = [{label:'倒卖',sorts:[
    {key:'profit',label:'净利润'}, {key:'margin',label:'利润率'}, {key:'buy',label:'成本',sortDir:'asc'},
    {key:'flea',label:'跳蚤挂价'}, {key:'fee',label:'手续费'}, {key:'name',label:'物品',sortDir:'asc'},
    {key:'trader',label:'商人',sortDir:'asc'}, {key:'level',label:'好感等级',sortDir:'asc'}, {key:'sellLevel',label:'上架等级',sortDir:'asc'},
  ]}];
  const season = state.mode === 'pvps';
  const summary = '显示 '+num(rows.length)+' / '+num(all.length)+' 条盈利报价 · 利润已扣跳蚤手续费 · 挂价不代表成交价 · '+
    escapeHtml(modeLabel())+'<details class="resale-excluded"><summary>查看未列入原因</summary>'+
    '禁售、没有有效挂价或缺失计费数据 '+num(skipped.market)+' 条 · 成本或数量不全 '+num(skipped.cost)+
    ' 条 · 扣费后不盈利 '+num(skipped.profit)+' 条 · 按筛选或搜索隐藏 '+num(all.length-rows.length)+' 条'+
    (fetchedAt ? ' · 随包商人报价 '+escapeHtml(fmtTime(fetchedAt)) : '')+'</details>';
  renderList({
    tabId:'resale', columns:[{label:'倒卖报价',sortable:false,cell:resaleCard}], rows,
    defaultSort:{key:'profit',dir:'desc'}, tools:season ? '' : resaleTools(ids,filters,sorts),
    pageSize:36, keyOf:r=>r.key, onSelect:r=>openLibraryItem(r.it.id),
    summary: season ? '赛季市场' : summary,
    emptyText: season ? '赛季市场以欧元成交，暂不估算倒卖利润。' : '没有匹配的盈利报价，试试重置商人、等级、来源或解锁筛选。',
  });
  hideDetail();
}

/* ---------- 7.9 BOSS ---------- */

function renderBoss() {
  const dump = state.data.bosses || {};
  // BOSS 刷新点同样只有 regular/pve 两套（PVPS 走 recipeMode = regular）
  const list = (dump.modes && (dump.modes[recipeMode(state.mode)] || dump.modes.regular)) || [];
  const q = queryTokens(state.q);
  const rows = [];
  for (const b of libraryBossRows(list, state.bossWiki, state.povodyr)) {
    let name = globalThis.AquaDisplayNames.bossName(b.normalizedName, b.name || b.id, state.communityNames);
    if (b.normalizedName === 'black-div') name += b.page?.name.match(/\[.+\]$/)?.[0] || '';
    if (q.length && !(matchText(name, q) || matchText(b.name, q) || matchText(b.id, q) ||
      matchText(b.normalizedName, q) || matchText(b.report?.search, q) ||
      (b.mapNames || []).some(function (n) { return matchText(n, q); }))) continue;
    const mapLinks = (b.maps || []).map(m =>
      '<button type="button" class="tag requirement-link" data-act="map-detail" data-kind="boss" data-map="' +
      escapeHtml(m.mapId) + '" data-id="' + escapeHtml(b.normalizedName || b.id) + '" title="在地图上查看 BOSS">' +
      escapeHtml(globalThis.AquaDisplayNames.mapName(m.mapId, m.mapName, m.mapKey) || m.mapId) +
      ' <b>' + pctInt(m.spawnChance) + '</b> ↗</button>').join(' ');
    rows.push({ key: b.id, b, name, max: b.maxSpawnChance, mapLinks });
  }
  function showBoss(row) {
    state.sel.boss = row.key;
    showDetail(bossDetailHtml(row.b, row.name, {
      escapeHtml, itemById, itemIconHtml, costumes: state.costumes, mapLinks: row.mapLinks,
    }));
  }
  const columns = [
    { key: 'portrait', label: '头像', sortable: false, width: '46px', cell: function (r) {
      return bossPortrait(r.b, state.costumes, escapeHtml);
    } },
    { key: 'name', label: '名称', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) {
      const sub = ['black-div', 'rogue'].includes(r.b.normalizedName) && r.b.maps.length ? r.b.id : r.b.normalizedName;
      return '<span class="cell-name" data-boss="' + escapeHtml(r.key) + '">' + escapeHtml(r.name) +
        '</span><span class="cell-sub">' + escapeHtml(sub || '') + ' · <span class="boss-open">查看详情 ›</span></span>';
    } },
    { key: 'max', label: '最高刷新率', sortDir: 'desc', align: 'num', value: function (r) { return r.max; }, cell: function (r) {
      if (r.max == null) return '<span class="muted">未收录</span>';
      return '<span class="boss-chance">' + pctInt(r.max) + '</span>';
    } },
    { key: 'maps', label: '各图刷新率', sortable: false, cell: function (r) {
      const report = r.b.report;
      return (report ? '<span class="cell-name">' + escapeHtml(report.location + ' · ' + report.summary) + '</span>' : '') +
        (r.mapLinks || (report ? '' : '<span class="muted">当前模式未收录刷新率</span>'));
    } },
  ];
  renderList({
    tabId: 'boss', columns: columns, rows: rows, defaultSort: { key: 'max', dir: 'desc' },
    keyOf: r => r.key, selectedKey: state.sel.boss, onSelect: showBoss,
    summary: '共 ' + num(rows.length) + ' 个 BOSS（' + escapeHtml(modeLabel()) + ' 模式）· 刷新率是每局出现概率',
    emptyText: '当前模式没有 BOSS 数据。',
  });
  const selected = rows.find(row => row.key === state.sel.boss);
  if (selected) showBoss(selected);
  else hideDetail();
}

/* ---------- 7.10 来源 ---------- */

function renderSource() {
  const host = $('#list-host');
  let html = '<div class="table-wrap" style="padding:14px 16px">';
  html += '<h4 style="color:var(--accent);border-bottom:1px solid var(--line);padding-bottom:4px;margin-bottom:8px">数据来源与版权</h4>';
  html += '<div class="detail-note">物品 / 价格 / 任务 / BOSS 数据来自 tarkov.dev，中文任务资料来自 逃离塔科夫中文 Wiki；' +
    '游戏内名称、图标、头像等素材版权归 <b>Battlestate Games</b> 所有，仅供非商业的离线查询。</div>';
  const upT = upstreamDataTime();
  html += '<div class="detail-note">数据时间：' + escapeHtml(upT ? fmtTime(upT) : '—') + '（物价快照）</div>';
  html += '<h4 style="color:var(--accent);border-bottom:1px solid var(--line);padding-bottom:4px;margin:14px 0 8px">相关链接</h4>';
  html += '<div class="detail-actions" style="margin-top:0">';
  for (const l of SOURCE_LINKS) {
    html += '<button type="button" class="link-btn" data-act="open-url" data-url="' + escapeHtml(l.url) + '">' + escapeHtml(l.label) + '</button>';
  }
  html += '</div>';
  html += '</div>';
  if (refreshingPrices) refreshDetailBody(host,html);
  else host.innerHTML = html;
  hideDetail();
}

/* ---------- 7.11 收集清单（任务需求 + 藏身处需求） ---------- */

// 合并两类需求：
// 由主进程快照及本地需求表只读聚合，每次渲染共用同一投影。
function collectionPriority(task) {
  if (!task) return '藏身处';
  return ['Kappa','当前与临近','远期'][task.priority] || '任务';
}

function collectEntries() {
  const needs = state.collection.taskNeeds;
  const taskNeeds = hideDistant ? Object.fromEntries(Object.entries(needs).map(([id, rows]) =>
    [id, rows.filter(row => row.priority !== 2)])) : needs;
  return aggregateCollection({ ...state.collection, taskNeeds, modules: hideoutModules(), overrides: collectionOverrides() });
}

function collectProgress(entry, compact = false) {
  return stockProgress({totalRequired:entry.total,firRequired:entry.firRequired,total:entry.held,fir:entry.firHeld},{compact});
}

function collectionSummary() {
  const {mode,pmcLevel,stashBalances} = state.collection;
  // 搜索和“仅未完成”只缩小下方列表，顶部仍能看见当前需求范围的完整进度。
  const coverage = collectionCoverage(state.collectionEntries.values(), id => {
    const item = itemById(id);
    return materialFleaReason(item,mode,pmcLevel) ? null : currentFleaPrice(item,mode);
  });
  const { total,totalRequired,fir,firRequired,purchase,unpriced } = coverage;
  const bar = (value,need) => stockProgress({total:value,totalRequired:need},{compact:true});
  const funds = !purchase ? '暂无可补购缺口' : stashBalances?.rub == null ? '未记录余额 / ' + rub(purchase)
    : stockProgress({total:stashBalances.rub,totalRequired:purchase},{rub:true,uncapped:true});
  return '<div class="collect-summary"><div><strong>总收集进度</strong>'+bar(total,totalRequired)+'</div>'+
    '<div class="collect-gold"><strong>带√收集进度</strong>'+bar(fir,firRequired)+'</div>'+
    '<div><strong>持有卢布 / 可补购缺口</strong>'+funds+
    (unpriced ? '<small title="未达到购买等级、禁止交易或暂无可靠卢布报价的缺口不计入补购金额">另有 '+num(unpriced)+' 件暂不可估价</small>' : '')+
    '</div></div>';
}

function collectTaskLink(row, withPortrait = false) {
  const task = state.data.quests?.get(row.questId);
  const name = escapeHtml(globalThis.AquaDisplayNames.taskName(task || {id:row.questId,name:row.name})) +
    (row.anyItem?.label ? ' · 任意' + escapeHtml(row.anyItem.label) : '');
  return row.questId ? '<button type="button" class="requirement-link" data-act="map-detail" data-kind="task" data-id="'+
    escapeHtml(row.questId)+'">'+(withPortrait ? collectTrader(row,true) : '')+name+' ↗</button>' : name;
}

function collectStationLink(key, fallback, withIcon = false) {
  const mod = hideoutModules().find(m=>m.normalizedName===key);
  const label = escapeHtml(HIDEOUT_NAMES[key] || fallback || key);
  // 钥匙详情可先于 market 加载，主进程给的设施代号可以直接定位。
  if (!mod && !fallback) return label;
  const target = mod ? 'data-id="' + escapeHtml(mod.id) : 'data-module="' + escapeHtml(key);
  return '<button type="button" class="requirement-link" data-act="open-unlock" data-kind="station" '+
    target+'">'+(withIcon && mod ? '<img src="'+escapeHtml(facilityIconUrl(mod))+'" alt="">' : '')+label+' ↗</button>';
}

function collectLinks(links) {
  const list = [...new Set(links)];
  if (!list.length) return '<span class="muted">—</span>';
  return '<div class="collect-links">'+list.slice(0,3).join('')+
    (list.length > 3 ? '<details><summary>另 '+(list.length-3)+' 项</summary>'+list.slice(3).join('')+'</details>' : '')+'</div>';
}

function collectTrader(row, imageOnly = false) {
  const trader = row.traderId || state.data.quests?.get(row.questId)?.trader || traderIdFor(row.trader);
  const slug = state.data.economy?.traders?.[trader]?.slug || traderSlugsById.get(trader);
  const portrait = traderPortraitUrl(slug);
  const name = escapeHtml(slug ? traderName(trader) : row.trader || '—');
  const image = portrait ? '<img src="'+escapeHtml(portrait)+'" alt="" title="'+name+'">' : '';
  return imageOnly ? image : '<span class="collect-trader">'+image+name+'</span>';
}

function inventoryControls(e, basis) {
  const n = basis === 'fir' ? e.firHeld : e.held;
  const disabledMinus = n === 0 || state.collectionBusy ? ' disabled' : '';
  const disabledPlus = state.collectionBusy ? ' disabled' : '';
  const basisLabel = basis === 'fir' ? '带√库存（同时调整总库存）' : '总库存';
  const attrs = ' data-act="collection-adjust" data-item="' + escapeHtml(e.id) + '" data-basis="' + basis + '"';
  return '<span class="inventory-controls"><button type="button"' + attrs + ' data-delta="-1"' + disabledMinus + ' title="' + basisLabel + ' 减少 1">−</button>' +
    '<span>' + countText(n) + '</span><button type="button"' + attrs + ' data-delta="1"' + disabledPlus + ' title="' + basisLabel + ' 增加 1">+</button></span>';
}

function collectCashHtml() {
  const cash = state.collection.stashBalances;
  const fields = [['rub','卢布 ₽'],['eur','欧元 €'],['usd','美元 $']];
  return '<details class="collect-cash"><summary title="编辑仓库余额">'+(stashMoney(cash) || '录入货币余额')+'</summary>'+
    '<div class="library-cash-fields">'+fields.map(([key,label])=>
      '<label>'+label+' <input name="'+key+'" type="number" min="0" step="1" value="'+(cash?.[key] ?? '')+'"></label>').join('')+
    '<button type="button" data-cash="save">保存余额</button><button type="button" data-cash="clear">清空余额</button>'+
    '<span role="status"></span></div></details>';
}

async function saveCollectCash(button) {
  const box = button.closest('.collect-cash');
  const inputs = [...box.querySelectorAll('input')];
  const status = box.querySelector('[role=status]');
  const clear = button.dataset.cash === 'clear';
  if (!clear && inputs.some(input => input.value === '' || !input.reportValidity())) {
    status.textContent = '请填写三种货币的非负整数余额。';
    return;
  }
  try {
    await api.setStashBalances(state.collection.mode, clear ? null : Object.fromEntries(inputs.map(input=>[input.name,input.valueAsNumber])));
    box.open = false;
  } catch (error) { status.textContent = error.message; }
}

function renderCollect() {
  const q = queryTokens(state.q);
  const rows = [];
  state.collectionEntries = collectEntries();
  for (const e of state.collectionEntries.values()) {
    if (state.collectUnfinished && e.collected) continue;
    const it = itemById(e.id);
    const name = it ? it.name : e.id;
    if (q && !(matchText(name, q) || (it && matchText(it.short, q)) || matchText(e.id, q))) continue;
    const first = e.tasks[0];
    const rank = (first?.priority ?? 3) * 2 + (first?.fir ? 0 : 1);
    rows.push({ ...e, rank, key:e.id, it, name });
  }
  const columns = [
    { key:'check',label:'收集',sortable:false,cell:r=>
      '<label class="collect-check"><input type="checkbox" data-act="check-collect" data-item="'+escapeHtml(r.key)+'"'+(r.collected?' checked':'')+
      ' aria-label="标记已收集 '+escapeHtml(r.name)+'" title="手动勾选不改变库存，可在详情恢复自动判断">'+(r.override!==null?'手动':'')+'</label>' },
    { key:'name',label:'物品',sortDir:'asc',value:r=>r.name,cell:r=>itemNameHtml(r.it,r.name,r.it?.short) },
    { key:'priority',label:'优先级',sortDir:'asc',value:r=>r.rank,cell:r=>r.tasks[0]?.priority===0 ?
      '<span class="qbadge kappa" title="优先保留给收藏家任务">Kappa</span>' : collectionPriority(r.tasks[0]) },
    { key:'remaining',label:'收集数量',sortDir:'desc',value:r=>r.remaining,cell:r=>collectProgress(r,true) },
    { key:'hideoutCount',label:'藏身处',sortDir:'desc',align:'num',value:r=>r.hideoutCount,cell:r=>countText(r.hideoutCount) },
    { key:'stations',label:'具体设施',sortable:false,cell:r=>collectLinks(r.hideout.map(h=>collectStationLink(h.module,null,true))) },
    { key:'taskCount',label:'任务',sortDir:'desc',align:'num',value:r=>r.taskCount,cell:r=>countText(r.taskCount) },
    { key:'tasks',label:'具体任务',sortable:false,cell:r=>collectLinks(r.tasks.map(t=>collectTaskLink(t,true))) },
  ];
  renderList({ tabId:'collect', columns, rows, pageSize:25, defaultSort:{key:'priority',dir:'asc'},
    tools:collectionTools('stash','')+
      '<label><input type="checkbox" id="collect-unfinished"'+(state.collectUnfinished?' checked':'')+'> 仅未完成</label>'+
      '<label><input type="checkbox" id="hide-distant"'+(hideDistant?' checked':'')+'> 隐藏远期任务</label>'+collectCashHtml(),
    keyOf:r=>r.key, selectedKey:state.sel.collect, summary:collectionSummary(),emptyText:'没有匹配的收集物品。',
    onSelect:r=>{ state.sel.collect = r.key; showCollectDetail(r.key); } });
  if (state.sel.collect) showCollectDetail(state.sel.collect);
}

function setCollected(id, on) {
  if (!state.collection || state.collectionDirty) return;
  const overrides = collectionOverrides();
  if (on === null) delete overrides[id];
  else overrides[id] = on;
  saveCollect();
  renderKeepCollectionScroll(true);
}

function showCollectDetail(id) {
  const e = state.collectionEntries.get(id);
  if (!e) { hideDetail(); return; }
  const it = itemById(id), name = it?.name || id;
  const allocation = collectionAllocation(e);
  const progress = row=>stockProgress(allocation.get(row),{compact:true});
  let html = '<div class="detail-title">' + itemIconHtml(it, 'big') +
    '<div><button type="button" class="detail-name collect-name" data-act="collect-name" data-id="'+escapeHtml(id)+
    '" title="单击复制物品全名，右键查看物品资料">'+escapeHtml(name)+'</button><span class="collect-copy-feedback" role="status"></span>'+
    '<div class="detail-sub">'+escapeHtml(it?.short || '')+'</div></div></div>'+
    '<section class="collect-progress"><h4>收集数量</h4>'+collectProgress(e)+'</section>'+
    '<div class="collection-tools detail-actions"><span>总库存 '+inventoryControls(e,'total')+'</span><span>带√库存 '+
    inventoryControls(e,'fir')+'</span><button type="button" data-act="collection-auto" data-item="'+escapeHtml(id)+'"'+
    (e.override===null?' disabled':'')+'>恢复自动勾选</button></div>';
  if (e.tasks.length+e.hideout.length>1) {
    html += '<p class="detail-note">带√需求优先，同类需求按下方顺序分配库存。</p>';
  }
  html += '<h4>任务需求</h4>';
  if (!e.tasks.length) html += '<div class="detail-note">没有未完成任务需要这件物品。</div>';
  else {
    html += '<table class="mini-table collect-needs"><thead><tr><th>任务</th><th>商人</th><th>数量</th></tr></thead><tbody>';
    for (const row of e.tasks) {
      const task = state.data.quests?.get(row.questId);
      const wiki = wikiButtonsHtml(taskWikiOptions(task || {id:row.questId}),'requirement-link');
      html += '<tr><td>'+collectTaskLink(row)+wiki+'</td><td>'+collectTrader(row)+'</td><td>'+progress(row)+'</td></tr>';
    }
    html += '</tbody></table>';
  }
  html += '<h4>藏身处需求</h4>';
  if (!e.hideout.length) html += '<div class="detail-note">当前设施升级无需这件物品。</div>';
  else {
    html += '<table class="mini-table collect-needs"><thead><tr><th>设施</th><th>等级</th><th>数量</th></tr></thead><tbody>';
    for (const row of e.hideout) {
      html += '<tr><td>'+collectStationLink(row.module)+'</td><td>Lv '+countText(row.level)+'</td><td>'+progress(row)+'</td></tr>';
    }
    html += '</tbody></table>';
  }
  showDetail(html);
}

/* ---------- 7.12 仪式圈 ---------- */

const ritualUI = createRitualUI(api, $('#list-host'), render);
function renderRitual() {
  const query = queryTokens(state.q);
  ritualUI.draw({
    ...currentFilters(),
    tree:categoryTree(state.data.economy),
    items: state.data.economy?.items || [], mode: state.mode, modeLabel: modeLabel(),
    matches: name => !query || matchText(name, query),
    openItem: openLibraryItem,
    iconUrl: row => row.icon && /^[a-zA-Z0-9_.-]+$/.test(row.icon) ? 'app://data/item-icons/' + row.icon : '',
  });
  hideDetail();
}

/* ---------- 7.13 特质（赛季特质模拟器） ---------- */

function traitList() { return (state.data.traits && state.data.traits.traits) || []; }
function traitById(id) {
  for (const t of traitList()) if (t.id === id) return t;
  return null;
}
function traitSelected(id) { return state.traits.selected.indexOf(id) >= 0; }
// 冲突是双向的：A.conflicts 里有 B，或 B.conflicts 里有 A，都算冲突。
// 返回"与哪一项已选特质冲突"的名字，没有冲突返回 null。
function traitConflict(t) {
  for (const id of state.traits.selected) {
    if (id === t.id) continue;
    const sel = traitById(id);
    if (!sel) continue;
    if ((t.conflicts || []).indexOf(id) >= 0) return sel.name || id;
    if ((sel.conflicts || []).indexOf(t.id) >= 0) return sel.name || id;
  }
  return null;
}
function traitPoints(cat) {
  let sum = 0;
  for (const t of traitList()) {
    if (t.category !== cat || !traitSelected(t.id)) continue;
    const p = toNum(t.points);
    sum += p == null ? 0 : p;
  }
  return sum;
}
function toggleTrait(id) {
  const t = traitById(id);
  if (!t) return;
  if (traitSelected(id)) {
    state.traits.selected = state.traits.selected.filter(function (x) { return x !== id; });
  } else {
    if (traitConflict(t)) return;   // 置灰的卡片点了不生效
    state.traits.selected = state.traits.selected.concat([id]);
  }
  saveTraitsState();
  renderKeepPageScroll();
}

function renderKeepPageScroll() {
  const host = $('#list-host');
  const sc = host.querySelector('.page-scroll, .table-wrap');
  const top = sc ? sc.scrollTop : 0;
  render().then(function () {
    const sc2 = $('#list-host').querySelector('.page-scroll, .table-wrap');
    if (sc2) sc2.scrollTop = top;
  });
}

function renderTraitSection(title, cat, q) {
  let cards = '';
  let count = 0;
  for (const t of traitList()) {
    if (t.category !== cat) continue;
    if (q && !matchText(t.name, q)) continue;
    count++;
    const selected = traitSelected(t.id);
    const conflict = selected ? null : traitConflict(t);
    const cls = 'trait-card' + (selected ? ' selected' : '') + (conflict ? ' blocked' : '');
    cards += '<button type="button" class="' + cls + '" data-act="toggle-trait" data-id="' + escapeHtml(t.id) + '"' +
      (conflict ? ' title="与「' + escapeHtml(conflict) + '」冲突：先取消那一个"' : '') + '>' +
      libraryIconHtml('app://data/trait-icons/' + t.id + '.webp','trait-icon') + '<span class="trait-name">' + escapeHtml(t.name) + '</span>' +
      '<span class="trait-points">' + (toNum(t.points) == null ? '—' : t.points) + ' 点</span>' +
      (selected ? '<span class="trait-tag">已选</span>' : '') +
      (conflict ? '<span class="trait-tag warn">与 ' + escapeHtml(conflict) + ' 冲突</span>' : '') +
      '</button>';
  }
  let html = '<h4 class="trait-title">' + escapeHtml(title) + '</h4><div class="trait-grid">' + cards + '</div>';
  if (!count) html += '<div class="detail-note">没有匹配的特质。</div>';
  return html;
}

function renderTraits() {
  const q = queryTokens(state.q);
  const pos = traitPoints('positive');
  const neg = traitPoints('negative');
  const budget = state.traits.budget;
  // 负向特质是"用缺点换点数"，所以它给预算加回点数；正向扣点数。
  const remainder = budget - pos + neg;
  const over = remainder < 0;
  let html = '<div class="page-scroll"><div class="trait-head">' +
    '<span>已选 <b>' + state.traits.selected.length + '</b> 个</span>' +
    '<span>正向点数 <b class="up">' + pos + '</b></span>' +
    '<span>负向点数 <b class="down">' + neg + '</b></span>' +
    '<span>剩余可支配 <b class="' + (over ? 'down' : '') + '">' + remainder + '</b></span>' +
    '<label>点数预算 <input type="number" id="trait-budget" min="0" max="999" step="1" value="' + budget + '" /></label>' +
    '<button type="button" data-act="clear-traits">清空选择</button>' +
    '</div>';
  if (over) html += '<div class="trait-warn">正向点数已超出预算 ' + Math.abs(remainder) + ' 点（仍可继续选择）。</div>';
  html += renderTraitSection('正向特质', 'positive', q);
  html += renderTraitSection('负向特质', 'negative', q);
  html += '</div>';
  const host = $('#list-host');
  host.innerHTML = html;
  wireImages(host);
  hideDetail();
  const b = host.querySelector('#trait-budget');
  if (b) b.addEventListener('change', function () {
    const v = toNum(b.value);
    state.traits.budget = v == null ? 20 : Math.max(0, Math.round(v));
    saveTraitsState();
    renderKeepPageScroll();
  });
}

/* ---------- 7.14 BTR 路线与站点 ---------- */

const BTR_STOP_TOL = 300; // 站点到路线路径点最近距离 <= 300 像素就算"这条路线经过这一站"

function btrGroupName(map, key) {
  for (const g of map.groups || []) if (g.key === key) return g.name || key;
  return key || '—';
}
function btrRouteStops(map, route, tol) {
  let n = 0;
  for (const s of map.stops || []) {
    let best = Infinity;
    for (const p of route.path || []) {
      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < best) best = d;
      if (best <= tol) break;
    }
    if (best <= tol) n++;
  }
  return n;
}
// 秒 -> "第 30 分 42 秒"
function clockText(sec) {
  const s = toNum(sec);
  if (s == null) return '—';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return '第 ' + m + ' 分 ' + (r < 10 ? '0' + r : r) + ' 秒';
}

const BTR_COLUMNS = [
  { key: 'name', label: '路线名', sortDir: 'asc', value: function (r) { return r.name; }, cell: function (r) { return escapeHtml(r.name); } },
  { key: 'group', label: '分组', sortDir: 'asc', value: function (r) { return r.group; }, cell: function (r) { return escapeHtml(r.group); } },
  { key: 'spawnTime', label: '出现时刻', sortDir: 'asc', value: function (r) { return r.spawnTime; }, cell: function (r) { return escapeHtml(clockText(r.spawnTime)); } },
  { key: 'stops', label: '途经站点数', title: '估算：站点到路线路径点最近距离 ≤ ' + BTR_STOP_TOL + ' 像素即算经过', sortDir: 'desc', align: 'num', value: function (r) { return r.stops; }, cell: function (r) { return num(r.stops); } },
  { key: 'loop', label: '完整一圈耗时', title: '估算：站点数 × 每站停靠时长，不含行驶时间', sortDir: 'asc', align: 'num', value: function (r) { return r.loop; }, cell: function (r) { return r.loop == null ? '—' : escapeHtml(fmtDuration(r.loop)); } },
];
const BTR_DIR = { name: 'asc', group: 'asc', spawnTime: 'asc', stops: 'desc', loop: 'asc' };

function renderBtr() {
  const dump = state.data.btr || {};
  const maps = dump.maps || [];
  const q = queryTokens(state.q);
  const sort = state.btrSort || { key: 'spawnTime', dir: 'asc' };
  const host = $('#list-host');
  let totalRoutes = 0;
  let totalStops = 0;
  for (const m of maps) { totalRoutes += (m.routes || []).length; totalStops += (m.stops || []).length; }
  let html = '<div class="page-scroll">';
  html += '<div class="list-summary">' + num(maps.length) + ' 张地图 · ' + num(totalRoutes) + ' 条路线 · ' + num(totalStops) +
    ' 个站点' + (dump.version ? ' · 数据版本 v' + escapeHtml(String(dump.version)) : '') + '</div>';

  for (const m of maps) {
    const mapHit = !q || matchText(m.name, q) || matchText(m.key, q);
    const stopsAll = m.stops || [];
    const routes = [];
    for (const rt of m.routes || []) {
      const group = btrGroupName(m, rt.group);
      if (q && !mapHit && !matchText(rt.name, q) && !matchText(group, q)) continue;
      const stops = btrRouteStops(m, rt, BTR_STOP_TOL);
      routes.push({
        key: m.key + '|' + rt.id, route: rt, id: rt.id, name: rt.name || rt.id, group: group,
        spawnTime: rt.spawnTime, stops: stops,
        loop: toNum(m.stopDuration) == null ? null : stops * m.stopDuration,
      });
    }
    const stops = stopsAll.filter(function (s) { return mapHit || matchText(s.name, q); });
    if (q && !mapHit && !routes.length && !stops.length) continue;

    html += '<section class="btr-map">';
    html += '<div class="btr-head"><span class="btr-title">' + escapeHtml(m.name || m.key) + '</span>' +
      '<span class="tag">整局 <b>' + escapeHtml(fmtDuration(m.raidDuration)) + '</b></span>' +
      '<span class="tag">刷新率 <b>' + (toNum(m.spawnChance) == null ? '—' : m.spawnChance + '%') + '</b></span>' +
      '<span class="tag">每站停靠 <b>' + escapeHtml(fmtDuration(m.stopDuration)) + '</b></span>' +
      '<span class="tag">' + num(stopsAll.length) + ' 站 / ' + num((m.routes || []).length) + ' 条路线</span></div>';

    const sorted = sortRows(routes, sort, BTR_COLUMNS);
    html += '<div class="table-wrap btr-table"><table class="lib-table"><thead><tr>';
    for (const c of BTR_COLUMNS) {
      const active = sort.key === c.key;
      html += '<th class="' + (c.align === 'num' ? 'num ' : '') + 'sortable' + (active ? ' active' : '') +
        '" data-btr-sort="' + escapeHtml(c.key) + '"' + (c.title ? ' title="' + escapeHtml(c.title) + '"' : '') + '>' +
        escapeHtml(c.label) + (active ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : '') + '</th>';
    }
    html += '</tr></thead><tbody>';
    if (!sorted.length) html += '<tr class="empty-row"><td colspan="' + BTR_COLUMNS.length + '">没有匹配的路线。</td></tr>';
    for (const r of sorted) {
      const isSel = state.sel.btr === r.key;
      html += '<tr tabindex="0"' + (isSel ? ' class="selected"' : '') + ' data-btr-route="' + escapeHtml(r.route.id) + '" data-btr-map="' + escapeHtml(m.key) + '">';
      for (const c of BTR_COLUMNS) html += '<td class="' + (c.align === 'num' ? 'num' : '') + '">' + c.cell(r) + '</td>';
      html += '</tr>';
    }
    html += '</tbody></table></div>';

    html += '<div class="btr-stops">';
    if (!stops.length) html += '<span class="muted">没有匹配的站点。</span>';
    for (const s of stops) html += '<span class="tag">' + escapeHtml(s.name || s.id) + ' <b>' + num(s.x) + ', ' + num(s.y) + '</b></span>';
    html += '</div></section>';
  }
  html += '</div>';
  host.innerHTML = html;

  for (const th of host.querySelectorAll('th[data-btr-sort]')) {
    th.addEventListener('click', function () {
      const k = th.getAttribute('data-btr-sort');
      if (sort.key === k) state.btrSort = { key: k, dir: sort.dir === 'asc' ? 'desc' : 'asc' };
      else state.btrSort = { key: k, dir: BTR_DIR[k] || 'asc' };
      render();
    });
  }
  for (const tr of host.querySelectorAll('tr[data-btr-route]')) {
    const pick = function () { showBtrDetail(tr.getAttribute('data-btr-map'), tr.getAttribute('data-btr-route')); };
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', function (e) {
        if (isEditableKeyEvent(e)) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); }
    });
  }
  wireImages(host);
  if (state.sel.btr) {
    const parts = String(state.sel.btr).split('|');
    showBtrDetail(parts[0], parts[1]);
  } else {
    hideDetail();
  }
}

function showBtrDetail(mapKey, routeId) {
  const maps = (state.data.btr && state.data.btr.maps) || [];
  let map = null;
  let route = null;
  for (const m of maps) {
    if (m.key !== mapKey) continue;
    map = m;
    for (const rt of m.routes || []) if (rt.id === routeId) route = rt;
  }
  if (!map || !route) { hideDetail(); return; }
  state.sel.btr = mapKey + '|' + routeId;
  const stops = btrRouteStops(map, route, BTR_STOP_TOL);
  const stopDur = toNum(map.stopDuration);
  const loop = stopDur == null ? null : stops * stopDur;
  let html = '<div class="detail-title"><div><div class="detail-name">' + escapeHtml(map.name || map.key) + ' · ' + escapeHtml(route.name || route.id) + '</div>' +
    '<div class="detail-sub">分组 ' + escapeHtml(btrGroupName(map, route.group)) + ' · 出现时刻 ' + escapeHtml(clockText(route.spawnTime)) + '</div>' +
    '<div class="detail-sub mono">' + escapeHtml(route.id) + '</div></div></div>';
  html += statGrid([
    ['沿线站点数', num(stops) + '（估算）'],
    ['完整一圈耗时', loop == null ? '—' : escapeHtml(fmtDuration(loop)) + '（估算）'],
  ]);
  html += '<div class="detail-note">一圈耗时按站点数 × 每站停靠时长估算，不含行驶时间。</div>';
  showDetail(html);
}

/* ===========================================================================
 * 8. 顶栏 / 事件 / 初始化
 * =========================================================================== */

function paintTabs() {
  const nav = $('#tabs');
  if (!nav.dataset.built) {
    let html = '';
    for (const t of TABS) {
      if (t.group) {
        if (html) html += '</div></div>';
        const labelId = 'tab-group-' + escapeHtml(t.id);
        html += '<div class="tab-group" role="group" aria-labelledby="' + labelId + '">' +
          '<span class="tab-group-name" id="' + labelId + '">' + escapeHtml(t.group) + '</span><div class="tab-row">';
      }
      html += '<button type="button" class="tab" data-tab="' + escapeHtml(t.id) + '">' + escapeHtml(t.label) + '</button>';
    }
    nav.innerHTML = html + '</div></div>';
    nav.dataset.built = '1';
    nav.addEventListener('click', function (e) {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      switchTab(b.getAttribute('data-tab'));
      if (e.detail) b.blur();
    });
  }
  for (const b of nav.querySelectorAll('[data-tab]')) {
    const current = b.getAttribute('data-tab') === state.tab;
    b.classList.toggle('active', current);
    if (current) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

function paintMode() {
  $('#season-market').hidden = (collectionTab() ? state.collection?.mode || state.gameMode : state.mode) !== 'pvps';
  for (const b of $('#mode-switch').querySelectorAll('[data-mode]')) {
    const linked = collectionTab();
    b.disabled = linked;
    if (!b.hasAttribute('data-title')) b.setAttribute('data-title', b.title);
    b.title = linked ? '收集和藏身处跟随当前游戏模式' : b.getAttribute('data-title');
    b.classList.toggle('active', b.getAttribute('data-mode') === (linked ? state.collection?.mode || state.gameMode : state.mode));
  }
}

// 顶栏和来源页只读成功写入的经济快照。单件挂单时间另在物品详情显示。
function upstreamDataTime() {
  const iso = state.data?.economy?.fetchedAt;
  if (typeof iso !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(iso)) return null;
  const time = Date.parse(iso);
  const normalized = iso.includes('.') ? iso : iso.slice(0, -1) + '.000Z';
  return Number.isFinite(time) && new Date(time).toISOString() === normalized ? iso : null;
}

function paintDataTime() {
  if (state.tab === 'skills') {
    $('#data-time').textContent = '离线技能资料';
    return;
  }
  const t = upstreamDataTime();
  const value = '数据时间 ' + (t ? fmtTime(t) : '未知');
  if ($('#data-time').textContent !== value) $('#data-time').textContent = value;
}

function leaveLibraryJump() {
  state.pendingRowId = null;
  state.temporaryFilter = false;
  if (!state.returnQuery) return;
  Object.assign(state, state.returnQuery);
  state.returnQuery = null;
  $('#q').value = state.tab === 'skills' ? state.skillQuery : state.q;
}
function clearLibraryDetail() {
  const d = $('#detail');
  d.classList.add('hidden');
  d.innerHTML = '';
}
function switchTab(id) {
  if (materialReturn && id === materialReturn.tab) return returnToMaterials();
  if (materialReturn) { materialReturn = null; $('#material-back').hidden = true; }
  if (!TABS.some(function (t) { return t.id === id; })) return;
  if (state.tab !== id || state.temporaryFilter || pendingGoto) {
    leaveLibraryJump();
    if (state.tab === 'ledger') ledger.reset();
    pendingGoto = null;
    state.priceReportTarget = null;
    // 查技能常从物品搜索进入，两个页签的查询词各自保留。
    if (id === 'skills' || state.tab === 'skills') $('#q').value = id === 'skills' ? state.skillQuery : state.q;
    state.tab = id;
    if (collectionTab()) state.collectionDirty = true;
    state.pages[id] = state.pages[id] || 1;
    // 切页签时详情面板收起：不同页签的选中项不是一回事
    clearLibraryDetail();
  }
  render();
}

function setMode(mode) {
  if (collectionTab()) return;
  if (mode !== 'regular' && mode !== 'pve' && mode !== 'pvps') return;
  if (state.mode === mode) return;
  leaveLibraryJump();
  state.priceReportTarget = null;
  state.mode = mode;
  lsSet(LS_MODE, mode);
  paintMode();
  render();
}

function applyGoto(o) {
  state.priceReportTarget = null;
  state.temporaryFilter = !!(o.id || o.q || o.skillId || o.hideoutModule || o.collectionItemId);
  if (state.temporaryFilter) state.returnQuery = { q: state.q, skillQuery: state.skillQuery };
  // 带着「这次查价用的模式」过来时先切模式（OCR 浮窗点「搜」会带）。
  // 不切的话资料库用的是它自己上次记下的那个 —— 浮窗显示 PVE 价、点搜进去全是 PVP 价，
  // 用户 2026-11-17 报的就是这个。注意只影响**这一次跳转**：顶栏手动切换仍然是本地的、
  // 不跟主进程同步（那是刻意设计的，别改成监听主进程广播）。
  if (o.mode === 'pve' || o.mode === 'regular' || o.mode === 'pvps') {
    if (state.mode !== o.mode) {
      state.mode = o.mode;
      paintMode();
    }
  }
  if (o.tab === 'ledger') {
    ledger.reset(o.id);
    state.tab = 'ledger';
    state.q = $('#q').value = o.q || '';
    return;
  }
  if (state.tab === 'ledger' && (typeof materialReturn === 'undefined' || !materialReturn)) ledger.reset();
  if (o.tab === 'skills') {
    state.tab = 'skills';
    state.sel.skills = skillInfo(o.skillId)?.id || null;
    state.filters.skillGroup = '';
    state.skillQuery = $('#q').value = o.skillId ? '' : String(o.q || '');
    return;
  }
  if (state.tab === 'skills' && (o.tab || o.id || o.q)) $('#q').value = state.q;
  // 带搜索文字：填进搜索框并触发搜索。没显式指定页签时落到「物品」页签（搜索物品是默认意图）
  if (o.q != null && String(o.q).length > 0) {
    const targetTab = o.tab && TABS.some(function (t) { return t.id === o.tab; }) ? o.tab : 'items';
    if (TABS.some(function (t) { return t.id === targetTab; })) {
      state.tab = targetTab;
      state.pages[targetTab] = 1;
    }
    state.q = String(o.q);
    const qel = $('#q');
    if (qel) qel.value = String(o.q);
  } else if (o.tab && TABS.some(function (t) { return t.id === o.tab; })) {
    state.tab = o.tab;
    state.pages[o.tab] = 1;
    // 明确要"打开这一件"时先把搜索清掉：上一轮留下的搜索词会把它过滤掉，
    // 列表里那一行就看不见了，用户会以为跳错了页（详情其实在，行却没了）。
    if (o.id) {
      state.q = '';
      const qel = $('#q');
      if (qel) qel.value = '';
    }
  }
  if (o.id && ['craft','barter'].includes(o.tab)) {
    state.pendingRowId = o.id + '|' + state.mode;
    return;
  }
  if (o.tab === 'hideout' && typeof o.hideoutModule === 'string') {
    state.filters.hideoutStatus = '';
    state.sel.hideout = o.hideoutModule;
    state.q = '';
    $('#q').value = '';
  } else if (o.tab === 'collect' && typeof o.collectionItemId === 'string') {
    state.sel.collect = o.collectionItemId;
    state.q = o.collectionItemId;
    $('#q').value = state.q;
  } else if (o.id || o.q) {
    // 地图旧入口只给名字。重用窗口时必须先清掉上一件，重名或模糊搜索只展示结果列表。
    state.sel[state.tab] = null;
    const id = o.id || exactLibraryItem(state.tab, state.q);
    if (id) selectById(id);
    if (o.priceReport === true && o.mode === state.mode && id && state.sel[state.tab] === id) {
      state.priceReportTarget = { id, mode: o.mode };
    }
  }
}
function exactLibraryItem(tab, query) {
  if (!['items', 'keys', 'gear', 'ammo'].includes(tab)) return null;
  const text = String(query || '').trim();
  if (!text) return null;
  const rows = state.data.economy?.[tab] || [];
  const matches = rows.filter(row => row.id === text || row.name === text);
  return matches.length === 1 ? matches[0].id : null;
}
function selectById(id) {
  const econ = state.data.economy;
  if (!econ) return;
  let tab = null;
  // 钥匙必须**先判**：原始 items 里也有这 259 条（types 带 keys），先判 items 会把钥匙
  // 落到「物品」页 —— 而那一页现在已经不列钥匙了，跳过去就是一片空白。
  if ((econ.keys || []).some(function (x) { return x.id === id; })) tab = 'keys';
  else if (['ammo', 'gear'].includes(state.tab) && econ[state.tab]?.some(x => x.id === id)) tab = state.tab;
  else if ((econ.items || []).some(function (x) { return x.id === id; })) tab = 'items';
  else if (storyItems.has(id)) tab = 'items';
  else if ((econ.ammo || []).some(function (x) { return x.id === id; })) tab = 'ammo';
  else if ((econ.gear || []).some(function (x) { return x.id === id; })) tab = 'gear';
  if (!tab) return;
  state.tab = tab;
  state.sel[tab] = id;
  state.pendingRowId = id;
  state.pages[tab] = 1;
}
function onGoto(o, fromItem = false) {
  if (!o) return;
  if (!fromItem && typeof materialReturn !== 'undefined' && materialReturn) {
    materialReturn = null;
    $('#material-back').hidden = true;
  }
  if (typeof materialPreview !== 'undefined' && materialPreview) closeMaterialPreview();
  leaveLibraryJump();
  clearLibraryDetail();
  // 窗口刚打开时 economy 还没到，先记下来，等它加载完再跳（见 ensureDump）。
  // 搜索文字(q)和跳转物品(id)都依赖 economy 数据才能出结果，一并等待。
  if ((o.id || (o.q != null && o.q !== '')) && !state.data.economy) pendingGoto = o;
  else { pendingGoto = null; applyGoto(o); }
  render();
}

/**
 * 等下一次 `prices:updated`（后台刷完价格时主进程发的）。
 *
 * **必须在 `api.refreshData()` 之前调用**：主进程是先 `sendPricesUpdated()` 再返回 IPC，
 * 所以事件往往比 invoke 的 Promise 更早落地 —— 等挂上监听再去调，就会永远等不到。
 * 超时返回 false，由调用方兜底重读。
 */
function nextPricesEvent(timeoutMs) {
  return new Promise(function (resolve) {
    let done = false;
    let off = null;
    const finish = function (v) {
      if (done) return;
      done = true;
      try { if (off) off(); } catch (e) { /* 窗口正在关，忽略 */ }
      resolve(v);
    };
    try {
      off = api.onPricesUpdated(function () { finish(true); });
    } catch (e) {
      finish(false);
      return;
    }
    setTimeout(function () { finish(false); }, timeoutMs);
  });
}

/**
 * 顶栏「刷新」：手动抓一次最新的跳蚤价/商人价。
 *
 * 主进程后台本来就每 3 分钟刷一轮（`PRICE_UPDATE_INTERVAL`），这个按钮是"我等不及"用的，
 * 走的是同一个 `maybeAutoUpdate` —— 所以不会和定时器打架（正在跑就回报 busy，不排队）。
 * 刷完的界面更新**交给 prices:updated 事件**（和后台那一轮走同一条路，都是原地重读
 * economy/market、保留页签/搜索/分页）；事件没来才兜底自己重读一次。
 */
function wireDataRefresh() {
  const btn = $('#data-refresh');
  if (!btn || !api.refreshData) return;
  const IDLE = btn.textContent;
  const IDLE_TITLE = btn.title;
  let resetTimer = null;
  const restore = function (text, cls, keepMs) {
    clearTimeout(resetTimer);
    btn.textContent = text;
    btn.className = 'data-refresh' + (cls ? ' ' + cls : '');
    if (keepMs) {
      resetTimer = setTimeout(function () {
        btn.textContent = IDLE;
        btn.className = 'data-refresh';
        btn.title = IDLE_TITLE;   // 失败那句提示别粘在按钮上
        btn.disabled = false;
      }, keepMs);
    }
  };

  btn.addEventListener('click', async function () {
    if (btn.disabled) return;
    btn.disabled = true;
    clearTimeout(resetTimer);
    btn.textContent = '刷新中';
    btn.className = 'data-refresh busy';
    const waiter = nextPricesEvent(8000);
    let res = null;
    try { res = await api.refreshData(); } catch (e) { res = null; }

    if (res && res.pricesUpdated) {
      const got = await waiter;
      if (!got) await invalidatePriceDumps();   // 事件丢了：自己重读，别让按钮白转
      if (res.okFiles?.includes('economy-dump.json') === false) restore('物价未更新', '', 2200);
      else restore('已更新', 'done', 1600);
    } else if (res && res.busy) {
      restore('后台正在刷', '', 1600);
    } else {
      // 离线 / 超时 / 抓取脚本失败：主进程保留旧数据，这里也如实说，不要假装成功
      restore('刷新失败', '', 2200);
      btn.title = '没拿到新数据（离线或超时），仍显示旧数据。稍后再试一次。';
    }
  });
}

function wireChrome() {
  window.addEventListener('sunmap-item-detail', e => {
    e.preventDefault();
    const id = e.detail?.id;
    if (collectionTab() && !materialPreview) openMaterialDetail(id);
    else openLibraryItem(id);
  });
  const ms = $('#mode-switch');
  ms.addEventListener('click', function (e) {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    setMode(b.getAttribute('data-mode'));
    b.blur();
  });

  const q = $('#q');
  const all = $('#library-search-all');
  function search() {
    state.searchAll = all.checked;
    state.returnQuery = null;
    state.temporaryFilter = false;
    if (state.tab === 'skills') state.skillQuery = q.value;
    else state.q = q.value;
    if (state.tab === 'ledger') ledger.reset();
    hideDetail();
    state.pages[state.tab] = 1;
    render();
  }
  all.addEventListener('change', search);
  $('#library-clear-filters').addEventListener('click', () => {
    const tab = state.tab, field = tabFilter[tab];
    const patch = field ? { [field]:'' } : {};
    if (['keys','ammo','gear'].includes(tab)) patch[tab + 'Category'] = '';
    if (OFFER_TABS.includes(tab)) patch.onlyUnlocked = false;
    if (tab === 'resale') Object.assign(patch,resaleDefaults);
    if (tab === 'craft' || tab === 'barter') patch.recipeAccess = 'all';
    if (tab === 'craft') patch.favoriteCraftsOnly = false;
    if (tab === 'collect') { patch.hideDistant = false; patch.collectUnfinished = false; }
    if (tab === 'ledger') Object.assign(patch,{ledgerCurrency:'',ledgerSlot:null,ledgerSoonOnly:false});
    if (tab === 'ritual') ritualUI.clearExcluded();
    if (Object.keys(patch).length) currentFilters().saveFilters(patch);
    all.checked = false;
    q.value = '';
    state.pendingRowId = null;
    listPages.delete(tab);
    search();
    q.focus();
  });
  q.addEventListener('input', debounce(search, 200));
  q.addEventListener('search', search);
  document.addEventListener('submit', event=>{
    if (!event.target.matches('.stable-premium')) return;
    event.preventDefault();
    void saveStablePremium(event.target);
  });
  document.addEventListener('error', fallbackPathImage, true);
  document.addEventListener('contextmenu', event => {
    const name = event.target.closest('.collect-name');
    if (!name) return;
    event.preventDefault();
    openMaterialDetail(name.dataset.id);
  });

  // 详情/藏身处/外链等都用 data-act 委托，innerHTML 换来换去也不用重新绑定
  document.addEventListener('click', function (e) {
    const cash = e.target.closest('.collect-cash [data-cash]');
    if (cash) { saveCollectCash(cash); return; }
    const el = e.target.closest('[data-act]');
    const choice = e.target.closest('#f-category [data-category]');
    if (choice) {
      e.preventDefault();
      listPages.delete(state.tab);
      changeLibraryFilter(state.tab === 'items' ? 'category' : state.tab + 'Category', choice.dataset.category);
      render();
      return;
    }
    if (!el) return;
    const act = el.getAttribute('data-act');
    if (act === 'reset-premium') {
      void saveStablePremium(el.closest('.stable-premium'),true);
      return;
    }
    if (act === 'resale-trader' && state.tab === 'resale') {
      const buttons = [...el.parentElement.querySelectorAll('[data-act="resale-trader"]')];
      const active = buttons.filter(b=>(b===el) !== (b.getAttribute('aria-pressed')==='true'));
      changeLibraryFilter('resaleTraders',active.length===buttons.length ? '' : active.map(b=>b.dataset.id));
      const index = buttons.indexOf(el);
      render().then(()=>document.querySelectorAll('.resale-vendors button')[index]?.focus({preventScroll:true}));
      return;
    }
    if (act === 'squad-carry') return preparePeerMaterial(el);
    if (act === 'item-footprint') return showItemFootprint(itemById(el.dataset.id));
    if (act === 'container-layout') {
      showContainerLayout(itemById(el.dataset.id));
      return;
    }
    if (act === 'item-zoom') {
      const img = el.querySelector('img');
      if (img) referenceViewer.open(img.currentSrc || img.src, el.closest('.detail-title').querySelector('.detail-name')?.textContent || '物品大图', img);
      return;
    }
    if (act === 'collect-name') {
      const status = el.nextElementSibling;
      const feedback = text => { status.textContent = text; setTimeout(()=>{ status.textContent = ''; },1400); };
      navigator.clipboard.writeText(el.textContent).then(()=>feedback('已复制'),()=>feedback('复制失败'));
      return;
    }
    if (act === 'material-back') return returnToMaterials();
    if (act === 'material-preview') return openMaterialDetail(el.dataset.id);
    if (act === 'toggle-list') {
      state.wideDetail = !$('#detail').classList.contains('wide-item');
      paintListChoice();
      void api.setConfig({ libraryWideDetail: state.wideDetail });
      return;
    }
    if (act === 'fold-detail' || act === 'detail-top') {
      const body = $('#detail .detail-body');
      if (act === 'fold-detail') for (const part of body.querySelectorAll('details[open]')) part.open = false;
      body.scrollTop = 0;
      return;
    }
    if (act === 'price-technical') {
      el.closest('.price-reason')?.querySelector('dialog.price-technical')?.showModal();
      return;
    }
    if (act === 'recipe-detail') {
      const tab = el.dataset.kind;
      if (!['craft','barter'].includes(tab)) return;
      listPages.delete(tab);
      onGoto({ tab, id: el.dataset.id, mode:state.mode });
      return;
    }
    if (act === 'recipe-dir') {
      onSortClick(state.tab,state.sorts[state.tab].key);
      return;
    }
    if (act === 'favorite-craft') {
      toggleFavoriteCraft(el.dataset);
      return;
    }
    if (act === 'favorite-crafts-only' && state.tab === 'craft') {
      changeLibraryFilter('favoriteCraftsOnly', !state.favoriteCraftsOnly);
      render(true).then(()=>$('#list-host [data-act="favorite-crafts-only"]')?.focus({preventScroll:true}));
      return;
    }
    if (act === 'recipe-access') {
      const { value } = el.dataset;
      if (!['all','ready','reachable'].includes(value)) return;
      changeLibraryFilter('recipeAccess',value);
      state.pages.craft = state.pages.barter = 1;
      render().then(()=>$('#list-host [data-act="recipe-access"][aria-pressed="true"]')?.focus());
      return;
    }
    if (act === 'skill' && state.tab !== 'skills' && el.dataset.skillId) {
      onGoto({tab:'skills', skillId:el.dataset.skillId});
      return;
    }
    if (act === 'skill' && state.tab === 'skills') {
      const { skillId, skillFilter, skillModule, skillEdit } = el.dataset;
      if (skillId) showSkill(skillInfo(skillId));
      else if (skillModule) onGoto({tab:'hideout', hideoutModule:skillModule});
      else if (skillEdit) {
        state.editSkill = skillEdit;
        switchTab('player-status');
      } else {
        changeLibraryFilter('skillGroup', skillFilter);
        renderSkills();
      }
      return;
    }
    if (act === 'ledger-item') {
      onGoto({ tab: 'ledger', id: el.dataset.id });
      return;
    }
    if (act === 'item-detail') {
      if (collectionTab() && !materialPreview) return openMaterialDetail(el.dataset.id);
      openLibraryItem(el.dataset.id);
      return;
    }
    if (act === 'copy-name') {
      const feedback = text => {
        el.textContent = text;
        setTimeout(() => { el.textContent = '复制'; }, 1400);
      };
      navigator.clipboard.writeText(e.shiftKey ? el.dataset.name : el.dataset.term).then(() => feedback('已复制'), () => feedback('失败'));
      return;
    }
    if (act === 'map-detail') {
      e.preventDefault();
      libraryMapDetail(el.dataset.kind, el.dataset.id, el.dataset.map);
      return;
    }
    if (act === 'close-detail') closeLibraryDetail();
    else if (act === 'open-url') {
      e.preventDefault();
      api.openExternal(el.getAttribute('data-url'));
    } else if (act === 'open-unlock') {
      const id = el.getAttribute('data-id');
      if (el.getAttribute('data-kind') !== 'station') {
        switchTab('player-status');
      } else if (el.dataset.module) {
        onGoto({ tab: 'hideout', hideoutModule: el.dataset.module });
      } else {
        const mod = hideoutModules().find(module => module.id === id);
        if (mod) onGoto({ tab: 'hideout', hideoutModule: mod.normalizedName });
      }
    } else if (act === 'open-player-status') {
      switchTab('player-status');
    } else if (act === 'retry-player-status') {
      render();
    } else if (act === 'collection-shot') {
      collectionAction(async () => {
        if (!await api.openCollectionShot(el.getAttribute('data-tab'))) throw new Error('Cannot open collection screenshot');
      });
    } else if (act === 'collection-adjust') {
      collectionAction(mode => api.libraryCollectionAdjust({ mode, itemId: el.getAttribute('data-item'),
        delta: Number(el.getAttribute('data-delta')), basis: el.getAttribute('data-basis') }));
    } else if (act === 'collection-auto') {
      setCollected(el.getAttribute('data-item'), null);
    } else if (act === 'check-collect') {
      e.stopPropagation();   // 勾选不要冒泡到行上（行点击 = 打开详情）
    } else if (act === 'toggle-trait') {
      toggleTrait(el.getAttribute('data-id'));
    } else if (act === 'clear-traits') {
      state.traits.selected = [];
      saveTraitsState();
      renderKeepPageScroll();
    }
  });
  document.addEventListener('change', function (e) {
    if (state.tab==='resale' && Object.hasOwn(resaleDefaults,e.target.id)) {
      const {id,value,checked,type} = e.target;
      if (value==='multi') return;
      const selection = id==='resaleTraders' && value ? (value==='none' ? [] : [value]) : value;
      changeLibraryFilter(id,type==='checkbox' ? checked : selection);
      render().then(()=>document.getElementById(id)?.focus({preventScroll:true}));
      return;
    }
    if (state.tab==='collect' && e.target.matches('#hide-distant,#collect-unfinished')) {
      changeLibraryFilter(e.target.id==='hide-distant'?'hideDistant':'collectUnfinished',e.target.checked);
      void render(true);
      return;
    }
    if (e.target.matches('.list-tools > .category-depth') && PRICE_TABS.includes(state.tab)) {
      localStorage.setItem('library.' + state.tab + '.depth', e.target.value);
      state.pages[state.tab] = 1;
      render();
      return;
    }
    if (e.target.matches('[data-act="recipe-sort"],[data-act="column-sort"]')) {
      const option = e.target.selectedOptions[0];
      if (option?.value) setListSort(state.tab,option.value,option.dataset.dir);
      return;
    }
    if (e.target.matches('[data-act="only-unlocked"]')) {
      changeLibraryFilter('onlyUnlocked', e.target.checked);
      for (const tab of OFFER_TABS) state.pages[tab] = 1;
      render().then(() => $('#list-host [data-act="only-unlocked"]')?.focus());
      return;
    }
    const co = e.target.closest('[data-act="check-collect"]');
    if (co) setCollected(co.getAttribute('data-item'), co.checked);
  });
  window.addEventListener('keydown', function (e) {
    if (isEditableKeyEvent(e)) return;
    if (e.key === 'Escape') {
      if (document.querySelector('dialog[open]')) return;
      closeLibraryDetail();
    }
  });

  api.onState(collectionStateChanged);
  api.onSquadNeedsChanged?.(() => {
    state.facilityOwners.invalidate();
    if (state.tab === 'hideout') renderKeepCollectionScroll();
  });
  // 一次仓库确认会逐项通知，合并突发消息，避免为每件物品重算一遍全仓需求。
  const inventoryRefresh = debounce(invalidateCollection, 80);
  api.onQuestInventoryChanged(inventoryRefresh);
  api.onLibraryCollectionChanged(invalidateCollection);
  // 跳蚤价格后台刷新（每 3 分钟）：原地重读 economy/market，保留页签/搜索/分页
  api.onPricesUpdated(function () { invalidatePriceDumps(); });
  // 顶栏「刷新」：手动抓一次最新价格
  wireDataRefresh();
}

function showMissing(key, tab) {
  $('#list-host').innerHTML = '<div class="placeholder">「' + escapeHtml(tab.label) +
    '」页签的数据缺失，暂时不可用；其它页签不受影响。</div>';
  hideDetail();
}

const categoryViews = new Map();
async function render(priceUpdate = false) {
  if (materialPreview) { materialPreview.dirty = true; return; }
  const seq = ++renderSeq;
  // 跳转可能发生在不读经济快照的页签，也可能发生在前一次请求尚未返回时。
  if (pendingGoto) {
    await ensureDump('economy');
    if (seq !== renderSeq || !pendingGoto) return;
    const next = pendingGoto;
    pendingGoto = null;
    applyGoto(next);
  }
  let tab = TABS.filter(function (t) { return t.id === state.tab; })[0] || TABS[0];
  if (tab.id !== 'hideout' && !materialReturn) state.facilityOwners.invalidate(true);
  if (tab.id !== 'ritual') ritualUI.leave();
  paintTabs();
  paintMode();
  paintDataTime();
  $('#q').placeholder = tab.ph || '搜索…';
  $('#q').disabled = ['player-status','source'].includes(tab.id);
  const all = $('#library-search-all');
  if (all) {
    all.checked = !!state.searchAll;
    $('#library-search-scope').hidden = $('#q').disabled;
    $('#library-clear-filters').hidden = $('#q').disabled;
  }

  const host = $('#list-host');
  const previousTree = host.querySelector('#f-category');
  if (previousTree) categoryViews.set(previousTree.dataset.scope, categoryView(previousTree));
  if (tab.id !== 'player-status') {
    state.editSkill = null;
    if (mountedPlayerEditor) mountedPlayerEditor.returnFromSkills = tab.id === 'skills' &&
      (mountedPlayerEditor.element.parentElement === host || mountedPlayerEditor.returnFromSkills);
  }
  let loading = false;
  for (const key of tab.dumps) if (!state.data[key] && !state.loadErr[key]) loading = true;
  if (loading) host.innerHTML = '<div class="placeholder">正在加载数据…</div>';

  for (const key of tab.dumps) {
    await ensureDump(key);
    if (seq !== renderSeq) return;   // 加载期间用户又切了页签 / 换了模式，这次渲染作废
  }
  if (tab.id === 'boss' && !state.bossWiki) {
    const snapshot = await loadBossDetails();
    if (seq !== renderSeq) return;
    state.bossWiki = snapshot;
    state.povodyr = buildPovodyrReport(snapshot);
  }
  paintDataTime();
  // 加载期间 goto 可能把页签换掉了，重新取一次
  tab = TABS.filter(function (t) { return t.id === state.tab; })[0] || tab;
  paintTabs();
  $('#q').placeholder = tab.ph || '搜索…';
  $('#q').disabled = ['player-status','source'].includes(tab.id);

  for (const key of tab.dumps) {
    if (!state.data[key]) { showMissing(key, tab); return; }
  }
  try {
    if (tab.id === 'ledger') {
      hideDetail();
      const mode = state.mode;
      // 切换模式和关闭账本时立即撤下旧记录。配方或任务快照缺失也能核对本地货款。
      if (host.firstElementChild?.dataset.mode !== mode || (!state.fleaLedger && !priceUpdate)) {
        host.innerHTML = '<div class="placeholder">正在读取行情…</div>';
      }
      const [notes, market, requirements, baseline] = await Promise.all([
        ledger.read(mode, state.fleaLedger), ensureDump('market'), ensureDump('requirements'), ensureDump('marketBaseline'), ensureDump('quests'),
      ]);
      if (seq !== renderSeq) return;
      ledger.draw(host, { ...currentFilters(), searchAll:!!bypassLibraryFilters(), mode, modeLabel: modeLabel(), notes, enabled: state.fleaLedger, priceReasons: state.priceReasons, priceContext: priceReasonContext(mode), economy: state.data.economy,
        market, requirements, baseline, libraryLegacyRecipes:state.libraryLegacyRecipes, query: state.q, itemById, escapeHtml, fmtTime, fleaQuote, blockedOnFlea: cannotBuyOnFlea,
        traderName, hideoutName, refresh: render }, priceUpdate === true);
      return;
    }
    // 直接进收集页也要能解析任务 Wiki。索引缺失时仍允许查看库存，用分类页兜底。
    if (tab.id === 'collect' && !state.data.quests) {
      await ensureDump('quests');
      if (seq !== renderSeq) return;
    }
    if (collectionTab() && state.collectionDirty) {
      const snapshot = await api.libraryCollectionState();
      if (seq !== renderSeq) return;
      if (!snapshot || !['regular', 'pve', 'pvps'].includes(snapshot.mode) || !snapshot.inventory || !snapshot.hideoutLevels || !snapshot.taskNeeds) {
        throw new Error('Invalid collection snapshot');
      }
      applyCollectionResets(snapshot.collectionResetByMode);
      state.collection = snapshot;
      state.collectionDirty = false;
      paintMode();
    }
    if (tab.id === 'hideout') {
      await state.facilityOwners.load(state.collection.mode, () => api.squadNeeds());
      if (seq !== renderSeq) return;
    }
    const offers = OFFER_TABS.includes(tab.id);
    if (offers || tab.id === 'hideout' || PRICE_TABS.includes(tab.id) || tab.id === 'player-status' || tab.id === 'skills') {
      const mode = tab.id === 'hideout' ? state.collection.mode : state.mode;
      // Preserve the manual draft when state or prices update in the background.
      const editing = tab.id === 'player-status' && mountedPlayerEditor?.mode === mode && mountedPlayerEditor.element.parentElement === host;
      if (!state.playerContexts.has(mode) && !editing) {
        let context;
        try { context = await api.getProgressContext(mode); }
        catch (error) { console.warn('[资料库] 读取角色进度失败', error); }
        if (seq !== renderSeq) return;
        if (context) state.playerContexts.set(mode, context);
      }
      const context = state.playerContexts.get(mode);
      if (context) state.communityNames = context.communityNames !== false;
      if (offers || tab.id === 'hideout') {
        await Promise.all([ensureDump('quests'), ensureDump('cashUnlocks'),
          state.libraryLegacyRecipes && ['craft','barter'].includes(tab.id) && state.mode !== 'pvps' && ensureDump('marketBaseline')]);
        if (seq !== renderSeq) return;
        state.offerContext = context ? unlockContext(context, hideoutModules()) : null;
        if (context) state.offerContext.cashSnapshot = cashOfferSnapshotFor(state.data.cashUnlocks,state.data.economy,mode);
      }
    }
    restoreLibraryFilters();
    refreshingPrices = priceUpdate === true;
    try {
      if (refreshingPrices || !restoreList(tab.id)) renderTab(tab);
    } finally { refreshingPrices = false; }
    const menu = host.querySelector('#f-category');
    if (menu) {
      menu.dataset.scope = state.mode + '/' + tab.id;
      restoreCategoryView(menu, categoryViews.get(menu.dataset.scope));
    }
    if (state.pendingRowId) {
      state.pendingRowId = null;
      host.querySelector('tr.selected')?.scrollIntoView({ block: 'nearest' });
    }
    if (tab.id === 'player-status' && state.editSkill) {
      editSkill(state.editSkill);
      state.editSkill = null;
    }
  } catch (e) {
    if (seq !== renderSeq) return;
    console.error('[资料库] 页签渲染失败', e);
    host.innerHTML = '<div class="placeholder">这个页签渲染出错了，其它页签仍然可用。</div>';
    hideDetail();
  }
}

async function init() {
  referenceViewer = bindReferenceViewer();
  // did-finish-load can deliver a settings deep link before getState resolves.
  let booting = true;
  let initialGoto = null;
  api.onLibraryGoto(options => {
    if (booting) initialGoto = options;
    else onGoto(options);
  });
  // 初始模式：用户上次的手动选择优先；没有记录则用主进程判定的当前游戏模式
  // （日志认不出 PVP 赛季，所以 PVPS 只可能来自用户上次的手动选择或主进程的手动锁定）
  const saved = lsGet(LS_MODE, null);
  if (saved === 'pve' || saved === 'regular' || saved === 'pvps') state.mode = saved;
  try {
    const st = await api.getState();
    filtersForMode = globalThis.SunMapLibraryFilters.createLibraryFilterStore(st?.config?.libraryFilters, patch => api.setConfig(patch));
    if (!saved && st && (st.gameMode === 'pve' || st.gameMode === 'regular' || st.gameMode === 'pvps')) state.mode = st.gameMode;
    collectionStateChanged(st);
  } catch (e) {
    filtersForMode ||= globalThis.SunMapLibraryFilters.createLibraryFilterStore({}, patch => api.setConfig(patch));
    console.warn('[资料库] 读取当前游戏模式失败，按默认 PVE 显示', e);
  }
  loadCollect();
  loadTraitsState();
  wireChrome();
  booting = false;
  if (initialGoto) onGoto(initialGoto);
  else render();
  // 钥匙 -> 地图名索引（主进程现算）：到货后如果正停在钥匙页就重画一次，
  // 这样"搜地图名筛钥匙"从第一眼就可用，不用等用户切页签。
  api.keyMapIndex().then(function (m) {
    state.keyMaps = m || {};
    if (state.tab === 'keys') render();
  }).catch(function () { state.keyMaps = null; });
}

export { invalidatePriceDumps };
init();
