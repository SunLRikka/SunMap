'use strict';

// 底部导航在其他页面也会出现“跳蚤市场”。至少再认出一个专有报价控件。
function isFleaPage(text) {
  const s = String(text || '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
  const tabs = [/我的报价|myoffers/, /新报价单|新增报价|添加报价|addoffer/, /全部报价|alloffers/];
  const matches = tabs.filter(re => re.test(s)).length;
  return matches > 1 || matches === 1 && /跳蚤市场|fleamarket/.test(s);
}

function numberFromHeader(text) {
  const s = String(text || '').normalize('NFKC').replace(/[−–]/g, '-').trim();
  // 货币和数字偶尔会与声誉合成一个 OCR 框。绝不从缺小数点的整数反推声誉。
  const match = s.match(/^(?:声誉|声望|rating|reputation)?\s*[:：↑↓▲▼]?\s*([+-]?\s*\d{1,4}[.,]\d{2})(?=$|[\s₽€$↑↓▲▼])/i);
  return match ? Number(match[1].replace(/\s+/g, '').replace(',', '.')) : null;
}

function fleaHeaderStanding({width, height, lines}) {
  if (!(width > 0 && height > 0) || !Array.isArray(lines)) return null;
  const header = [];
  for (const line of lines) {
    if (!Array.isArray(line?.box) || line.box.length !== 4 || line.confidence < .7) continue;
    const x = line.box.reduce((n,p) => n + Number(p?.[0]), 0) / 4 / width;
    const y = line.box.reduce((n,p) => n + Number(p?.[1]), 0) / 4 / height;
    if (x >= .35 && x <= 1 && y >= 0 && y <= .15) header.push({x, y, text:line.text || ''});
  }
  const matches = new Set();
  const money = /[₽€$]|\b(?:RUB|USD|EUR)\b|\d{1,3}(?:[\s.,]\d{3})+|\d{4,}/i;
  for (const p of header) {
    const value = numberFromHeader(p.text);
    if (value == null) continue;
    // 报价列表同样有卖家声誉，必须与余额相邻并位于余额之前。
    const balances = header.filter(q => q.x > p.x && Math.abs(q.y - p.y) < .016 && money.test(q.text));
    if (/[₽€$]/.test(p.text) || balances.some(q => q.x - p.x < .23)) matches.add(value);
  }
  return matches.size === 1 ? [...matches][0] : null;
}

module.exports = { isFleaPage, fleaHeaderStanding };
