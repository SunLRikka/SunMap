'use strict';

// 识别结果、滚动合并后的格位与估价共用。没有可靠的分数时保留未知状态。
function validCondition(c) {
  return Number.isSafeInteger(c?.current) && Number.isSafeInteger(c.max) &&
    c.current >= 0 && c.max > 0 && c.current <= c.max && c.max <= 99999;
}

function readCondition(lines) {
  if (!Array.isArray(lines) || lines.length !== 1 || !(lines[0]?.confidence >= .90)) return;
  const match = String(lines[0].text).trim().match(/^(0|[1-9]\d{0,4})\s*[/／⁄]\s*([1-9]\d{0,4})$/u);
  if (!match) return;
  const value = { current: Number(match[1]), max: Number(match[2]) };
  if (validCondition(value)) return value;
}

// 药品和钥匙是红字，护甲和维修套件是白字。白色拾取勾占用的像素少于整行数字。
// 弹匣和弹药包的「当前/上限」是装弹量，不能拿来估算物品损耗。
function hasConditionCounter({ width, pixels }, box, item) {
  if (item.propsType === 'ItemPropertiesMagazine' || item.types?.some(t => t === 'ammo' || t === 'ammoBox')) return false;
  const right = box.x + box.w, left = Math.max(box.x, right - box.h * 2);
  let red = 0, white = 0;
  for (let y = box.y; y < box.y + box.h; y++) for (let x = left; x < right; x++) {
    const i = (y * width + x) * 4, r = pixels[i + 2], g = pixels[i + 1], b = pixels[i];
    if (r > 140 && g < r * .48 && b < r * .35 && ++red >= box.h * box.h * .05) return true;
    if (Math.min(r, g, b) > 155 && Math.max(r, g, b) - Math.min(r, g, b) < 25 && ++white >= box.h * box.h * .15) return true;
  }
  return false;
}

// 同一格的空读数允许补齐，冲突则整批作废。null 仅在合并过程中标记冲突。
function mergeCondition(a, b) {
  if (a === null || b === null || (a && b && (a.current !== b.current || a.max !== b.max))) return null;
  return a || b;
}

module.exports = { validCondition, readCondition, hasConditionCounter, mergeCondition };
