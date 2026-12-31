'use strict';
const { foldText } = require('./search-fold');
const { stashScrollEvidence, mergeStashResults } = require('./stash-shot-scroll');
const { readContainerTag } = require('./stash-shot-tags');
const { readCondition, hasConditionCounter } = require('./stash-condition');
const { matchStashItemIcon, isFlashDrivePair, resolveFlashDrivePair } = require('./stash-shot-icons');
const { isDogtag, dogtagCase, matchDogtag } = require('./stash-shot-dogtags');

const CURRENCY = new Set(['Roubles', 'Dollars', 'Euros']);
const isCurrency = item => ['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568'].includes(item.id)
  || CURRENCY.has(item.nameEn) || ['卢布', '美元', '欧元'].includes(item.name);
// The requested pantry/gunpowder inventory includes craft ingredients which
// are absent from the quest/hideout-upgrade lookup in the current dump.
const extraInventory = new Set(['Gunpowder "Kite"', 'Gunpowder "Eagle"', 'Gunpowder "Hawk"', 'Can of beef stew (Large)', 'Can of beef stew (Small)', 'Can of humpback salmon']);
const isQuestItem = item => item.questItem === true || item.isQuestItem === true || item.taskItem === true
  || item.types?.some(type => /^(?:quest|task)(?:[-_ ]?item)?$/i.test(type));
const isRelevant = (item, taskItems) => !isCurrency(item) && !isQuestItem(item)
  && (Object.hasOwn(taskItems, item.id) || extraInventory.has(item.nameEn) || needsStackQuantity(item) || item.id === '5d235b4d86f7742e017bc88a' || item.types?.includes('ammoBox'));

// In-game short names sometimes differ from the localized economy dump. Only
// explicit, observed aliases are added; no fuzzy matching of arbitrary tags.
const LABEL_ALIASES = new Map([
  ['细鳞大马哈', '细鳞大马哈鱼罐头'],
  ['士力架', '士腻架'],
  ['半面中', '半面巾'], ['半面市', '半面巾'],
]);
function itemsForLabel(byText, text) {
  const key = foldText(text);
  let items = byText.get(key) || byText.get(foldText(LABEL_ALIASES.get(key))) || [];
  // 截图写「员工S2」，离线库的简称却是 User S2。两季中文译名不同，用英文全名和季号核对。
  const season = !items.length && key.match(/^([\u4e00-\u9fff]{2})s([12])$/);
  if (season) {
    const titles = new Set((byText.get(season[1]) || []).map(i => i.nameEn).filter(t => / \(Season 1\)$/.test(t)));
    if (titles.size === 1) {
      const full = [...titles][0].replace('Season 1', 'Season ' + season[2]);
      items = (byText.get(foldText(full)) || []).filter(i => i.nameEn === full);
    }
  }
  return [...new Map(items.map(item => [item.id, item])).values()];
}


// 仓库 OCR 的短名常与其他物品重复。仅接受完整、唯一的名称/短名；
// 数量必须与标签同一行并明确有乘号，避免把耐久度、弹药数当作库存。
function recognizeStashText(text, byText, taskItems) {
  const matched = new Map(), unresolved = [];
  const get = label => itemsForLabel(byText, label);
  for (const raw of String(text || '').split(/\r?\n/)) {
    const label = raw.trim();
    if (!label) continue;
    let items = get(label), count = 1;
    if (!items.length) {
      const suffix = label.match(/^(.+?)\s*[×xX]\s*(\d{1,6})$/u);
      if (suffix) {
        items = get(suffix[1]);
        count = Number(suffix[2]);
      }
    }
    if (items.length && items.every(isQuestItem)) continue;
    items = items.filter(item => !isQuestItem(item));
    if (items.length !== 1 || count < 1) {
      unresolved.push({ text: label, reason: items.length > 1 ? '重名' : '未识别' });
      continue;
    }
    const item = items[0];
    if (!isRelevant(item, taskItems)) continue;
    const entry = matched.get(item.id) || { itemId: item.id, name: item.name || item.id, count: 0, foundInRaidCount: 0, labels: [] };
    entry.count += count;
    entry.labels.push(label);
    matched.set(item.id, entry);
  }
  return { matched: [...matched.values()], unresolved };
}
module.exports = { isQuestItem, recognizeStashText, itemsForLabel, slotBackground, beefCan, needsStackQuantity, isCurrency, isRelevant, resolveSlotItem };

