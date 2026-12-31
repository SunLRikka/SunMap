'use strict';

const { DEFAULT_BACKPACK_VALUE_THRESHOLD } = require('./backpack-value-contract');
const { detectBackpackRegions, isInsuredSlot } = require('./backpack-value-roi');
const { detectStashSlots, detectFoundInRaid } = require('./stash-shot-roi');
const { itemsForLabel, resolveSlotItem, needsStackQuantity } = require('./stash-shot');
const { buildEconIndex } = require('./econ-index');
const { bestTraderOffer } = require('../renderer/common/trader-payout');
const { blockedOnFlea, hasFleaQuote } = require('../renderer/common/flea-market');
const { backpackIconItems, singleGlyphItems, matchStashItemIcon } = require('./stash-shot-icons');

const yieldToRenderer = () => new Promise(resolve => setImmediate(resolve));

const goodCount = value => Number.isSafeInteger(value) && value > 0;
const isTaskItem = item => item?.questItem === true || item?.isQuestItem === true || item?.taskItem === true
  || item?.types?.some(type => /^(?:quest|task)(?:[-_ ]?item)?$/i.test(type));
const croppedLabels = new Map([['pmagd-6', 'PMAG D-60'], ['#fireklea', '#FireKlean'], ['h202', 'H2O2']]);
const isMoney = item => ['Roubles', 'Dollars', 'Euros'].includes(item.nameEn);

function isPassDocument(item) {
  // Battle Pass Document 跨季沿用同一分类。旧索引缺分类时按两季文件表的物品 ID 核对，避免误保同名文件。
  if (item.cat) return item.cat === '6a28212a0368f4438b0d0a45';
  if (!item.id) return false;
  return require('../data/season-documents.json').types[item.id]?.itemId === item.id
    || require('../data/season-2.json').types[item.id]?.itemId === item.id;
}

function bestBackpackPrice(item, mode, pricing = {}) {
  const manual = pricing.manual?.[mode]?.[item.id];
  if (pricing.preferManual && goodCount(manual)) {
    return { unitPrice: manual, priceSource: 'manual', traderId: null, priceComplete: true };
  }
  const record = item.p?.[mode];
  const fleaUnavailable = blockedOnFlea(item);
  const canEstimate = !fleaUnavailable && hasFleaQuote(record);
  const quotes = [record?.last, record?.avg].filter(goodCount);
  if (pricing.strategy === 'average') quotes.reverse();
  if (pricing.strategy === 'lower') quotes.sort((a, b) => a - b);
  if (pricing.strategy === 'low24' && goodCount(record?.low24)) quotes.unshift(record.low24);
  const flea = canEstimate && pricing.strategy !== 'trader' ? quotes[0] ?? null : null;
  // sell 由 sellFor 归一化而来，是商人付给玩家的卢布价。buy 是相反方向。
  const sell = bestTraderOffer(record, pricing.status, mode, pricing.traders);
  const estimate = pricing.stable?.[item.id];
  if (canEstimate && (pricing.strategy ?? 'stable') === 'stable' && goodCount(estimate) && (!sell || estimate >= sell.p)) {
    return {unitPrice:estimate, priceSource:'stable', traderId:null, priceComplete:true};
  }
  const useFlea = flea !== null && (!sell || flea >= sell.p);
  return {
    unitPrice: useFlea ? flea : sell?.p ?? null,
    priceSource: useFlea ? 'flea' : sell ? 'trader' : null,
    traderId: useFlea ? null : sell?.t ?? null,
    priceComplete: flea !== null || Boolean((fleaUnavailable || pricing.strategy === 'trader') && sell),
  };
}

function* protectionRows(rows) {
  for (const row of rows) {
    if (!row.poolGroups?.length) { yield row; continue; }
    if (row.category !== 'pool') yield row;
    for (const group of row.poolGroups) {
      yield { kind: row.kind, text: row.text, category: 'pool', ...group };
    }
  }
}

