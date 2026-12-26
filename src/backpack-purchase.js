'use strict';

const { TRADER_IDS, hasKnownTaskUnlock, missingUnlocks } = require('../renderer/common/player-state');
const { formatTraderLevel } = require('../renderer/common/trader-level');

const { blockedOnFlea } = require('../renderer/common/flea-market');
const positive = price => Number.isSafeInteger(price) && price > 0;

function cashOffers(item, mode, fetchedAt, snapshot) {
  const matching = fetchedAt && snapshot?.schemaVersion === 1
    && Array.isArray(snapshot.traders) && snapshot.economyFetchedAt === fetchedAt ? snapshot.byMode?.[mode] : null;
  if (!matching) return item.p?.[mode]?.buy || [];
  return (matching[item.id] || []).map(row => ({
    t: snapshot.traders[row[0]], p: row[1], level: row[2], taskUnlock: row[3],
  }));
}

function purchaseConditions(offer, taskName) {
  const conditions = [];
  if (positive(offer.level) && offer.level <= 4) conditions.push('信任度 ' + formatTraderLevel(offer.level));
  for (const id of new Set([offer.taskUnlock].flat())) {
    if (typeof id === 'string' && id) conditions.push('完成「' + (taskName(id) || '待确认任务') + '」');
  }
  return conditions.join(' · ');
}

function createBackpackPurchaseLookup({ mode, fetchedAt, snapshot, context, traderName, taskName }) {
  const { playerStatus } = context;
  const progress = { ...context, doneTaskIds: new Set(context.doneTaskIds) };
  const describe = ({ type, id, level }) => type === 'trader'
    ? traderName(id) + ' 信任度 ' + formatTraderLevel(level) : '任务「' + (taskName(id) || '待确认任务') + '」';

  return item => {
    if (!item) return [];
    const record = item.p?.[mode];
    if (!record) return [];
    const result = [];
    const fleaPrice = record.last;
    const fleaAllowed = !blockedOnFlea(item);
    if (fleaAllowed && positive(fleaPrice) && (record.offers == null || positive(record.offers))) {
      // 快照的 0 表示无额外物品限制，仍需达到跳蚤市场的基础等级。
      const level = mode === 'pvps' ? null : item.minFlea === 0 ? 15 : positive(item.minFlea) ? item.minFlea : null;
      const state = !level || !positive(playerStatus?.pmcLevel) ? 'unknown'
        : playerStatus.pmcLevel < level ? 'locked' : 'available';
      const reason = mode === 'pvps' ? '维和者全局任务后用欧元交易' : state === 'locked' ? `需 Lv${level}` : state === 'unknown' && level ? `Lv${level} 可购` : '';
      result.push({ source: 'flea', name: '跳蚤购入', price: fleaPrice, level, state, reason });
    }

    const cash = cashOffers(item, mode, fetchedAt, snapshot);
    let cheapest;
    for (const offer of cash) {
      if (!offer?.t || !positive(offer.p) || offer.p > (cheapest?.price ?? Infinity)) continue;
      const traderId = TRADER_IDS[String(offer.t).toLowerCase()] || offer.t;
      const level = offer.level;
      const knownLevel = Number.isInteger(level) && level >= 1 && level <= 4;
      const missing = missingUnlocks({ traderId, level: knownLevel ? level : undefined, taskUnlock: offer.taskUnlock }, progress);
      const known = knownLevel && hasKnownTaskUnlock(offer) && playerStatus?.traders?.[traderId]?.level != null;
      const unmet = missing.filter(gate => gate.type === 'task' || playerStatus?.traders?.[traderId]?.level != null);
      const state = unmet.length ? 'locked' : known ? 'available' : 'unknown';
      if (offer.p === cheapest?.price && (cheapest.state === 'available'
        || (cheapest.state === 'unknown' && state === 'locked'))) continue;
      const reason = unmet.length ? unmet.map(describe).join(' · ') : known ? '' : '购买条件待确认';
      cheapest = { source: 'trader', name: traderName(traderId) + '购入', price: offer.p, state, reason };
    }
    if (cheapest) result.push(cheapest);
    return result;
  };
}

module.exports = { createBackpackPurchaseLookup, cashOffers, purchaseConditions };