const { detectStashRegions, detectStashSlots, detectFoundInRaid } = require('./stash-shot-roi');

// The rarity tint in the empty label corner is independent of the object art.
// Use only a dominant tint and leave contradictory colors unresolved.
function slotBackground(image, slot, cell) {
  const votes = { blue: 0, green: 0, red: 0, black: 0, violet: 0 };
  let total = 0;
  for (let y = slot.y + Math.round(cell * .045); y < slot.y + cell * .18; y++) {
    for (let x = slot.x + Math.round(cell * .045); x < slot.x + cell * .27; x++) {
      const i = (y * image.width + x) * 4;
      const b = image.pixels[i], g = image.pixels[i + 1], r = image.pixels[i + 2];
      if (Math.max(r, g, b) > 80 || Math.min(r, g, b) < 6) continue;
      total++;
      if (g - r >= 7 && g - r <= 17 && b - g >= 2 && b - g <= 20) votes.blue++;
      if (g - r >= 4 && g - r <= 14 && g - b >= 8 && g - b <= 19) votes.green++;
      if (r - g >= 15 && r - g <= 30 && g - b >= 0 && g - b <= 10) votes.red++;
      if (b - g >= 10 && r - g >= 5 && b >= r) votes.violet++;
      if (Math.max(r, g, b) - Math.min(r, g, b) <= 4) votes.black++;
    }
  }
  return total >= cell * .4 ? Object.keys(votes).find(color => votes[color] / total >= .65) : undefined;
}

// Both localized beef cans have exactly the same short name, size and rarity.
// Their art differs: the tall can's blue body versus the short can's olive label.
// Thresholds measured from the bundled grid icons, with an abstention interval.
function beefCan(image, slot, candidates) {
  if (candidates.length !== 2 || !candidates.every(item => /^Can of beef stew \((Small|Large)\)$/.test(item.nameEn || ''))) return null;
  let cyan = 0, total = 0;
  for (let y = slot.y + Math.round(slot.h * .28); y < slot.y + slot.h * .85; y++) {
    for (let x = slot.x + Math.round(slot.w * .2); x < slot.x + slot.w * .8; x++) {
      const i = (y * image.width + x) * 4;
      const b = image.pixels[i], g = image.pixels[i + 1], r = image.pixels[i + 2];
      total++;
      if (g - r >= 10 && b - r >= 12 && b >= 45) cyan++;
    }
  }
  const fraction = cyan / total;
  const size = fraction >= .27 ? 'Large' : fraction <= .16 ? 'Small' : null;
  return size && candidates.find(item => item.nameEn.endsWith(`(${size})`));
}

// Sample the interior, excluding the label and status badge. A small 3×3
// average tolerates the lattice phase and color variation between slots.
function medicationSignature(image, slot) {
  const signature = [];
  for (let row = 0; row < 10; row++) for (let col = 0; col < 12; col++) {
    const x = Math.round(slot.x + slot.w * (.12 + col * .063));
    const y = Math.round(slot.y + slot.h * (.22 + row * .065));
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += image.pixels[((y + dy) * image.width + x + dx) * 4 + c];
      signature.push(sum / 9);
    }
  }
  return signature;
}
function medicationDistance(a, b) {
  return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
}

function needsStackQuantity(item) {
  return item.types?.includes('ammo') && !item.types.some(type => ['grenade', 'ammoBox', 'container'].includes(type));
}

