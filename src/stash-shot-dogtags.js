'use strict';
const { matchStashItemIcon } = require('./stash-shot-icons');

const DOGTAG = '6aa0113024680d57d406b661';
const isDogtag = item => item.cat === DOGTAG;
// SPT 的普通狗牌包与 Twitch 稀有狗牌包分别为 10×10、5×5，不能仅凭格数猜箱种。
const cases = new Map([[10, '5c093e3486f77430cb02e593'], [5, '6937ecc3dbdccab44605fcf0']]);

async function dogtagCase(region, itemsFor, ocrBox) {
  const caseId = cases.get(region.cols);
  if (!caseId || region.kind !== 'container' || region.cols !== region.rows) return;
  if (region.containerIds?.length) {
    if (!region.containerIds.includes(caseId)) return;
  } else {
    // 没有自定义标签也可以确认箱种。仅读标题左端，排除右侧玩家自定义的箱名。
    const px = size => Math.round(size * region.cell / 84);
    const y = region.y - px(33);
    if (y < 0) return;
    const title = await ocrBox({ x: region.x + px(31), y, w: px(135), h: px(31) }, true);
    const text = Array.isArray(title) ? title.length === 1 && title[0].confidence >= .90 && title[0].text : title;
    if (!text || !itemsFor(text).some(item => item.id === caseId)) return;
  }
  const pmc = [...itemsFor('BEAR'), ...itemsFor('USEC')].filter(isDogtag);
  const division = itemsFor('黑色军团').filter(isDogtag);
  const generic = itemsFor('狗牌').find(item => isDogtag(item) && item.types?.includes('preset'));
  return { pmc, division, generic };
}

// 普通狗牌上沿是角色名，左下是等级。任何一个都不能当作物品名或件数。
// 黑色军团牌与玩家带标记的狗牌图案相近，用固定抬头区分，不留存角色名。
async function matchDogtag(image, slot, label, candidates, loadItemIcon) {
  if (slot.cols !== 1 || slot.rows !== 1) return null;
  const { pmc, division, generic } = candidates;
  if (label === '黑色军团') return matchStashItemIcon(image, slot, division, loadItemIcon, .60, .08);
  // 相同皮肤的阵营标记可能根本不可见。图案确定但无法分辨阵营时只记通用狗牌。
  return matchStashItemIcon(image, slot, pmc, loadItemIcon, .72, .04, true, generic);
}

module.exports = { isDogtag, dogtagCase, matchDogtag };