function protectionFor(context, getNeeds, protect, { protectFirNeeds, protectNonFirNeeds, policy }) {
  const reasons = new Set();
  const { itemId, item, mode, fir } = context;
  const passDocument = isPassDocument(item);
  if (passDocument) reasons.add('赛季文件 · 解锁通行证');
  if (policy.backpackProtectTaskItems !== false && isTaskItem(item)) reasons.add('任务物品');
  if (policy.backpackProtectMoney !== false && isMoney(item)) reasons.add('货币');
  let verified = false;
  const requirements = [];
  let firPending = false;
  let onlyPlainNeeds = false;
  if (typeof getNeeds === 'function') {
    try {
      const needs = getNeeds(itemId, mode);
      if (!Array.isArray(needs?.rows)) throw new Error('Invalid needs');
      verified = !needs.inventoryUnavailable;
      // 青色边框也可能来自游戏自动愿望，购买门槛只用于报价。只有仓库的主动保留能独立于缺口生效。
      if (needs.customKeep) reasons.add('仓库自定义保留');
      const noGap = verified && needs.inventory?.remaining === 0 && needs.inventory?.firRemaining === 0;
      const { remaining, firRemaining } = needs.inventory || {};
      const knowGapKinds = verified && Number.isSafeInteger(remaining) && Number.isSafeInteger(firRemaining);
      // 能否放弃取决于剩余需求，不取决于本格有没有勾。缺口不明或折叠了需求行时不出黄叉。
      onlyPlainNeeds = knowGapKinds && remaining >= 0 && firRemaining === 0 &&
        !needs.more?.tasks && !needs.more?.hideout && !isTaskItem(item) && !isMoney(item);
      for (const row of protectionRows(needs.rows)) {
        // 仓库已有可开同一扇门的钥匙时只提示位置用途。交付缺口仍按下方的正常库存规则处理。
        const door = row.kind === 'task' && (row.category === 'key' || row.opensDoor);
        if (door && !row.doorStatus?.owned) onlyPlainNeeds = false;
        if (door && policy.backpackProtectKeys !== false) {
          if (row.doorStatus?.owned) {
            requirements.push({ kind: 'task', text: row.text + ' · 开锁', ownedKey: row.doorStatus.label });
          } else {
            reasons.add('任务开门钥匙');
            requirements.push({ kind: 'task', text: row.text + ' · 开门', count: 1, fir: false });
          }
        }
        // 单品库存凑齐不代表「任意食物」等整组已够。只保护确实能填补缺口的候选。
        const pool = row.category === 'pool';
        if (row.category === 'key' || (pool ? row.poolRemaining === 0 : noGap || row.count === 0)) continue;
        if (row?.kind !== 'task' && row?.kind !== 'hideout') { verified = false; continue; }
        if (!pool && knowGapKinds && (row.fir ? firRemaining === 0 : remaining === firRemaining)) continue;
        // 任选组不计入单品的 firRemaining，须先检查每一组，再应用本格和用户的保护筛选。
        if (row.fir !== false || row.category === 'fir' || !goodCount(pool ? row.poolRemaining : row.count)) onlyPlainNeeds = false;
        if (row.kind === 'task' ? policy.backpackProtectTasks === false : policy.backpackProtectHideout === false) continue;
        if (row.fir ? !protectFirNeeds || fir === 'absent' : !protectNonFirNeeds) continue;
        if (pool && !goodCount(row.poolRemaining)) { reasons.add('需求未确认'); continue; }
        reasons.add(row.kind === 'task' ? '任务缺口' : '藏身处缺口');
        requirements.push({ kind: row.kind, text: pool ? row.text + ' · 任选合计还缺' : row.text,
          count: pool ? row.poolRemaining : row.count, fir: Boolean(row.fir) });
        if (row.fir && fir === 'pending') firPending = true;
        if (row.fir && fir === 'unknown') reasons.add('需要战局中获取（√未确认）');
      }
      // A summarized row has no FIR kind. Keep it conservatively if any enabled
      // demand can use this occurrence. The backpack's main provider sends all rows.
      const mayProtectOmitted = !noGap && (
        (protectFirNeeds && fir !== 'absent' && (!knowGapKinds || firRemaining > 0))
        || (protectNonFirNeeds && (!knowGapKinds || remaining > firRemaining))
      );
      if (mayProtectOmitted && policy.backpackProtectTasks !== false && needs.more?.tasks > 0) reasons.add('任务缺口');
      if (mayProtectOmitted && policy.backpackProtectHideout !== false && needs.more?.hideout > 0) reasons.add('藏身处缺口');
    } catch { reasons.add('需求未确认'); }
  }
  if (typeof protect === 'function') {
    try {
      const decision = protect(context);
      if (typeof decision === 'boolean' || typeof decision === 'string' || Array.isArray(decision)) {
        if (typeof getNeeds !== 'function') verified = true;
        if (decision === true) reasons.add('需要保留');
        for (const reason of Array.isArray(decision) ? decision : typeof decision === 'string' ? [decision] : []) {
          if (typeof reason === 'string' && reason.trim()) reasons.add(reason.trim());
        }
      } else { verified = false; }
    } catch { verified = false; }
  }
  if (!verified && !passDocument) reasons.add('需求未确认');
  const list = [...reasons];
  onlyPlainNeeds = onlyPlainNeeds && requirements.some(row => row.fir === false && !row.ownedKey) &&
    list.every(reason => reason === '任务缺口' || reason === '藏身处缺口');
  return { reasons: list, requirements, firPending, onlyPlainNeeds, passDocument };
}