// A package and its loose contents can have the same label AND footprint.
// A numeric counter breaks a tie, but never overrides a confident package
// match. A missing counter is not evidence that this must be a package.
async function resolveSlotItem(image, slot, cell, fits, loadItemIcon, readStack) {
  if (fits.length < 2) return fits[0] || null;
  if (isFlashDrivePair(slot, fits)) return resolveFlashDrivePair(image, slot, fits, loadItemIcon);
  // 普通半面巾与三种迷彩共用短名，绿色还有两个变体。仅在中性底色且普通款唯一时消歧。
  if (fits.every(item => item.short === '半面巾') && slotBackground(image, slot, cell) === 'black') {
    const plain = fits.filter(item => item.bg === 'default');
    if (plain.length === 1) return plain[0];
  }
  // 两种折叠车钥匙的模型和 40 次耐久完全相同，旧版为紫底，流通版为蓝底。
  if (fits.every(item => ['blue', 'green', 'red', 'black', 'violet'].includes(item.bg))
    && new Set(fits.map(item => item.bg)).size === fits.length) {
    const bg = slotBackground(image, slot, cell);
    const colored = fits.find(item => item.bg === bg);
    if (colored) return colored;
  }
  // 斜纹遮罩下半面巾与原图相关度会降到 0.56；降低门槛时同步拉大与次选的差距。
  const masked = fits.every(item => item.short === '半面巾');
  const visual = beefCan(image, slot, fits) || await matchStashItemIcon(image, slot, fits, loadItemIcon,
    masked ? .54 : undefined, masked ? .25 : undefined);
  if (visual) return visual;
  // 仓库斜纹覆盖了半面巾两侧的空白，三条普通款整图仅 0.51～0.52。
  // 仅对这组同名物品复核中央布料的纹理，缩小取样范围后要求更大的领先幅度。
  if (masked) return matchStashItemIcon(image, slot, fits, loadItemIcon, .56, .35, true);
  const stacks = fits.filter(needsStackQuantity);
  if (stacks.length && stacks.length < fits.length && await readStack() > 1) {
    return stacks.length === 1 ? stacks[0] : matchStashItemIcon(image, slot, stacks, loadItemIcon);
  }
  return null;
}

/** Read the label and, when needed, counter of each verified rectangle. OCR receives
 * integer coordinates in the original screenshot. It may return plain text or
 * positioned lines, but the crop itself establishes which item owns the label.
 * Optional loadItemIcon(item) decodes local art to {width,height,pixels: BGRA}.
 * Visual matching is limited to same-label candidates with the same footprint. */
