'use strict';

const { blockedOnFlea, fleaQuote } = require('../renderer/common/flea-market');
const { fleaAccess } = require('./item-demand');
const { isMode, recipeMode } = require('./game-mode');
const { formatTraderLevel } = require('../renderer/common/trader-level');
const { missingUnlocks, hasKnownTaskUnlock } = require('../renderer/common/player-state');

const MIN_GAIN = 5000;
const MIN_GAIN_RATIO = 0.20;
const positiveInt = value => Number.isSafeInteger(value) && value > 0;
const validId = value => typeof value === 'string' && value.length > 0;

// tarkov.dev's listing fee model. Apply the known Intelligence Center discount;
// there is no Hideout Management skill value in player progress.
function fleaListingFee(base, quote, count = 1, intelligenceLevel = 0) {
  if (![base, quote, count].every(positiveInt)) return null;
  const deviation = Math.log10(base / quote);
  const itemPower = deviation > 0 ? deviation ** 1.08 : deviation;
  const offerPower = deviation <= 0 ? (-deviation) ** 1.08 : -deviation;
  const fee = Math.ceil((base * 0.03 * 4 ** itemPower + quote * 0.03 * 4 ** offerPower) * count);
  return Number.isSafeInteger(fee) ? Math.ceil(fee * (intelligenceLevel >= 3 ? 0.7 : 1)) : null;
}

// 低等级时也要计入材料解锁后可卖的价值，否则会把暂时只能卖商人的差额误报成利润。
function netSale(item, mode, count, intelligenceLevel, pmcLevel, input) {
  const record = item?.p?.[mode];
  if (!record) return null;
  const vendor = (Array.isArray(record.sell) ? record.sell : []).reduce((best, row) =>
    positiveInt(row?.p) ? Math.max(best, row.p) : best, 0) * count;
  if (blockedOnFlea(item)) return positiveInt(vendor) ? vendor : null;
  const { offers, referenceSell } = fleaQuote(record);
  const level = fleaAccess(item, pmcLevel, false, mode).list;
  if (offers === 0 || !positiveInt(referenceSell) || (level && !positiveInt(pmcLevel))) return null;
  if (!input && level && pmcLevel < level) return null;
  // 产物按当前能成交的较低价估算，不把历史高价当作可兑现收入。
  const price = !input && positiveInt(record.last) ? Math.min(record.last, referenceSell) : referenceSell;
  const fee = fleaListingFee(record.base, price, count, intelligenceLevel);
  if (fee === null) return null;
  const net = price * count - fee;
  const total = input ? Math.max(net, vendor) : net;
  return positiveInt(total) ? total : null;
}

function tally(lines) {
  if (!Array.isArray(lines) || !lines.length) return null;
  const items = new Map();
  for (const row of lines) {
    if (!validId(row?.item) || !positiveInt(row.count)) return null;
    if (row.tool === true) continue; // Reusable tools are not consumed per run.
    const count = (items.get(row.item) || 0) + row.count;
    if (!positiveInt(count)) return null;
    items.set(row.item, count);
  }
  return items.size ? items : null;
}

/** Index a market snapshot once, independently of prices and player progress. */
function buildConversionIndex({ barters = [], crafts = [], hideout } = {}) {
  const byInput = new Map();
  const stations = new Map((hideout?.modules || []).map(station => [station.id, station.normalizedName]));
  for (const [kind, list] of [['barter', barters], ['craft', crafts]]) {
    const hasSeason = list?.some(r => r?.mode === 'pvps');
    for (const recipe of list || []) {
      const ownerId = kind === 'craft' ? recipe?.stationId : recipe?.traderId;
      if (!validId(recipe?.id) || !validId(ownerId) || !positiveInt(recipe.level)) continue;
      if (!isMode(recipe.mode) || (kind === 'barter' && !formatTraderLevel(recipe.level))) continue;
      if (!hasKnownTaskUnlock(recipe)) continue;
      const inputs = tally(recipe.require);
      const outputs = tally(recipe.reward);
      if (!inputs || !outputs) continue;
      const entry = { kind, recipe, hasSeason, inputs, outputs, stationKey: stations.get(ownerId) };
      for (const itemId of inputs.keys()) {
        if (!byInput.has(itemId)) byInput.set(itemId, []);
        byInput.get(itemId).push(entry);
      }
    }
  }
  return byInput;
}

/**
 * Per batch, value each output at best net sale and subtract other inputs at
 * their quoted flea purchase price (or vendor opportunity cost for no-flea goods).
 * F3 uses one occupied item footprint as a normalized reference when count is
 * null. Backpack rows pass confirmed counts and only credit whole batches.
 */
