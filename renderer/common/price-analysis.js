import * as flea from './flea-market.js';
const { hasFleaQuote, priorScans, chartScans } = flea.default || globalThis.AquaFleaMarket;
const HOUR = 3600000;
const valid = n => Number.isSafeInteger(n) && n > 0;

// Wiki 的省略年份和时区的标签按北京时间处理。无法判定时间的点不能按数组下标伪造日期。
function quoteTime(label, anchor) {
  if (typeof label !== 'string') return NaN;
  const s = label.trim();
  if (/^\d{10}(?:\d{3})?$/.test(s)) return Number(s) * (s.length === 10 ? 1000 : 1);
  if (/^\d{4}-\d\d-\d\dT.+(?:Z|[-+]\d\d:\d\d)$/i.test(s)) return Date.parse(s);
  const local = new Date(anchor + 8*HOUR);
  const time = /^(\d{1,2}):(\d{2})$/.exec(s);
  const date = /^(?:(\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})日?(?:[ T](\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(s);
  if (!date && !time) return NaN;
  const [, year, month, day, hour = 0, minute = 0] = date ||
    [null, null, local.getUTCMonth()+1, local.getUTCDate(), time[1], time[2]];
  if (+month < 1 || +month > 12 || +day < 1 || +day > 31 || +hour >= 24 || +minute >= 60) return NaN;
  let y = Number(year || local.getUTCFullYear());
  const stamp = () => Date.UTC(y,+month-1,+day,+hour-8,+minute);
  if (!year && !time && stamp() > anchor) y--;
  if (new Date(stamp()+8*HOUR).getUTCDate() !== +day) return NaN;
  return time && stamp() > anchor ? stamp()-24*HOUR : stamp();
}

export function comparisonRows(q, fee) {
  const rows = (q.sell || []).filter(row => valid(row?.p) && row.t)
    .map(row => ({trader:row.t, value:row.p}));
  if (valid(q.last) && Number.isSafeInteger(fee) && fee >= 0 && q.offers !== 0) {
    rows.push({flea:true, value:q.last-fee});
  }
  rows.sort((a,b) => b.value-a.value);
  const max = Math.max(0, rows[0]?.value || 0);
  return rows.map(row => ({...row, best:row.value === max && max > 0,
    percent:max ? Math.max(0,100*row.value/max) : 0}));
}

export function priceAnalysis(q, hours, context) {
  const wiki = q.wikiFlea;
  const rubles = !q.currency || q.currency === 'RUB';
  const scan = Date.parse(q.scan);
  // 旧快照的 samples 可按资料更新时间过滤，不得用它补造真实的扫描时间。
  const scans = context?.economy ? chartScans(context.item, context.mode, context.economy, context.baseline) : null;
  const last = scans && q.scan ? (scans.at(-1)?.[0] === scan ? scans.at(-1)[1] : null) : q.last;
  const now = valid(last) && hasFleaQuote(q) ? last : null;
  const anchor = scan || Math.max(Date.parse(q.updated) || 0, Number(wiki?.at) || 0);
  const history = new Map();
  const add = (at,low,high) => {
    if (!valid(at) || !valid(low) || !valid(high) || high < low) return;
    if (anchor && (at < anchor-hours*HOUR || at > anchor)) return;
    history.set(at, {at,low,high});
  };
  if (rubles) for (const [at,price] of scans || priorScans(q.scanHistory, q.base, scan)) {
    if (at < scan) add(at,price,price);
  }
  const fromScans = history.size > 0;
  if (rubles && !fromScans && Array.isArray(q.samples)) for (const row of q.samples) {
    if (Array.isArray(row) && (!anchor || row[0] < anchor)) add(row[0], row[1], row[1]);
  }
  const fromWiki = rubles && !history.size && Array.isArray(wiki?.history);
  if (fromWiki) for (const row of wiki.history) {
    if (Array.isArray(row)) add(quoteTime(row[0], wiki.at || anchor),row[1],row[2]);
  }
  const end = anchor || Math.max(0,...history.keys());
  const points = [...history.values()].filter(p => p.at >= end-hours*HOUR).sort((a,b)=>a.at-b.at);
  const aggregate = hours === 24 && valid(q.low24) && valid(q.high24) && q.low24 <= q.high24;
  const useAggregate = rubles && (!fromWiki || !points.length) && aggregate;
  const low = useAggregate ? q.low24 : points.length ? Math.min(...points.map(p=>p.low)) : null;
  const high = useAggregate ? q.high24 : points.length ? Math.max(...points.map(p=>p.high)) : null;
  const position = now && low && high > low ? (now-low)/(high-low) : null;
  const vendor = Math.max(0,...(q.sell || []).map(row=>valid(row?.p)?row.p:0));
  let label = '';
  if (now && vendor && Math.abs(now-vendor) <= vendor*.08) label = '接近商人回收价';
  else if (position != null) label = position < .25 ? '当前偏低 · 适合买入'
    : position > .8 ? '接近高位 · 慎买' : '处于区间中段';
  else if (now && low && low === high && points.length > 1) label = '历史价格持平';
  return { hours, end, points, low, high, now, position, label, fromWiki:fromWiki && !!points.length, fromScans, useAggregate };
}

// 相邻点的时间中点划分命中区，整段曲线都能读数，不要求光标正好压中两像素的小圆。
export function chartHoverBands(points, width, height) {
  const groups = [];
  for (const [x,label] of points) {
    const last = groups.at(-1);
    if (last?.x === +x) last.labels.push(label);
    else groups.push({x:+x,labels:[label]});
  }
  return groups.map(({x,labels},i)=>{
    const left = i ? (groups[i-1].x+x)/2 : 0;
    const right = i+1 < groups.length ? (x+groups[i+1].x)/2 : width;
    const text = labels.join(' / ').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
    return '<rect class="price-hover" x="'+left+'" y="0" width="'+(right-left)+'" height="'+height+
      '" fill="transparent" data-sun-tip="'+text+'"/>';
  }).join('');
}

export function chartHtml(data, rub, estimate) {
  const mid = valid(estimate) ? estimate : null;
  const { hours, end, points, low, high, now, position, label, fromWiki, useAggregate } = data;
  let html = '<div class="plot-source">' + (data.fromScans ? '本地扫描 · 最低挂价' : fromWiki ? '中文 Wiki · 最低价与高低区间'
    : points.length ? '本地快照 · 最低价' : '跳蚤市场') + '</div>';
  if (points.length >= 2 || (points.length && now && points[0].at < end)) {
    const prices = now ? [...points,{at:end,low:now,high:now}] : points;
    const floor = Math.min(...prices.map(p=>p.low)), ceiling = Math.max(...prices.map(p=>p.high));
    const min = Math.min(floor,mid ?? Infinity), max = Math.max(ceiling,mid ?? 0);
    const x = at => (8 + 354*(1-(end-at)/(hours*HOUR))).toFixed(2);
    const y = value => max === min ? 54 : (96-84*(value-min)/(max-min)).toFixed(2);
    const line = (data.fromScans ? prices : points).map(p=>x(p.at)+','+y(p.low));
    const band = line.concat(points.slice().reverse().map(p=>x(p.at)+','+y(p.high)));
    if (mid) html += '<div class="price-guide">稳定估值　'+rub(mid)+'</div>';
    html += '<svg class="price-plot" viewBox="0 0 370 108" role="img" aria-label="最低价趋势，区间 ' +
      rub(floor) + ' 至 ' + rub(ceiling) + (mid ? '，稳定估值 '+rub(mid) : '') + '">' +
      '<path d="M8 12H362 M8 54H362 M8 96H362" stroke="currentColor" opacity=".15" stroke-dasharray="4 4"/>' +
      (fromWiki ? '<polygon points="'+band.join(' ')+'" fill="currentColor" opacity=".16"/>' : '') +
      (mid ? '<path class="price-guide" d="M8 '+y(mid)+'H362" stroke="currentColor" stroke-dasharray="5 3"><title>稳定估值 '+rub(mid)+'</title></path>' : '') +
      '<polyline points="'+line.join(' ')+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
      points.map(p=>'<circle cx="'+x(p.at)+'" cy="'+y(p.low)+'" r="2.5" fill="currentColor"><title>' +
        new Date(p.at).toLocaleString('zh-CN') + ' · ' + rub(p.low) + (fromWiki ? ' – '+rub(p.high) : '') +
        '</title></circle>').join('') +
      (now && !data.fromScans ? '<path stroke="currentColor" stroke-dasharray="3 3" d="M'+line.at(-1)+' L362 '+y(now)+'"/>' : '') +
      (now ? '<circle class="price-current" cx="362" cy="'+y(now)+'" r="5"><title>' +
        (data.fromScans ? new Date(end).toLocaleString('zh-CN')+' · ' : '')+'当前 '+rub(now)+'</title></circle>' : '') +
      chartHoverBands(prices.map(p=>[x(p.at),new Date(p.at).toLocaleString('zh-CN')+' · '+rub(p.low)+
        (p.high > p.low ? ' – '+rub(p.high) : '')]),370,108)+
      '</svg><div class="plot-axis"><span>'+ (hours === 24 ? '24 小时前' : '7 天前') +
      '</span><span>最新报价</span></div>';
  } else html += '<div class="detail-note">时序样本不足，暂无走势。</div>';
  if (low && high && (useAggregate || points.length >= 2)) {
    html += '<div class="range-caption"><span>' + (useAggregate ? '24h 行情区间' : '历史区间') +
      '</span><b>' + label + '</b></div><div class="range-track">' +
      (position == null ? '' : '<i style="left:'+Math.max(0,Math.min(100,position*100))+'%" title="当前 '+rub(now)+'"></i>') +
      '</div><div class="plot-axis"><span>'+rub(low)+'</span><span>'+rub(high)+'</span></div>';
  }
  return html;
}
