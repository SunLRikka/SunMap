'use strict';

const { unlockOnStart, missingUnlocks, hasKnownTaskUnlock, TRADER_IDS } = require('../renderer/common/player-state');
const { fleaAccess } = require('./item-demand');
const { purchaseConditions } = require('./backpack-purchase');
const { hideoutName } = require('./hideout-names');
const { recipeMode: modeForRecipes } = require('./game-mode');
const { christmasGate, christmasTreeStationId } = require('../renderer/common/christmas-rules');
const buildings = require('../data/item-labels/buildings.json');
const startedKeys = require('../data/started-keys.json');
const traderSlugs = new Map(Object.entries(TRADER_IDS).map(([slug,id]) => [id,slug]));

// 有些配方是单件折算价（例如白卡每张 17.5 GP），库存和补购只能按整数件计算。
// 限定为能精确还原的小批次，避免将上游四舍五入的 0.99 猜作 99 换 100。
function barterBatch(recipe, id) {
  const reward = recipe.reward?.find(row => row.item === id)?.count ?? (recipe.reward ? 0 : 1);
  if (!Number.isSafeInteger(reward) || reward <= 0) return null;
  const amounts = new Map();
  for (const { item, count } of recipe.require) {
    if (!item || !Number.isFinite(count) || count <= 0) return null;
    amounts.set(item, (amounts.get(item) || 0) + count);
  }
  const exact = n => Number.isSafeInteger(Math.round(n)) && Math.round(n) > 0 && Math.abs(n - Math.round(n)) < 1e-8;
  for (let scale = 1; scale <= 10; scale++) {
    if (![...amounts.values()].every(n => exact(n * scale))) continue;
    if (scale === 1) return { amounts, reward };
    const gcd = (a,b) => b ? gcd(b, a % b) : a;
    let factor = reward * scale;
    if (!Number.isSafeInteger(factor)) return null;
    for (const count of amounts.values()) factor = gcd(factor, Math.round(count * scale));
    for (const [item, count] of amounts) amounts.set(item, Math.round(count * scale) / factor);
    return { amounts, reward: reward * scale / factor, scaled: true };
  }
  return null;
}

// 配方用设施 ID，玩家进度用 normalizedName。制作与兑换的赛季覆盖范围可能不同。
function carryCraftIndex(market) {
  const stations = new Map((market.hideout?.modules || []).map(m => [m.id,m.normalizedName]));
  const byReward = new Map();
  const seasonal = market.crafts?.some(r=>r.mode==='pvps');
  for (const recipe of market.crafts || []) {
    const station = stations.get(recipe.stationId);
    if (!station || !recipe.require?.length) continue;
    for (const {item} of recipe.reward || []) {
      if (!byReward.has(item)) byReward.set(item,[]);
      byReward.get(item).push({ ...recipe, stationId:station });
    }
  }
  const tree = christmasTreeStationId(market,'regular');
  return (id, mode) => (byReward.get(id) || []).filter(r=>r.mode===modeForRecipes(mode,seasonal) &&
    (r.stationId!=='christmas-tree' || tree));
}