function bestConversionHint({ index, itemsById, itemId, mode, context, count = null, slots,
  nameTrader = () => '', nameStation = () => '', enabled = true } = {}) {
  if (enabled === false || !isMode(mode) || !context || !positiveInt(slots)) return null;
  if (count !== null && !positiveInt(count)) return null;
  const candidates = index?.get(itemId);
  if (!candidates?.length) return null;
  const item = itemsById?.get(itemId);
  if (!item) return null;
  const levels = context.hideoutLevels || {};
  const intelligenceLevel = levels['intelligence-center'] ?? levels['5d484fdf654e7600691aadf8'] ?? 0;
  const pmcLevel = context.playerStatus?.pmcLevel;
  const sell = (entry, units) => netSale(entry, mode, units, intelligenceLevel, pmcLevel, entry === item);
  let best = null;
  for (const { kind, recipe, hasSeason, inputs, outputs, stationKey } of candidates) {
    if (recipe.mode !== recipeMode(mode, hasSeason) || outputs.has(itemId)) continue;
    const unlockRecipe = stationKey && levels[recipe.stationId] == null ? { ...recipe, stationId: stationKey } : recipe;
    if (missingUnlocks(unlockRecipe, context).length) continue;
    const inputCount = inputs.get(itemId);
    const batches = count === null ? 1 : Math.floor(count / inputCount);
    if (!positiveInt(batches)) continue;
    const direct = sell(item, inputCount);
    if (direct === null) continue;
    const materials = [{ name: item.name || item.nameEn || itemId, count: inputCount, focus: true }];
    let otherCost = 0;
    for (const [id, units] of inputs) {
      if (id === itemId) continue;
      const material = itemsById.get(id);
      const noFlea = blockedOnFlea(material);
      const listing = material?.p?.[mode];
      const { offers, referenceBuy } = fleaQuote(listing);
      const level = fleaAccess(material, pmcLevel).buy;
      // 缺少可买报价时不推配方。辅料不能按低于当前采购价的历史价格入账。
      const price = noFlea ? sell(material, 1) : offers === 0 || (level && !(pmcLevel >= level))
        ? null : Math.max(referenceBuy || 0, positiveInt(listing?.last) ? listing.last : 0);
      if (!positiveInt(price)) { otherCost = NaN; break; }
      otherCost += price * units;
      materials.push({ name: material.name || material.nameEn || id, count: units, unitCost: price, owned: Boolean(noFlea) });
    }
    if (!Number.isSafeInteger(otherCost)) continue;
    const tools = recipe.require.filter(line => line.tool === true).map(({ item: id, count }) => {
      const tool = itemsById.get(id);
      return { name: tool?.name || tool?.nameEn || id, count };
    });
    let proceeds = 0;
    const rewards = [];
    for (const [id, units] of outputs) {
      const reward = itemsById.get(id);
      const value = sell(reward, units);
      if (value === null) { proceeds = NaN; break; }
      proceeds += value;
      rewards.push({ itemId: id, name: reward.name || reward.nameEn || id, count: units });
    }
    if (!Number.isSafeInteger(proceeds)) continue;
    const batchValue = proceeds - otherCost;
    const batchGain = batchValue - direct;
    if (batchGain < MIN_GAIN || batchGain < direct * MIN_GAIN_RATIO) continue;
    const leftover = count === null ? 0 : count - batches * inputCount;
    const leftoverValue = leftover ? sell(item, leftover) : 0;
    const directValue = count === null ? direct : sell(item, count);
    if (leftoverValue === null || directValue === null) continue;
    const value = count === null ? batchValue / inputCount : batchValue * batches + leftoverValue;
    const gain = count === null ? batchGain / inputCount : value - directValue;
    if (gain <= 0 || !Number.isSafeInteger(Math.ceil(value))) continue;
    const perSlot = Math.floor(value / slots);
    const extraPerSlot = Math.floor(gain / slots);
    if (extraPerSlot <= 0 || (best && (extraPerSlot < best.extraPerSlot
      || (extraPerSlot === best.extraPerSlot && recipe.id >= best.recipeId)))) continue;
    best = {
      kind, recipeId: recipe.id, inputCount, batches: count === null ? null : batches,
      ownerName: kind === 'barter' ? nameTrader(recipe.traderId, recipe.trader) || recipe.trader || '商人'
        : nameStation(stationKey || recipe.stationId) || '藏身处',
      level: recipe.level,
      ...(kind === 'barter' ? { levelLabel: 'LL ' + formatTraderLevel(recipe.level) } : {}),
      outputs: rewards,
      materials, tools, otherCost, proceeds, batchGain,
      perSlot, extraPerSlot,
    };
  }
  return best;
}

function withBackpackConversionHints(payload, quote) {
  if (typeof quote !== 'function' || payload?.status !== 'inventory' || !Array.isArray(payload.rows)) return payload;
  return { ...payload, rows: payload.rows.map(row => {
    if (!row.itemId || !positiveInt(row.count) || !positiveInt(row.width) || !positiveInt(row.height)) return row;
    const conversionHint = quote(row.itemId, row.count, row.width * row.height);
    return conversionHint ? { ...row, conversionHint } : row;
  }) };
}

module.exports = { buildConversionIndex, bestConversionHint, withBackpackConversionHints, fleaListingFee };
