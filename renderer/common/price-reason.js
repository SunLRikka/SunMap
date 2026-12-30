// 资料库详情与跳蚤账本共用。没有可信的卢布区间时仍可显示用途，避免给欧元市场套用卢布估值。
export function priceReasonHtml(result, escapeHtml) {
  if (!result?.summary?.trim()) return '';
  const { summary, details, low, mid, high, currency, date, basis } = result;
  const range = currency === 'RUB' && [low, mid, high].every(Number.isFinite) && 0 < low && low <= mid && mid <= high;
  const rub = value => Math.round(value).toLocaleString('zh-CN') + ' ₽';
  const points = Array.isArray(details) ? details.filter(Boolean) : [];
  let body = range ? '<div class="price-reason-range">需求基线 <strong>' + rub(mid) + '</strong> · 参考区间 ' +
    rub(low) + ' – ' + rub(high) + '</div>' : '';
  if (range && result.caution) body = '<div class="price-reason-caution">' + escapeHtml(result.caution) + '</div>' + body;
  if (points.length) body += '<ul>' + points.map(point => '<li>' + escapeHtml(point) + '</li>').join('') + '</ul>';
  const source = [basis, date].filter(Boolean).map(escapeHtml).join(' · ');
  if (source) body += '<div class="price-reason-source">' + source + '</div>';
  if (!body) return '<div class="price-reason">' + escapeHtml(summary) + '</div>';
  return '<details class="price-reason"><summary>' + escapeHtml(summary) + '</summary>' + body + '</details>';
}