/** Price and advice for occurrences whose OCR identity and layout have already been checked. */
function valueBackpackRows({ pricing, occurrences = [], mode = 'regular', threshold = DEFAULT_BACKPACK_VALUE_THRESHOLD,
  getNeeds, protect, policy = {}, protectFirNeeds = policy.protectFirNeeds !== false,
  protectNonFirNeeds = policy.protectNonFirNeeds !== false, backpackIgnoreInsured = policy.backpackIgnoreInsured === true } = {}) {
  const cutoff = Number.isFinite(threshold) && threshold >= 0 ? threshold : DEFAULT_BACKPACK_VALUE_THRESHOLD;
  const totals = { knownValue: 0, pricedRows: 0, unresolvedRows: 0, keepRows: 0, lowRows: 0 };
  const rows = occurrences.map(occurrence => {
    const { item, source, container, box, fir = 'unknown', count = null, reason = null, displayName } = occurrence;
    const equipped = source === 'equipment' && item;
    const width = equipped ? item.w ?? item.width : box.cols;
    const height = equipped ? item.h ?? item.height : box.rows;
    const { x, y, w, h } = box;
    const bounds = [x, y, w, h].every(Number.isFinite) ? { x, y, w, h } : null;
    const base = { source, ...(container ? { container } : {}), width, height, count, fir, bounds,
      ...(occurrence.insured ? { insured: true } : {}) };
    if (!item) {
      totals.unresolvedRows++;
      return { ...base, itemId: null, name: displayName || '未确认物品', iconUrl: null, unitPrice: null,
        priceSource: null, traderId: null, totalPrice: null, perSlot: null, advice: 'review',
        reasons: [reason || '物品未识别'] };
    }
    const itemId = item.id;
    const iconUrl = typeof item.icon === 'string' && /^[a-zA-Z0-9_-]+\.webp$/.test(item.icon)
      ? 'app://data/item-icons/' + item.icon : null;
    const price = bestBackpackPrice(item, mode, pricing);
    const quantity = goodCount(count) ? count : null;
    if (quantity && Number.isFinite(item.weight) && item.weight > 0) base.weightKg = item.weight * quantity;
    const gross = price.unitPrice * quantity;
    const totalPrice = price.unitPrice !== null && quantity !== null && Number.isSafeInteger(gross) ? gross : null;
    const slots = goodCount(width) && goodCount(height) ? width * height : 0;
    const perSlot = totalPrice !== null && slots > 0 ? totalPrice / slots : null;
    const { reasons, requirements, firPending, onlyPlainNeeds, passDocument } = protectionFor({ itemId, item, mode, fir, source, count: quantity },
      getNeeds, protect, { protectFirNeeds, protectNonFirNeeds, policy });
    const protectedItem = reasons.some(entry => entry !== '需求未确认');
    if (reason) reasons.push(reason);
    if (quantity === null && !reason) reasons.push('数量未确认');
    // M855 等弹药可能只有回收价。报价不足不等于物品没认出，也不能据此建议丢弃。
    if (!passDocument && price.unitPrice === null) reasons.push('当前模式无报价');
    else if (!passDocument && !price.priceComplete) reasons.push('跳蚤暂无报价，按商人回收价估算');
    const review = reason || quantity === null || !slots || (price.unitPrice !== null && totalPrice === null)
      || reasons.includes('需求未确认');
    // provisions 还包含针剂与绷带。保留原始估值，忽略策略与手动忽略在 HUD 和格子共用的入口执行。
    if (item.propsType === 'ItemPropertiesFoodDrink') base.food = true;
    const cheap = policy.backpackWarnLow !== false && !review && price.priceComplete && perSlot !== null && perSlot < cutoff;
    const low = cheap && !protectedItem;
    // 仍归入自留筛选并保留需求详情。确认帧到达前不提示放弃，避免先用临时报价闪一次叉。
    if (policy.backpackWarnLowNeeds === true && cheap && onlyPlainNeeds &&
        (fir === 'confirmed' || fir === 'absent') && !(backpackIgnoreInsured && occurrence.insured)) {
      base.lowNeed = true;
    }
    if (low && occurrence.insured) base.insuredLow = true;
    const advice = protectedItem ? 'keep' : review ? 'review'
      : low && !(backpackIgnoreInsured && occurrence.insured) ? 'low' : 'value';
    if (totalPrice !== null) { totals.knownValue += totalPrice; totals.pricedRows++; }
    if (review && protectedItem) base.needsReview = true;
    if (review) totals.unresolvedRows++;
    if (advice === 'keep') totals.keepRows++;
    if (advice === 'low') totals.lowRows++;
    const { priceComplete, ...quotes } = price;
    return { ...base, count: quantity, itemId, name: item.name || item.nameEn || itemId,
      iconUrl, ...quotes, totalPrice, perSlot, advice, reasons, requirements, firPending };
  });
  return { rows, totals, threshold: cutoff };
}