async function recognizeStashImage({ width, height, pixels, roiMode = 'auto', byText, taskItems, ocrBox, loadItemIcon }) {
  const image = { width, height, pixels, roiMode };
  const regions = detectStashRegions(image);
  const matched = new Map(), unresolved = [], occurrences = [], unidentified = [];
  if (!regions.length) {
    return { matched: [], unresolved: [{ text: '截图', reason: '未检测到完整的指定仓库网格，请选择对应截图' }], regions };
  }
  const itemsFor = text => itemsForLabel(byText, text);
  const notes = (text, reason, slot, extra = {}) => unresolved.push({ text, reason, box: { x: slot.x, y: slot.y, w: slot.w, h: slot.h }, ...extra });
  for (const region of regions) {
    if (region.kind === 'container') {
      const header = await readContainerTag(image, region, region.cell, itemsFor, ocrBox);
      if (header) Object.assign(region, { tag: header.tag, containerId: header.containerId, containerIds: header.containerIds });
    }
    const dogtags = await dogtagCase(region, itemsFor, ocrBox);
    for (const slot of detectStashSlots(image, region, { taggedContainers: true })) {
      const tagged = region.kind === 'stash' && await readContainerTag(image, slot, region.cell, itemsFor, ocrBox);
      if (slot.needsContainerTag && !tagged) continue;
      // Item name is right-aligned in the top strip. No durability, capacity,
      // ammo counter, character equipment, title bar or other panels are read.
      const inset = Math.max(1, Math.round(region.cell * .025));
      const box = { x: slot.x + inset, y: slot.y + inset, w: slot.w - inset * 2, h: Math.round(region.cell * .20) };
      const readLabel = async crop => {
        const result = await ocrBox(crop);
        return (Array.isArray(result) ? result.map(r => r.text) : String(result || '').split(/\r?\n/)).map(s => String(s || '').trim()).filter(Boolean).join(' ');
      };
      let text = tagged ? tagged.name : await readLabel(box);
      const dogtag = dogtags && await matchDogtag(image, slot, text, dogtags, loadItemIcon);
      if (dogtags && !dogtag) {
        if (text) notes('狗牌', '图案无法确认，请核对', slot);
        continue;
      }
      if (dogtag) text = dogtag.name;
      // A 1-cell label can be clipped at a subpixel divider. Retry only when
      // the first crop is empty/unrecognized, expanding to the item divider
      // and increasing text height without borrowing pixels from adjacent slots.
      if (!itemsFor(text).length && !/^(.+?)\s*[×xX]\s*(\d{1,6})$/u.test(text)) {
        const retry = await readLabel({ x: slot.x, y: slot.y, w: slot.w, h: Math.round(region.cell * .29) });
        if (itemsFor(retry).length) text = retry;
        // Single-character labels (药、书) sometimes disappear in wide strips.
        // The game right-aligns labels, so retry the right half of the same tile.
        if (!itemsFor(text).length && slot.cols > 1 && !/^[×xX]/u.test(text)) {
          const x = slot.x + Math.round(slot.w * .45);
          const rightLabel = await readLabel({ x, y: slot.y, w: slot.x + slot.w - x, h: Math.round(region.cell * .24) });
          if (itemsFor(rightLabel).length) text = rightLabel;
        }
        if (!itemsFor(text).length && slot.cols === 1) {
          const x = slot.x + Math.round(slot.w * .46);
          const narrow = await readLabel({ x, y: slot.y, w: slot.x + slot.w - x, h: Math.round(region.cell * .30) });
          if (itemsFor(narrow).length && (foldText(narrow).length === 1 || foldText(narrow) === '半面巾')) text = narrow;
        }
      }
      if (!text) { if (slot.cols === 1 && slot.rows === 1) unidentified.push({ ...slot, cell: region.cell }); continue; }
      let candidates = dogtag ? [dogtag] : itemsFor(text), count = 1, explicitCount = false;
      if (tagged) candidates = candidates.filter(i => tagged.containerIds.includes(i.id));
      if (!candidates.length) {
        const suffix = text.match(/^(.+?)\s*[×xX]\s*(\d{1,6})$/u);
        if (suffix) { candidates = itemsFor(suffix[1]); count = Number(suffix[2]); explicitCount = true; }
      }
      if (!dogtag && !candidates.some(item => isRelevant(item, taskItems))) {
        if (!candidates.length && slot.cols === 1 && slot.rows === 1) unidentified.push({ ...slot, cell: region.cell });
        continue;
      }
      const fits = candidates.filter(item => !isQuestItem(item) && Number.isInteger(item.w) && Number.isInteger(item.h)
        && ((item.w === slot.cols && item.h === slot.rows) || (item.h === slot.cols && item.w === slot.rows)));
      const h = Math.round(region.cell * .22);
      // 宽物品左下的 SPEC 标识会和维修套件耐久一起被 OCR 读出，只取右对齐数字栏。
      const w = Math.min(slot.w - inset * 2, Math.round(region.cell * 1.5));
      const crop = { x: slot.x + slot.w - inset - w, y: slot.y + slot.h - h - inset, w, h };
      let stackCount, packageSize, counter;
      const readCounter = () => counter ??= ocrBox(crop, true);
      const readStack = async () => {
        if (explicitCount) return count;
        if (stackCount !== undefined) return stackCount;
        const result = await readCounter();
        const text = Array.isArray(result) ? result.filter(line => line.confidence >= .86).map(line => line.text).join(' ')
          : String(result || '').trim();
        stackCount = /^[1-9]\d{0,8}$/.test(text) ? Number(text) : null;
        const capacity = Array.isArray(result) && text.match(/^([1-9]\d{0,3})\s*\/\s*([1-9]\d{0,3})$/);
        if (capacity && +capacity[1] <= +capacity[2]) packageSize = +capacity[2];
        return stackCount;
      };
      let item = await resolveSlotItem(image, slot, region.cell, fits, loadItemIcon, readStack);
      // M856A1 等散弹与多种弹药包同名同尺寸，100/100 只用于区分包装，仍按一包计。
      if (!item && fits.length > 1 && fits.some(i => i.types?.includes('ammoBox'))) {
        await readStack();
        const packs = fits.filter(i => i.types?.includes('ammoBox') &&
          Number(i.name?.match(/[（(](\d+)发装[)）]/)?.[1]) === packageSize);
        if (packs.length === 1) item = packs[0];
      }
      if (!item || count < 1) {
        const atBottom = region.kind === 'stash' && region.viewBottom - slot.y - slot.h < region.cell - 2;
        const partialIds = !fits.length ? candidates.filter(i => isRelevant(i, taskItems) && (atBottom
          ? (i.w === slot.cols && i.h > slot.rows) || (i.h === slot.cols && i.w > slot.rows)
          : i.w >= slot.cols && i.h >= slot.rows && (i.w > slot.cols || i.h > slot.rows))).map(i => i.id) : [];
        if (atBottom && partialIds.length) {
          notes(text, '底部截断，请滚动补拍完整物品', slot, { clippedBottom: true, partialIds: [...new Set(partialIds)] });
          continue;
        }
        notes(text, !fits.length ? '占格不符' : '重名或数量无效', slot, partialIds.length ? { partialIds: [...new Set(partialIds)] } : {});
        continue;
      }
      if (!dogtag && !isRelevant(item, taskItems)) continue;
      const stack = needsStackQuantity(item);
      let quantityUncertain = false;
      if (stack) {
        count = await readStack();
        quantityUncertain = !count;
        if (quantityUncertain) {
          count = 1;
          notes(text, '堆叠数量未确认', slot);
        }
      } else if (Array.isArray(item.types)) {
        // 分格识别中已知不可堆叠的物品只占一个位置。弹药包的发数、型号后缀都不是件数。
        // 纯文本汇总和旧版缺类型的条目仍按明确标注的数量处理。
        count = 1;
      }
      const iconUrl = typeof item.icon === 'string' && /^[a-zA-Z0-9_-]+\.webp$/.test(item.icon)
        ? 'app://data/item-icons/' + item.icon : undefined;
      const entry = matched.get(item.id) || { itemId: item.id, name: item.name || item.id, count: 0, foundInRaidCount: 0, labels: [], iconUrl, ...(stack ? { stackCount: count, quantityUncertain } : {}) };
      const foundInRaid = !slot.needsContainerTag && detectFoundInRaid(image, slot, region.cell, isDogtag(item));
      const condition = count === 1 && !tagged && !isDogtag(item) && hasConditionCounter(image, crop, item)
        ? readCondition(await readCounter()) : undefined;
      if (quantityUncertain) entry.quantityUncertain = true;
      entry.count += count;
      if (stack) entry.stackCount = entry.count;
      if (foundInRaid) entry.foundInRaidCount += count;
      entry.labels.push(text);
      matched.set(item.id, entry);
      occurrences.push({ itemId: item.id, name: entry.name, count, foundInRaid, labels: [text], iconUrl, ...(stack ? { stackCount: count, quantityUncertain } : {}),
        ...(tagged ? { tag: tagged.tag } : {}), ...(condition ? { condition } : {}), box: { ...slot } });
    }
  }
  // The one-character medication label can be lost by PaddleOCR. A tile
  // with no known label can match an independently OCR-confirmed medication
  // in this frame, but only with an exceptionally close item-art signature.
  const med = itemsFor('药').find(item => item.nameEn === 'Pile of meds' && isRelevant(item, taskItems));
  const confirmed = med && occurrences.filter(row => row.itemId === med.id);
  if (confirmed?.length) {
    const references = confirmed.map(row => medicationSignature(image, row.box)).filter(ref => Math.max(...ref) - Math.min(...ref) > 70);
    const entry = matched.get(med.id);
    for (const slot of unidentified) {
      const signature = medicationSignature(image, slot);
      if (!references.some(ref => medicationDistance(ref, signature) <= 13)) continue;
      const foundInRaid = detectFoundInRaid(image, slot, slot.cell);
      entry.count++;
      if (foundInRaid) entry.foundInRaidCount++;
      entry.labels.push('药');
      occurrences.push({ itemId: med.id, name: entry.name, count: 1, foundInRaid, labels: ['药'], iconUrl: entry.iconUrl, box: { ...slot } });
    }
  }
  return { matched: [...matched.values()], unresolved, regions, occurrences, scroll: regions.length === 1 ? stashScrollEvidence(image, regions[0]) : null };
}
module.exports.recognizeStashImage = recognizeStashImage;

module.exports.mergeStashResults = mergeStashResults;