function carrySupply({ ids, items, mode, recipeMode, stock, needs, context, barters, crafts, traderName, taskName, cash = item => item?.p?.[mode]?.buy }) {
  const progress = { ...context, doneTaskIds: new Set(context.doneTaskIds) };
  const status = context.playerStatus;
  const ok = n => Number.isSafeInteger(n) && n > 0;
  const balances = new Map();
  function balance(id) {
    if (!balances.has(id)) {
      const { total = 0, fir = 0 } = stock[id] || {};
      const demand = total ? needs(id) : {};
      // 缺带勾物不能靠额外的普通库存填平。优先留带勾的，剩余才计入随身可用。
      const mustFir = Math.min(demand.reserved || 0, demand.reservedFir || 0);
      const reserved = Math.min(total, (demand.reserved || 0) - mustFir + Math.min(fir, mustFir));
      balances.set(id, { total, fir, reserved, available: total - reserved });
    }
    return balances.get(id);
  }
  function gate(row) {
    if (row.stationId) {
      const unlock = row.stationId === 'christmas-tree' ? christmasGate(row,mode) : row;
      const known = ok(row.level) && hasKnownTaskUnlock(unlock) && context.hideoutLevels?.[row.stationId] != null;
      const ready = known && !missingUnlocks({...row,taskUnlock:unlock.taskUnlock},progress).length;
      const name = hideoutName(row.stationId) + (ok(row.level) ? ' ' + row.level + ' 级' : '');
      const tasks = [unlock.taskUnlock].flat().filter(id=>typeof id==='string' && id)
        .map(id=>({id,name:taskName(id) || '待确认任务',done:progress.doneTaskIds.has(id)}));
      return { name, tasks, known, ready, duration:row.duration,
        label:[name, !known ? '解锁待核对' : !ready ? '未解锁' : ''].filter(Boolean).join(' · ') };
    }
    const traderId = TRADER_IDS[row.t] || row.t || row.traderId;
    const conditions = purchaseConditions(row, taskName);
    const known = ok(row.level) && row.level <= 4 && hasKnownTaskUnlock(row) && status?.traders?.[traderId]?.level != null;
    const ready = known && !missingUnlocks({ ...row, traderId }, progress).length;
    const name = traderName(traderId);
    const label = [name, conditions, !known ? '解锁待核对' : !ready ? '未解锁' : ''].filter(Boolean).join(' · ');
    const tasks = [...new Set([row.taskUnlock].flat())].filter(id => typeof id === 'string' && id)
      .map(id => ({ id, name: taskName(id) || '待确认任务', done:progress.doneTaskIds.has(id),
        ...(unlockOnStart(id,row.itemId,traderId,row.level) ? {onStart:true,accepted:progress.checkedTaskIds?.includes(id) === true} : {}) }));
    return { label, name, traderId, slug:traderSlugs.get(traderId), level:row.level, tasks, known:!!known, ready:!!ready };
  }
  function purchase(item) {
    const record = item?.p?.[mode];
    const market = fleaAccess(item, status?.pmcLevel, true, mode);
    const quotes = [];
    if (!market.blocked && market.buy && status?.pmcLevel >= market.buy && ok(record?.last) && record.offers !== 0) {
      quotes.push({ kind:'flea', name:'跳蚤', label:'跳蚤', ready:true, price:record.last });
    }
    for (const offer of (item && cash(item)) || []) {
      if (offer.t && ok(offer.p)) quotes.push({ kind:'buy', ...gate({...offer, itemId:item.id}), price: offer.p });
    }
    return quotes.sort((a,b) => Number(b.ready) - Number(a.ready) || a.price - b.price);
  }
  const rub = n => n.toLocaleString('zh-CN') + ' ₽';
  return Object.fromEntries([...new Set(ids)].filter(id => items.has(id)).map(id => {
    const quotes = purchase(items.get(id));
    let obtainable = quotes.some(q => q.ready);
    const offers = quotes.map(q => q.label + ' · ' + rub(q.price));
    const sources = [...quotes];
    const seen = new Set();
    for (const r of [...(barters?.get(id) || []), ...(crafts?.(id,mode) || [])]) {
      const craft = !!r.stationId;
      if ((!craft && r.mode && r.mode !== recipeMode) || !r.require?.length) continue;
      const kind = craft ? 'craft' : 'barter';
      const signature = JSON.stringify([kind,r.stationId || r.traderId,r.level,r.taskUnlock,r.duration,r.reward,r.require]);
      if (seen.has(signature)) continue;
      seen.add(signature);
      const rule = gate({...r, itemId:id});
      const batch = barterBatch(r, id);
      if (!batch) {
        if (craft) continue;
        sources.push({ kind:'barter', ...rule, unknownBatch:true });
        offers.push(rule.label + ' · 兑换比例待核对，批次以游戏为准');
        continue;
      }
      let canFill = rule.ready;
      let cost = 0;
      const lines = [];
      const materials = [];
      for (const [key, count] of batch.amounts) {
        const item = items.get(key);
        const { available } = balance(key);
        const lacking = Math.max(0, count - available);
        const source = lacking > 0 && key !== id && purchase(item).find(q => q.ready);
        const label = (item?.short || item?.name || '未收录材料') + ' ×' + count;
        if (!ok(count) || !item || (lacking > 0 && !source)) canFill = false;
        if (source) cost += lacking * source.price;
        const tool = craft && r.require.some(part=>part.item===key && part.tool);
        materials.push({ id:key, name:item?.name || item?.short || '未收录材料', short:item?.short, ...(tool ? {tool:true} : {}),
          count, available, lacking, source:source || null });
        lines.push((tool ? '工具 ' : '') + label + (lacking <= 0 ? '（有）' : '（缺 ' + lacking + (source ? '，' + source.label + '补购' : '，需收集') + '）'));
      }
      const quantity = batch.reward > 1 || batch.scaled ? ' ×' + batch.reward : '';
      sources.push({ kind, ...rule, materials, cost, reward:batch.reward, scaled:!!batch.scaled, canFill });
      offers.push(rule.label + (craft ? ' · 制作' : ' · 兑换') + quantity + ' · ' + lines.join('、') + (cost ? ' · 补购约 ' + rub(cost) : '')
        + (batch.scaled ? ' · 按比例折算，批次以游戏为准' : ''));
      obtainable ||= canFill;
    }
    // 配方材料会被消耗，不能借用。仅进图开门可动用一把普通上交预留，并保留其原始预留数。
    const carrying = { ...balance(id) };
    const hints = [];
    for (const grant of startedKeys[id] || []) {
      if (context.checkedTaskIds?.includes(grant.taskId) && !progress.doneTaskIds.has(grant.taskId)
          && (!grant.modes.length || grant.modes.includes(mode)))
        hints.push('「' + taskName(grant.taskId) + '」接取邮件发放 ×' + grant.count + '，请核对是否已领取');
    }
    const uses = items.get(id)?.uses;
    if (uses > 1 && carrying.reserved && !carrying.available) {
      const demand = needs(id);
      if (demand.reusableDoorKey && carrying.total > Math.min(carrying.fir, demand.reservedFir || 0)
          && carrying.total >= (demand.reserved || 0) - Math.max(0, (demand.reservedFir || 0) - carrying.fir)) {
        carrying.available = 1;
        hints.push('上交预留可先开门，满耐久 ' + uses + ' 次，请保留最后一次使用次数');
      }
    }
    return [id, { ...carrying, ...(hints.length ? { carryNote:hints.join('。') } : {}),
      name:items.get(id)?.name || items.get(id)?.short, offers, sources, obtainable, building: buildings[id] || '' }];
  }));
}
module.exports = { carrySupply, carryCraftIndex };