function labelCrop(slot, cell, retry = false) {
  const inset = retry ? 0 : Math.max(1, Math.round(cell * .025));
  return { x: slot.x + inset, y: slot.y + inset, w: slot.w - inset * 2, h: Math.round(cell * (retry ? .29 : .20)) };
}

function showsLabel({ width, pixels }, { x, y, w, h }) {
  // The empty grid often shows the world behind it. Only the much brighter
  // right-aligned label strip is a reason to schedule an OCR request.
  let bright = 0;
  // 邻格的高亮边框会漏进空位，文字证据须在边框以内。
  const pad = Math.max(2, Math.round(h * .15));
  for (let row = y + pad; row < y + h; row++) for (let col = x + Math.floor(w * .25); col < x + w - pad; col++) {
    const index = (row * width + col) * 4;
    if (Math.min(pixels[index], pixels[index + 1], pixels[index + 2]) >= 133 && ++bright >= 6) return true;
  }
  return false;
}

async function readText(ocrBox, box) {
  const result = await ocrBox(box);
  return (Array.isArray(result) ? result.map(row => row?.text) : String(result ?? '').split(/\r?\n/))
    .map(text => String(text ?? '').trim()).filter(Boolean).join(' ');
}

// 只有格子尺寸和图像证据同时吻合才恢复短名。海报画面里的印刷字会被拼到标签前面，
// 夹板的首字母会被口袋快捷键盖住，白色胶带常常整行无字。
async function recoverBackpackLabel(index, image, slot, texts, loadItemIcon) {
  const { cols, rows } = slot;
  const confirm = (short, minimum, margin) => matchStashItemIcon(image, slot, itemsForLabel(index, short)
    .filter(i => i.w === cols && i.h === rows && i.short === short), loadItemIcon, minimum, margin);
  // 大急救包与独头弹同名。只有四格药包才允许用错读的 i 恢复 l。
  if (cols === 2 && rows === 2 && texts.some(t => /^grizziy$/i.test(t))) return confirm('Grizzly', .75);
  if (cols === 2 && rows === 2 && texts.some(t => /(?:^|\s)海报$/.test(t))) return confirm('海报', .69, .12);
  const tools = backpackIconItems(index).filter(i => i.w === cols && i.h === rows);
  if (cols === 1 && rows === 2 && texts.some(t => /^inse[ao0]$/i.test(t)))
    return matchStashItemIcon(image, slot, tools.filter(i => i.short === 'Inseq'), loadItemIcon, .66);
  if (cols !== 1 || rows !== 1) return null;
  if (texts.some(t => /^cpu风房$/i.test(t))) return confirm('CPU风扇', .69);
  if (slot.source === 'pockets' && texts.some(t => /(?:^|\s)[5-8](?:\s|$)/.test(t)) &&
      texts.every(t => /^(?:[5-8OR]\s*)?(?:布洛?)?(?:\s*[5-8OR])?$/i.test(t))) return confirm('布洛芬', .74);
  if (slot.source === 'pockets' && texts.some(t => /^(?:[5-8]\s*)?t?i?gzres[ao0q]$/i.test(t))) {
    const inset = Math.round(slot.w * .025);
    const splints = tools.filter(i => i.short === 'Tigzresq');
    return await matchStashItemIcon(image, slot, splints, loadItemIcon, .54)
      || matchStashItemIcon(image, { ...slot, x: slot.x + inset, y: slot.y + inset }, splints, loadItemIcon, .54);
  }
  if (texts.every(t => !t || /^(?:管?道)?胶带$/.test(t))) {
    const tapes = tools.filter(i => ['管道胶带', '胶带', 'KEK'].includes(i.short));
    return matchStashItemIcon(image, slot, tapes, loadItemIcon, .82, .16);
  }
  return null;
}

