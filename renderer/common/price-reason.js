import * as flea from './flea-market.js';
const { recipeValue } = flea.default || globalThis.AquaFleaMarket;
const rub = value => Math.round(value).toLocaleString('zh-CN') + ' ₽';
const priceInput = n => Number.isSafeInteger(n) && n > 0 ? String(n) : '';

function recipeTrialHtml(routes, escapeHtml) {
  const options = routes.map(({title, output}, index) =>
    '<option value="' + index + '">' + escapeHtml(title || output) + '</option>').join('');
  const input = ' type="number" min="1" step="1" inputmode="numeric" placeholder="输入单价"';
  return '<section class="price-recipe"><label>用途试算<select data-recipe-route>' + options + '</select></label>' +
    '<div data-recipe-desc></div><div class="recipe-prices">' +
    '<label>本品单价（₽）<input data-recipe-price' + input + '></label>' +
    '<label>产物跳蚤单价（₽）<input data-recipe-market' + input + '></label></div>' +
    '<div data-recipe-result aria-live="polite"></div><small>上限仅适用于此用途，试算价格不保存。</small></section>';
}

function recipeResult(route, price, market, escapeHtml) {
  const value = recipeValue(route, price, market);
  if (!value) return '缺少材料数量或报价，无法试算。';
  const cost = value.materialCost == null ? '输入本品单价可对比整批成本' : '本批成本 ' + rub(value.materialCost);
  if (!value.options.length) return cost + ' · 输入产物跳蚤单价可对比';
  const lines = value.options.map(option => {
    const locked = route.locked || option.locked;
    const diff = option.saving == null ? '—' : option.saving === 0 ? '持平' :
      (option.saving > 0 ? '省 ' : '多花 ') + rub(Math.abs(option.saving));
    return '<div class="recipe-row' + (locked ? ' locked' : '') + '"><span>' + escapeHtml(option.source) + ' ' +
      rub(option.total) + (locked ? '（仅供条件参照）' : '') + '</span><span>' + rub(option.ceiling) +
      '</span><span>' + diff + '</span></div>';
  });
  return cost + '<div class="recipe-row"><span>同批产物对照</span><span>本品单价上限</span><span>整批差额</span></div>' + lines.join('');
}

export function bindRecipeTrial(host, routes, escapeHtml) {
  const box = host.querySelector('.price-recipe');
  if (!box) return;
  const field = name => box.querySelector('[data-recipe-' + name + ']');
  const choice = field('route'), price = field('price'), market = field('market'), result = field('result');
  let route;
  function calculate() {
    const invalid = input => input.validity.badInput || (input.value && !priceInput(input.valueAsNumber));
    if (invalid(price) || invalid(market)) {
      result.textContent = '请输入正整数卢布单价。';
      return;
    }
    result.innerHTML = recipeResult(route, price.valueAsNumber, market.valueAsNumber, escapeHtml);
  }
  function choose() {
    route = routes[choice.selectedIndex];
    // 切用途时本品还是同一件，产物和兑换批次可能已经换了。
    market.value = priceInput(route.marketPrice);
    const batch = route.input + ' ×' + route.count + (route.rest ? ' + 其他材料 ' + rub(route.rest) : '') +
      ' → ' + route.output + ' ×' + route.units;
    field('desc').textContent = [batch, route.condition, route.locked && '未解锁', route.note].filter(Boolean).join(' · ');
    calculate();
  }
  price.value = priceInput(routes[0].price);
  choice.addEventListener('change', choose);
  price.addEventListener('input', calculate);
  market.addEventListener('input', calculate);
  choose();
}

// 资料库详情与跳蚤账本共用。没有可信的卢布区间时仍可显示用途，避免给欧元市场套用卢布估值。
export function priceReasonHtml(result, escapeHtml, trial = false) {
  if (!result?.summary?.trim()) return '';
  const { summary, details, low, mid, high, currency, date, basis } = result;
  const range = currency === 'RUB' && [low, mid, high].every(Number.isFinite) && 0 < low && low <= mid && mid <= high;
  const report = result.report;
  if (report?.headline) {
    const section = (title,text) => text ? '<p><b>' + title + '</b>　' + escapeHtml(text) + '</p>' : '';
    const note = [result.caution, date].filter(Boolean).join(' · ');
    const rangeNote = range ? '同类参考 ' + rub(low) + ' – ' + rub(high) + '。' + basis : '';
    const audit = (details || []).filter(Boolean).map(s => '<li>' + escapeHtml(s) + '</li>').join('');
    return '<details class="price-reason" open><summary>' + escapeHtml(report.headline) + '</summary>' +
      section('定价',report.budget) +
      (report.rangeNote ? '<div class="price-reason-source">' + escapeHtml(report.rangeNote) + '</div>' : '') +
      section('需求',report.demand) + section('卖出',report.sale) +
      (trial && report.routes?.length ? recipeTrialHtml(report.routes, escapeHtml) : '') +
      '<div class="price-reason-source">' + escapeHtml(note) + '</div>' +
      '<details><summary>查看计算依据</summary>' + escapeHtml(rangeNote) + '<ul>' + audit + '</ul></details></details>';
  }
  const points = Array.isArray(details) ? details.filter(Boolean) : [];
  let body = range ? '<div class="price-reason-range">需求基线 <strong>' + rub(mid) + '</strong> · 参考区间 ' +
    rub(low) + ' – ' + rub(high) + '</div>' : '';
  if (range && result.caution) body = '<div class="price-reason-caution">' + escapeHtml(result.caution) + '</div>' + body;
  const v = result.vendor;
  if (v && [v.sell, v.parity].every(n => Number.isSafeInteger(n) && n > 0) && Number.isSafeInteger(v.difference)) {
    const choice = v.difference === 0 ? '两者到手相同' :
      (v.difference > 0 ? '跳蚤多得 ' : '商人多得 ') + rub(Math.abs(v.difference));
    body = '<div class="price-reason-vendor"><strong>' + choice + '</strong>（按最低挂价成交）' +
      '<br>商人回收 ' + rub(v.sell) + ' · 挂到 ' + rub(v.parity) + ' 首次追平</div>' + body;
  }
  if (points.length) body += '<ul>' + points.map(point => '<li>' + escapeHtml(point) + '</li>').join('') + '</ul>';
  const source = [basis, date].filter(Boolean).map(escapeHtml).join(' · ');
  if (source) body += '<div class="price-reason-source">' + source + '</div>';
  if (!body) return '<div class="price-reason">' + escapeHtml(summary) + '</div>';
  return '<details class="price-reason"><summary>' + escapeHtml(summary) + '</summary>' + body + '</details>';
}
