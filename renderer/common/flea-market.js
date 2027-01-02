'use strict';

// 主进程和资料库都要处理同一批旧快照，不能只在下次抓取时纠正。
(() => {
  const positive = n => Number.isSafeInteger(n) && n > 0;
  const MAX_SCAN_AGE = 48 * 3600000;
  const trustedSource = source => source === 'json.tarkov.dev' || source === 'json.tarkov.dev (tarkov.dev)';
  function blockedOnFlea(item) {
    if (!item || item.fleaAllowed === false) return true;
    // 弹药（如 M856）同时带 noFlea 和具体解锁等级。0 和 99 不能证明可交易。
    const gatedAmmo = item.types?.includes('ammo') && positive(item.minFlea) && item.minFlea < 99;
    return !!item.types?.includes('noFlea') && !gatedAmmo;
  }

  // 上游的 0 代表普通跳蚤门槛。没有等级字段时仍需核对，不能当作已经解锁。
  function fleaBuyLevel(item) {
    const level = item?.minFlea;
    return level === 0 ? 15 : positive(level) ? level : null;
  }

  // 无任务门槛的一级直购是买家的现成替代。核对全部商人，避免低价的高阶报价掩盖另一个一级渠道。
  function openTraderPrice(offers) {
    let best = Infinity;
    for (const o of offers || []) {
      if (o?.t && positive(o.p) && o.level === 1 && (o.taskUnlock === null ||
        Array.isArray(o.taskUnlock) && !o.taskUnlock.length)) best = Math.min(best, o.p);
    }
    return best === Infinity ? null : best;
  }

  // 旧快照可能没记挂单数。任一来源明确为零时，都不能用另一份历史报价恢复挂单。
  function hasFleaQuote(record, requireCount = false) {
    if (!record || (record.currency != null && record.currency !== 'RUB')) return false;
    const count = record.offers;
    const wiki = record.wikiFlea?.offers;
    return (count == null || positive(count)) && (wiki == null || positive(wiki)) &&
      (!requireCount || count != null || wiki != null);
  }

  function fleaDisplayPrice(record) {
    return hasFleaQuote(record) ? [record.last, record.avg].find(positive) ?? null : null;
  }

  // 账本、历史索引与需求模型共用同一批可信挂单。资料更新时间不能代替市场扫描时间。
  function snapshotOffer(item, mode, fetchedAt, blocked = blockedOnFlea(item)) {
    if (blocked || !['regular', 'pve'].includes(mode)) return null;
    const q = item?.p?.[mode];
    if (!positive(q?.last) || !positive(q.offers) || !hasFleaQuote(q)) return null;
    const age = Date.parse(fetchedAt) - Date.parse(q.scan);
    if (!(age >= 0 && age <= MAX_SCAN_AGE)) return null;
    if (mode === 'pve' && item.p.regular) {
      // 两个模式各自的本地历史不能让复制来的同一条报价变成独立样本。
      const regular = item.p.regular;
      if (['last','offers','scan','avg','low24','high24','base'].every(k => q[k] === regular[k])) return null;
    }
    return q.last;
  }

  function fleaQuote(record, { withCaution = false } = {}) {
    const wiki = record?.wikiFlea;
    const fallback = [record?.avg, record?.last].find(positive) ?? null;
    const offers = record?.offers === 0 ? 0 : wiki?.offers ?? record?.offers;
    const quote = {
      offers: Number.isSafeInteger(offers) && offers >= 0 ? offers : null,
      referenceBuy: positive(wiki?.buy) ? wiki.buy : fallback,
      referenceSell: positive(wiki?.sell) ? wiki.sell : fallback,
    };
    // 仅详情与 F3 需要提示。表格批量排序不解析时间，也不把资料更新时间当成市场扫描。
    if (withCaution && positive(record?.last) && hasFleaQuote(record)) {
      const notes = [];
      if (positive(quote.offers) && quote.offers <= 3) notes.push('仅 ' + quote.offers + ' 个挂单，最低价易波动');
      const age = Date.now() - Date.parse(record.scan);
      if (age > MAX_SCAN_AGE) notes.push('距上次市场扫描已超过 48 小时');
      else if (!(age >= 0)) notes.push('缺少有效的市场扫描时间');
      if (notes.length) quote.quoteCaution = notes.join('。') + '。请在游戏内核对报价。';
    }
    return quote;
  }
  // 三级情报中心减免 30%，管理技能每级放大设施效果 1%。精英等级没有第 51 次加成。
  const FLEA_MAX_DISCOUNT = 45;
  function fleaDiscount(intelligence, management) {
    const level = intelligence === 3 ? 3 : 0;
    const extra = level && Number.isInteger(management) && management > 0 && management <= 51
      ? 3 * Math.min(50, management) / 1000 : 0;
    return { level, extra };
  }

  function feeSourcesHtml(intelligence, management) {
    const { level, extra } = fleaDiscount(intelligence, management);
    const center = Number.isInteger(intelligence) && intelligence >= 1 && intelligence <= 3 ? intelligence + ' 级' : '未录入或未建造';
    const skill = Number.isInteger(management) && management >= 0 && management <= 51 ? management + ' 级' : '未录入';
    return '<div class="fee-sources">' +
      '<button type="button" data-act="open-unlock" data-kind="station" data-module="intelligence-center">' +
      '<img alt="" src="app://data/hideout-icons/5d484fdf654e7600691aadf8.webp">情报中心 ' + center +
      '<b>' + (level ? '减免 30%' : '未减免') + '</b></button>' +
      '<button type="button" data-act="skill" data-skill-id="HideoutManagement">' +
      '<img alt="" src="app://data/profile-icons/HideoutManagement.webp">藏身处管理 ' + skill +
      '<b>' + (extra ? '减免 ' + +(extra * 100).toFixed(1) + '%' : '未减免') + '</b></button>' +
      '<small>情报中心达到 3 级后，藏身处管理每级再减 0.3 个百分点，合计最高 ' + FLEA_MAX_DISCOUNT + '%。</small></div>';
  }

  // 2026-12-30 中文 Wiki 物品页计算器。两项费率均为 5%，合计折扣后取整。
  // 手动试算传入包含设施和技能的总减免比例，避免叠加两次。
  function rawFee(base, quote, intelligenceLevel, extraDiscount) {
    const ratio = Math.log10(quote / base);
    const power = n => n > 0 ? n ** 1.08 : n;
    const reduction = (intelligenceLevel === 3 ? .3 : 0) + extraDiscount;
    return .05 * (base * 4 ** power(-ratio) + quote * 4 ** power(ratio)) * (1 - reduction);
  }

  function fleaListingFee(base, quote, count = 1, intelligenceLevel = 0, extraDiscount = 0) {
    if (![base, quote, count].every(positive) || !Number.isFinite(extraDiscount) || extraDiscount < 0 ||
        extraDiscount > (FLEA_MAX_DISCOUNT - (intelligenceLevel === 3 ? 30 : 0)) / 100) return null;
    const total = Math.round(count * rawFee(base, quote, intelligenceLevel, extraDiscount));
    return Number.isSafeInteger(total) ? total : null;
  }

  function listingOutcome(base, price, intelligenceLevel = 0, extraDiscount = 0) {
    const fee = fleaListingFee(base, price, 1, intelligenceLevel, extraDiscount);
    return fee == null ? null : { price, fee, net:price-fee };
  }

  // 先找平滑曲线的峰值，避免取整导致的长平台让搜索提前收敛。它不保证能按该价成交。
  function bestFleaListing(base, intelligenceLevel = 0, extraDiscount = 0) {
    if (fleaListingFee(base, base, 1, intelligenceLevel, extraDiscount) == null) return null;
    const net = p => p - rawFee(base, p, intelligenceLevel, extraDiscount);
    let lo = base, hi = 2 * base;
    while (hi < Number.MAX_SAFE_INTEGER / 2 && net(hi) > net(hi/2)) hi *= 2;
    while (hi-lo > 4) {
      const step = Math.floor((hi-lo)/3);
      if (net(lo+step) < net(hi-step)) lo += step;
      else hi -= step;
    }
    let peak = lo;
    for (let p=lo+1; p<=hi; p++) if (net(p)>net(peak)) peak = p;
    return listingOutcome(base, peak, intelligenceLevel, extraDiscount);
  }

  // 只优化单件挂价减手续费。回收价仅用于比较，不能作为成本或需求预测传回估值模型。
  function fleaProfit(base, traderPrice, intelligence, management) {
    const {level,extra} = fleaDiscount(intelligence,management);
    const peak = bestFleaListing(base,level,extra);
    return peak && {...peak, gain:positive(traderPrice) ? peak.net-traderPrice : null,
      discount:+((level === 3 ? 30 : 0)+extra*100).toFixed(2)};
  }

  // 卖给商人是可放弃的机会。只在净收入上升段反求首次追平回收价的整数挂价。
  function vendorParity(base, vendor, intelligenceLevel = 0, extraDiscount = 0) {
    if (!positive(base) || !positive(vendor)) return null;
    let lo = vendor, hi = base;
    if (listingOutcome(base, hi, intelligenceLevel, extraDiscount)?.net < vendor) {
      const peak = bestFleaListing(base, intelligenceLevel, extraDiscount);
      if (!peak || peak.net < vendor) return null;
      hi = peak.price;
    }
    while (lo < hi) {
      const mid = lo + Math.floor((hi-lo)/2);
      if (listingOutcome(base, mid, intelligenceLevel, extraDiscount)?.net >= vendor) hi = mid;
      else lo = mid + 1;
    }
    return listingOutcome(base, lo, intelligenceLevel, extraDiscount)?.net >= vendor ? lo : null;
  }

  // 历史只保留真实扫描。按扫描时间去重，同一小时内的刷新不能重复计权。
  function priorScans(records, base, end) {
    if (!positive(base) || !Number.isFinite(end) || !Array.isArray(records)) return [];
    const hours = new Map();
    for (const row of records) {
      if (!Array.isArray(row)) continue;
      const [at, price, previousBase] = row;
      if (!positive(at) || !positive(price) || previousBase !== base || at >= end || end-at > 7 * 86400000) continue;
      const slot = Math.floor(at / 3600000);
      if (!hours.has(slot) || at > hours.get(slot)[0]) hours.set(slot, [at, price, base]);
    }
    return [...hours.values()].sort((a,b) => a[0]-b[0]).slice(-24);
  }

  // 资料库主图与简报共用同一组展示数据。随包基准只补可核验的早期挂价，不改变短期预测。
  function chartScans(item, mode, economy, baseline) {
    const q = item.p?.[mode];
    const end = Date.parse(q?.scan), fetched = Date.parse(economy?.fetchedAt);
    if (!['regular','pve'].includes(mode) || !trustedSource(economy?.source) || blockedOnFlea(item) ||
        (q?.currency && q.currency !== 'RUB') || !(end <= fetched && fetched-end <= MAX_SCAN_AGE)) return [];
    const rows = Array.isArray(q.scanHistory) ? [...q.scanHistory] : [];
    const old = baseline?.history?.[mode]?.[item.id];
    if (baseline?.schema === 1 && baseline.source === 'json.tarkov.dev' &&
        fetched >= Date.parse(baseline.s2?.economyAt)) rows.push(old);
    const scans = priorScans(rows,q.base,end);
    const price = snapshotOffer(item, mode, economy.fetchedAt);
    if (price) {
      // 与简报的采样规则一致，同一小时保留最后一次挂价，缺基价时只显示本次。
      if (Math.floor(scans.at(-1)?.[0]/3600000) === Math.floor(end/3600000)) scans.pop();
      scans.push([end,price,q.base]);
    }
    return scans.slice(-24);
  }

  // 对比的是完成同一笔自用需求的总价。其他材料与产出单位必须按同一批次计。
  // 资料库 report.routes 每项含 title、input、output、price（本品挂价）、marketPrice（产物挂价）、
  // count（本品用量）、units（产物数量）、rest（其余耗材合计）、condition（门槛）、note（用途）。
  // vendor 为产物直购，alternative 为其他路径取得同一批产物的总成本，均可缺失。
  function recipeValue(route, price = route.price, marketPrice = route.marketPrice) {
    const { count, units, rest, vendor, alternative } = route;
    if (!(count > 0 && units > 0 && rest >= 0)) return null;
    const options = [];
    if (positive(vendor?.price)) options.push({ ...vendor, total:vendor.price * units });
    if (positive(marketPrice)) options.push({ source:'跳蚤', locked:route.marketLocked, total:marketPrice * units });
    if (positive(alternative)) options.push({ source:route.alternativeSource || '其他配方', locked:route.alternativeLocked, total:alternative });
    const materialCost = positive(price) ? Math.ceil(price * count + rest) : null;
    // 同一笔需求的全服理论上限只看最低成本。个人进度只影响当前可以买的来源。
    options.sort((a,b) => a.total - b.total);
    for (const option of options) {
      option.ceiling = Math.max(0, Math.floor((option.total-rest) / count));
      option.saving = materialCost == null ? null : option.total-materialCost;
    }
    return { materialCost, options, theoreticalBest:options[0], best:options.find(o => !o.locked) };
  }

  const api = { recipeValue, blockedOnFlea, fleaBuyLevel, openTraderPrice, trustedSource, snapshotOffer, hasFleaQuote, fleaDisplayPrice, fleaQuote, fleaDiscount, feeSourcesHtml, FLEA_MAX_DISCOUNT, fleaProfit, fleaListingFee, listingOutcome, bestFleaListing, vendorParity, priorScans, chartScans };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.AquaFleaMarket = api;
})();