async function parseLabel(byText, text, slot, image, cell, equipmentTypes, loadItemIcon, readStack) {
  if (slot.container === 'armband' && /^evas[l1]on$/i.test(text)) text = 'Evasion';
  if (equipmentTypes?.includes('specialSlot') && /^[千于]扰器$/.test(text)) text = '干扰器';
  if (equipmentTypes?.includes('specialSlot')) text = text.replace(/^([绿红黄]色信号)棒?\s*26[×xX]75$/, '$1棒');
  if (slot.source === 'pockets') text = text.replace(/^[5-8]\s+|\s+[5-8]$/g, '');
  if (slot.cols === 1 && slot.rows === 2 && /^aquamar[l1]?$/i.test(text)) text = 'Aquamari';
  let candidates = itemsForLabel(byText, text), count = null;
  if (!candidates.length) {
    const clipped = croppedLabels.get(text.toLowerCase().replace(/\s+/g, ''));
    if (clipped) candidates = itemsForLabel(byText, clipped);
  }
  if (!candidates.length) {
    const medical = text.match(/^(.+?)\s+(?:\d{1,4}(?:\/\d{1,4})?|[A-Za-z])$/u)?.[1];
    // Nearby durability/status glyphs can enter the label crop. Only accept
    // this fallback for an exact medical label; the glyph is not a stack count.
    if (medical) candidates = itemsForLabel(byText, medical).filter(item => item.types?.includes('meds'));
  }
  if (!candidates.length) {
    const suffix = text.match(/^(.+?)\s*[×xX]\s*(\d{1,6})$/u);
    if (suffix) { candidates = itemsForLabel(byText, suffix[1]); count = Number(suffix[2]); }
  }
  const fits = candidates.filter(item => equipmentTypes
    ? equipmentTypes.some(type => type === item.cat || type === item.category || item.types?.includes(type))
    : ((item.w === slot.cols && item.h === slot.rows) || (item.h === slot.cols && item.w === slot.rows)));
  let item = await resolveSlotItem(image, slot, cell, fits, loadItemIcon, () => count ?? readStack());
  if (!item && slot.rigInset && fits.length > 1 && fits.every(i => i.short === 'GEN M3')) {
    // 独立胸挂袋从外框起算，弹匣图案略偏下。只在同名、同占格候选中复核，保留原图标阈值及领先差。
    item = await matchStashItemIcon(image, { ...slot, y: slot.y + slot.rigInset, w: slot.w + slot.rigInset }, fits, loadItemIcon);
  }
  // OCR 有时会把型号或格内其他数字拼成「×999999」。只有散装弹药和货币按堆叠数量计价。
  if (item) return { item, count: needsStackQuantity(item) || isMoney(item) ? count : 1 };
  // Prestige variants of a dogtag share their faction text. A helmet label also
  // omits the Ronin paint variant. Preserve the identified family for review.
  if (fits.length > 1 && slot.container === 'dogtag' && /^(?:USEC|BEAR)$/i.test(text)) {
    return { item: null, count, displayName: `${text.toUpperCase()} 狗牌`, reason: '狗牌版本待确认' };
  }
  if (fits.length > 1 && equipmentTypes && text === '浪人面罩') {
    return { item: null, count, displayName: 'DevTac 浪人面罩', reason: '面罩配色待确认' };
  }
  return { item: null, count,
    reason: fits.length > 1 ? '物品重名' : candidates.length ? '占格不符' : '物品未识别' };
}

/**
 * Pure image analysis; pixel buffers are BGRA. Pass a cached detection and economy byText
 * index when the caller has them. OCR accepts an integer {x,y,w,h} crop and returns text
 * or [{text}]. getNeeds(itemId, mode) returns {rows, more, inventory?, inventoryUnavailable?}.
 * protect({itemId,item,mode,fir,source,count}) returns false, true, or reason text/list.
 * The absence of a matching FIR badge is unknown. Both callbacks are synchronous.
 */
async function analyzeBackpackImage({ width, height, pixels, detection, economyItems, byText,
  mode = 'regular', pricing, estimatePrices, threshold, policy, ocrBox, getNeeds, protect, protectFirNeeds, protectNonFirNeeds,
  includeEquipment = true, excludedEquipment, backpackIgnoreInsured, onValuation, onProvisional, loadItemIcon, signal }) {
  const image = { width, height, pixels };
  const { status, regions } = detection ?? detectBackpackRegions(image, { includeEquipment, excludedEquipment });
  const occurrences = [];
  if (status === 'inventory' && typeof ocrBox === 'function') {
    const index = byText ?? buildEconIndex(Array.isArray(economyItems) ? { items: economyItems } : economyItems).byText;
    let glyphs;
    for (const [i, region] of regions.entries()) for (const box of detection?.slots?.[i] ??
        (region.equipmentTypes ? [region] : detectStashSlots(image, region))) {
      signal?.throwIfAborted();
      const equipmentInset = region.equipmentTypes ? Math.round(box.w * (region.container === 'special1' ? .34
        : region.equipmentTypes.includes('specialSlot') ? 0 : .31)) : 0;
      const labelBox = { ...box, x: box.x + equipmentInset, w: box.w - equipmentInset };
      const crop = labelCrop(labelBox, region.cell);
      const extended = labelCrop(labelBox, region.cell, true);
      if (!showsLabel(image, extended)) continue;
      const position = { source: region.source, container: region.container, box, cell: region.cell,
        insured: isInsuredSlot(image, box, region.cell) };
      let label, count;
      try {
        // 独立胸挂袋比背包格多出一圈边，F-1 末位和部分弹药数字紧贴右下角。
        const rigInset = (region.source === 'rig' || region.container === 'rig') && region.cols === 1
          ? Math.round(region.cell * .025) : 0;
        const slot = { ...box, source: region.source, rigInset };
        // Both label attempts and the final valuation must use the same counter.
        let stackCount;
        const readStack = async () => {
          if (stackCount !== undefined) return stackCount;
          const inset = Math.max(1, Math.round(region.cell * .02));
          const h = Math.round(region.cell * .22);
          const counter = await readText(ocrBox, { x: box.x + Math.floor(box.w * .37),
            y: box.y + box.h - h - inset + rigInset, w: box.w - Math.floor(box.w * .37) - inset, h });
          stackCount = /^[1-9]\d{0,8}$/.test(counter) ? Number(counter) : null;
          return stackCount;
        };
        const parse = text => parseLabel(index, text, slot, image, region.cell, region.equipmentTypes, loadItemIcon, readStack);
        const text = await readText(ocrBox, crop);
        label = await parse(text);
        if (!label.item) {
          // Widen the strip downwards to recover clipped descenders and secondary pieces of the name.
          const retryCrop = { ...extended, h: Math.min(box.h, Math.max(extended.h, Math.round(region.cell * .24))) };
          if (rigInset && /-$/.test(text)) retryCrop.w += rigInset;
          if (!text && region.source === 'right' && region.container === 'container') {
            // 悬停的灰色底色会吞掉靠右的短标签，收窄重试区以免夹入图案。
            const inset = Math.round(region.cell * .19);
            retryCrop.x += inset;
            retryCrop.w -= inset;
          }
          const retryText = await readText(ocrBox, retryCrop);
          let retry = await parse(retryText);
          if (!retry.item && slot.source === 'pockets' && /(?:^|\s)[5-8](?:\s|$)/.test(retryText)) {
            // 左侧热键数字会和右上角简称粘在一起。
            const inset = Math.round(region.cell * .36);
            retry = await parse(await readText(ocrBox, { x: box.x + inset, y: box.y + 1,
              w: box.w - inset - 1, h: Math.round(region.cell * .25) }));
          }
          if (!retry.item && region.equipmentTypes?.includes('specialSlot') && /色信号/.test(retryText)) {
            retry = await parse(await readText(ocrBox, { ...extended, h: Math.round(region.cell * .43) }));
          }
          if (!retry.item && slot.cols === 1 && slot.rows === 2 && text.length <= 1 && retryText.length <= 1) {
            glyphs ??= singleGlyphItems(index);
            const item = await matchStashItemIcon(image, slot, glyphs, loadItemIcon, .8);
            if (item) retry = { item, count: null };
          }
          if (!retry.item && region.equipmentTypes?.includes('gun')) {
            // Some custom weapon labels append a preset nickname after the base item.
            // Recover the base only when its exact standalone short name is unique.
            const lead = retryText.match(/^([\p{L}\d-]{3,})\s+\S/u)?.[1];
            if (lead) retry = await parse(lead);
          }
          if (!retry.item && !region.equipmentTypes && label.reason === '物品未识别' && retry.reason === '物品未识别') {
            const recovered = await recoverBackpackLabel(index, image, slot, [text, retryText], loadItemIcon);
            if (recovered) retry = { item: recovered, count: null };
          }
          if (retry.item || label.reason === '物品未识别') label = retry;
        }
        count = label.count;
        if (label.item && (needsStackQuantity(label.item) || isMoney(label.item)) && count === null) {
          count = await readStack();
        } else if (label.item && count === null) { count = 1; }
      } catch {
        occurrences.push({ ...position, fir: 'unknown', reason: 'OCR 暂不可用' });
        continue;
      }
      occurrences.push({ ...position, fir: 'pending', count, item: label.item,
        reason: label.item ? null : label.reason, displayName: label.displayName });
    }
  }
  signal?.throwIfAborted();
  const payloadFor = () => ({ status, mode, regions, imageSize: { width, height },
    ...valueBackpackRows({ pricing, occurrences, mode, threshold, policy, protect, protectFirNeeds, protectNonFirNeeds, backpackIgnoreInsured,
      getNeeds: typeof getNeeds === 'function' ? cachedNeeds : undefined }) });
  const needsById = new Map();
  function cachedNeeds(itemId, mode) {
    if (!needsById.has(itemId)) needsById.set(itemId, getNeeds(itemId, mode));
    return needsById.get(itemId);
  }
  if (onProvisional && occurrences.some(row => row.item)) {
    onProvisional({ ...payloadFor(), phase: 'provisional' });
    // Allow the main process to send/render the first result before the badge pass.
    await yieldToRenderer();
  }
  for (const row of occurrences) {
    const { box, cell } = row;
    const visibleBadgeArea = box.w >= cell * .5 && box.h >= cell * .5
      && box.x >= 0 && box.y >= 0 && box.x + box.w <= width && box.y + box.h <= height;
    row.fir = detectFoundInRaid(image, box, cell) ? 'confirmed' : visibleBadgeArea ? 'absent' : 'unknown';
  }
  if (estimatePrices && (pricing?.strategy ?? 'stable') === 'stable') {
    const ids = occurrences.map(row => row.item?.id).filter(Boolean);
    pricing = {...pricing, stable:await estimatePrices(mode,ids)};
    signal?.throwIfAborted();
  }
  const result = { ...payloadFor(), phase: 'final' };
  // 仅保留格子识别结果和需求快照用于现场重算，不保留原始截图及 OCR 闭包。
  onValuation?.({ occurrences, needsById, pricing, mode, policy });
  return result;
}

module.exports = { detectBackpackRegions, analyzeBackpackImage, recognizeBackpackImage: analyzeBackpackImage,
  valueBackpackRows, bestBackpackPrice };
