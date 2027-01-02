import * as flea from './flea-market.js';
import { roomLootLines } from './key-room-loot.js';
import { chartHoverBands } from './price-analysis.js';
const { recipeValue } = flea.default || globalThis.AquaFleaMarket;
const rub = value => Math.round(value).toLocaleString('zh-CN') + ' ₽';
const priceInput = n => Number.isSafeInteger(n) && n > 0 ? String(n) : '';

function recipeTrialHtml(routes, escapeHtml, names) {
  const options = routes.map(({title, output}, index) =>
    '<option value="' + index + '">' + escapeHtml(title || output) + '</option>').join('');
  const cards = routes.map((route, index) => !route.materials?.length ? '' :
    '<div data-trial-card="' + index + '"' + (index ? ' hidden' : '') + '>' + recipeCard({
      ...route, itemId:route.outputId, title:route.label || route.title, vendor:route.vendorId, status:route.condition,
    }, escapeHtml, names) + '</div>').join('');
  const input = ' type="number" min="1" step="1" inputmode="numeric" placeholder="输入单价"';
  return '<section class="price-recipe"><label>选择配方<select data-recipe-route>' + options + '</select></label>' +
    cards + '<div data-recipe-desc></div><div class="recipe-prices">' +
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
    const gate = option.locked ? '（本人未解锁）' : option.unknown ? '（解锁待核对）' : '';
    const diff = option.saving == null ? '—' : option.saving === 0 ? '持平' :
      (option.saving > 0 ? '省 ' : '多花 ') + rub(Math.abs(option.saving));
    return '<div class="recipe-row' + (option.locked ? ' locked' : '') + '"><span>' + escapeHtml(option.source) + ' ' +
      rub(option.total) + gate + '</span><span>' + rub(option.ceiling) +
      '</span><span>' + diff + '</span></div>';
  });
  return cost + ' · 全服理论上限 <strong data-theoretical-ceiling>' + rub(value.theoreticalBest.ceiling) +
    '/件</strong><div class="recipe-row"><span>同批产物对照</span><span>本品单价上限</span><span>整批差额</span></div>' + lines.join('');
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
    for (const card of box.querySelectorAll?.('[data-trial-card]') || []) {
      card.hidden = Number(card.dataset.trialCard) !== choice.selectedIndex;
    }
    // 切用途时本品还是同一件，产物和兑换批次可能已经换了。
    market.value = priceInput(route.marketPrice);
    const batch = route.input + ' ×' + route.count + (route.rest ? ' + 其他材料 ' + rub(route.rest) : '') +
      ' → ' + route.output + ' ×' + route.units;
    field('desc').textContent = [!route.materials && batch, !route.materials && route.condition, route.locked && '本人未解锁此用途，仅供条件参照', route.note].filter(Boolean).join(' · ');
    calculate();
  }
  price.value = priceInput(routes[0].price);
  choice.addEventListener('change', choose);
  price.addEventListener('input', calculate);
  market.addEventListener('input', calculate);
  choose();
}

const safeId = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
function picture(url,esc) {
  return /^app:\/\/data\/(?:item-icons|trader-portraits|hideout-icons)\/[\w.-]+$/.test(url || '')
    ? '<img alt="" loading="lazy" src="'+esc(url)+'">' : '';
}
function itemCell(id,label,esc,names,tool = false) {
  const icon = picture(names?.image?.(id),esc);
  const body = (tool && icon ? '<span class="recipe-tool" title="工具可重复使用，不计入材料成本">'+icon+'</span>' : icon) +
    '<span data-item-copy="'+esc(names?.item?.(id) || label)+'">'+esc(label)+'</span>';
  return safeId(id) ? '<button class="price-item" type="button" data-act="item-detail" data-id="'+id+'">'+body+'</button>' : body;
}
function medicineHtml(rows,esc,names,ask) {
  if (!rows?.length) return '';
  const own = rows[0], total = own.uses*own.seconds;
  const data = rows.map(r=>'<div class="medicine-row'+(r.own ? ' own' : '')+'">'+
    itemCell(r.id,r.name,esc,names)+'<span title="'+esc('使用 '+r.delay+' 秒，能量 '+r.energy+'，水分 '+r.water)+'">'+esc(r.uses)+' × '+esc(r.seconds)+' 秒</span>'+
    '<span>'+((r.own ? ask : r.price) ? rub((r.own ? ask : r.price)/r.uses) : '—')+'</span><span>'+(r.equivalent ? rub(r.equivalent) : '—')+'</span></div>').join('');
  return '<section class="price-box"><b>止痛对比</b>　满装共 '+esc(total)+' 秒'+
    '<div class="medicine-row"><span>物品</span><span>次数 × 时长</span><span>每次</span><span>等时长折价</span></div>'+
    data+'<small>首行按当前挂价对照，等时长折价只参考其他多次装的固定采购成本。悬停查看使用消耗。</small></section>';
}

export function marketRecipeCard(r,esc,names,id) {
  const product = r.reward?.find(p=>p.item===id) || r.reward?.[0];
  if (!product) return '';
  return recipeCard({
    recipeId:r.id, kind:r.stationId ? 'craft' : 'trade', vendor:r.stationId || r.traderId,
    units:product.count, itemId:product.item, materials:(r.require || []).map(n=>[n.item,n.count,n.tool]),
  },esc,names);
}
export function recipeCard(entry,esc,names) {
  const recipe = !entry.historical && names?.recipe?.(entry);
  const mats = recipe?.mats || (entry.materials || []).map(([id,count,tool])=>({id,count,tool}));
  const header = picture(names?.portrait?.(entry.vendor,entry.kind),esc) +
    '<b>'+esc(entry.title || recipe?.label || (entry.kind === 'craft' ? '制作' : '兑换'))+'</b>' +
    (!entry.historical && entry.recipeId ? '<button type="button" data-act="recipe-detail" data-kind="'+(entry.kind==='craft'?'craft':'barter')+
      '" data-id="'+esc(entry.recipeId)+'">查看配方 ↗</button>' : '');
  const status = recipe?.hint || entry.status || '';
  const unlock = (recipe?.taskIds || []).filter(safeId).map(id=>
    '<button type="button" class="requirement-link" data-act="map-detail" data-kind="task" data-id="'+id+'">'+
      esc(names?.task?.(id) || '查看解锁任务')+' ↗</button>').join(' ');
  const product = itemCell(entry.itemId,names?.item?.(entry.itemId) || entry.product || '产物',esc,names);
  const lines = mats.map(m=>'<div class="price-material">'+
    itemCell(m.id,m.name || names?.item?.(m.id) || entry.names?.[m.id] || '材料',esc,names,m.tool)+
    '<span>×'+esc(m.count)+'</span><span>'+(m.tool ? '工具 · 不计成本' : m.unit ? rub(m.unit*m.count) : '—')+'</span></div>').join('');
  const profit = recipe?.complete ? '<div class="price-batch"><span>成本 '+rub(recipe.cost)+'</span>'+
    '<strong class="'+(recipe.profit<0?'loss':'')+'">毛利 '+(recipe.profit>0?'+':'')+rub(recipe.profit)+'</strong></div>' : '';
  const condition = status || unlock ? '<small class="price-evidence-status">'+esc(status)+
    (unlock ? (status ? ' · ' : '解锁任务 ') + unlock : '')+'</small>' : '';
  const materials = lines ? '<details class="recipe-materials"'+(mats.length<=4?' open':'')+
    '><summary>材料明细 · '+mats.length+' 项</summary><div>'+lines+'</div></details>' : '';
  return '<div class="price-recipe-card"><div class="price-channel">'+header+'</div>'+condition+
    materials+'<div class="price-material product">'+product+'<span>'+(entry.units ? '×'+esc(entry.units) : '')+'</span><span>'+
    (recipe?.complete ? rub(recipe.value) : '')+'</span></div>'+profit+'</div>';
}

function evidenceHtml(entries, escapeHtml, names, technical) {
  if (!entries?.length) return '';
  const rows = entries.map(entry => {
    const {title,detail,status,recipeId,itemId,taskIds} = entry;
    const recipe = entry.kind && entry.materials?.length;
    const ids = [], links = [];
    const idLine = (label, id) => '<div>' + label + ' <code>' + escapeHtml(id) + '</code></div>';
    if (recipeId) ids.push(idLine('配方 ID', recipeId));
    if (itemId) ids.push(idLine('物品 ID', itemId));
    if (!recipe && safeId(itemId)) links.push('<button type="button" data-act="item-detail" data-id="' + itemId + '">' +
      escapeHtml(names?.item?.(itemId) || '物品详情') + ' ↗</button>');
    const tasks = [...new Set([taskIds].flat().filter(Boolean))];
    tasks.forEach((id, i) => {
      ids.push(idLine('任务 ID', id));
      if (safeId(id)) links.push('<button type="button" data-act="map-detail" data-kind="task" data-id="' + id + '">' +
        escapeHtml(names?.task?.(id) || (tasks.length > 1 ? '任务 ' + (i + 1) : '任务详情')) + ' ↗</button>');
    });
    const body = recipe ? recipeCard(entry,escapeHtml,names) : '<div class="price-channel">'+
      picture(names?.portrait?.(entry.vendor),escapeHtml)+'<b>' + escapeHtml(title) + '</b></div>' + (detail ? '<div>' + escapeHtml(detail) + '</div>' : '') +
      (status ? '<div class="price-evidence-status">个人进度 · ' + escapeHtml(status) + '</div>' : '');
    if (ids.length) technical.push('<details class="price-evidence-ids"><summary>' + escapeHtml(title) + ' · ' +
      (recipe ? '计算与 ID' : '核对 ID') + '</summary>' +
      (recipe && detail ? '<div>'+escapeHtml(detail)+'</div>' : '') + ids.join('') + '</details>');
    return '<li>'+body+(links.length ? '<div class="price-evidence-links">' + links.join('') + '</div>' : '')+'</li>';
  });
  if (entries.some(x=>x.kind)) technical.push('<small>毛利沿用制作与交换表的快照价，未扣手续费、燃料和工时。</small>');
  return '<details class="price-sources"><summary>来源与解锁条件 · '+entries.length+'</summary>'+
    '<ol class="price-evidence">'+rows.join('')+'</ol></details>';
}

// 只画有效的小时扫描。扫描用于行情对照，稳定估值独立计算。
function scanLine(scans,stable,esc,date) {
  if (scans.length < 2) return '';
  const values = scans.map(x=>x.price);
  const mid = Number.isSafeInteger(stable?.mid) && stable.mid > 0 ? stable.mid : null;
  const lo = Math.min(...values,mid ?? Infinity), hi = Math.max(...values,mid ?? 0);
  const start = scans[0].at, end = scans.at(-1).at;
  const y = n=>lo===hi ? 22 : +(39-(n-lo)*34/(hi-lo)).toFixed(1);
  const points = scans.map(({at,price})=>[+(4+(at-start)*312/Math.max(1,end-start)).toFixed(1),y(price)]);
  const label = '最低挂价 · '+scans.length+' 次扫描，'+rub(Math.min(...values))+' 至 '+rub(Math.max(...values))+
    (mid ? '，稳定估值 '+rub(mid) : '');
  return '<svg class="brief-plot" viewBox="0 0 320 44" role="img" aria-label="'+esc(label)+'">'+
    '<path d="M4 41H316" stroke="currentColor" opacity=".25"/>'+
    (mid ? '<path class="price-guide" d="M4 '+y(mid)+'H316" stroke="currentColor" stroke-dasharray="3 4"><title>稳定估值 '+rub(mid)+'</title></path>' : '')+
    '<polyline points="'+points.join(' ')+'" fill="none" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>'+
    points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(i===points.length-1?3.4:2.3)+'" fill="var(--accent)"><title>'+
      esc(date(scans[i].at)+' · '+rub(scans[i].price))+'</title></circle>').join('')+
    chartHoverBands(scans.map((p,i)=>[points[i][0],date(p.at)+' · '+rub(p.price)]),320,44)+'</svg>'+
    '<div class="brief-caption"><span>'+esc(date(start))+'</span>'+
    (mid ? '<span class="price-guide">稳定估值 '+rub(mid)+'</span>' : '')+'<span>'+esc(date(end))+'</span></div>';
}

function taskLink(task, taskId, esc, names) {
  const ids = (taskId ? [taskId] : names?.taskIds?.(task) || []).filter(safeId);
  if (!ids.length) return esc(task);
  return ids.map((id,i) =>
    '<button type="button" class="requirement-link" data-act="map-detail" data-kind="task" data-id="' +
    id + '">' + esc(task) + (ids.length > 1 ? '（分支 ' + (i+1) + '）' : '') + ' ↗</button>').join(' ');
}

function priceBriefHtml(report,esc,names,technical) {
  const b=report.brief;
  if (!b) return '';
  const date = time=>{
    const d=new Date(time);
    if (!Number.isFinite(d.getTime())) return '时间未收录';
    const pad = n=>String(n).padStart(2,'0');
    return pad(d.getMonth()+1)+'/'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes());
  };
  const note = text=>text ? '<small>'+esc(text)+'</small>' : '';
  const row = (label,body,cls='')=>body ? '<div class="brief-row '+cls+'"><span>'+esc(label)+'</span><div>'+body+'</div></div>' : '';
  const scans = b.scans, last=scans.at(-1), stable=report.stable;
  const diff = b.active && stable && Math.round(100*(last.price/stable.mid-1));
  const delta = b.active && stable ? (diff>0?'高于估值 '+diff+'%':diff<0?'低于估值 '+(-diff)+'%':'接近估值') : '';
  const stamp = b.active ? '<div class="brief-quote"><span>最低挂价 <b>'+rub(last.price)+'</b></span>'+
    '<span>'+esc([b.offers+' 单',delta].filter(Boolean).join(' · '))+'</span></div>' : note('暂无有效挂单');
  const prediction = b.active && b.forecast ? row('短期预测', '<b>'+rub(b.forecast.mid)+'</b>'+
    note('截至 '+date(last.at)+'，预计后续 3 个有效采样小时的最低挂价中位数。'+
      (b.forecast.clipped ? '已限制异常报价的影响，波动较大。' : b.forecast.volatile ? '近期波动较大。' : ''))) : '';
  const f=b.facilities, p=b.place, r=b.budget, s=b.spawn, c=b.dispute;
  const headline=[];
  const purpose = (title,body)=>headline.push('<div class="brief-purpose"><span>'+title+'</span><div>'+body+'</div></div>');
  if (f.length) purpose('设施',f.map(u=>{
    const label = esc(u.name+' '+u.level+' 级 ×'+u.count);
    return u.module ? '<button type="button" class="requirement-link" data-act="open-unlock" data-kind="station" data-module="'+esc(u.module)+'">'+label+' ↗</button>' : label;
  }).join(''));
  if (b.direct.length) purpose('任务',b.direct.map(t=>'<span>'+taskLink(t.name,t.taskId,esc,names)+' ×'+esc(t.count)+'</span>').join(''));
  if (b.operating) purpose('消耗',esc(b.operating));
  if (p && !f.length && p.category !== 'optional') purpose('用料',taskLink(p.task,p.taskId,esc,names)+esc((p.foundInRaid ? '需带 √，可用 ' : '可用 ')+p.material+' 件原料制作或兑换'+p.product+' ×'+p.count));
  const uses=[b.trade && '兑换 '+b.trade+' 项', b.craft && '制作 '+b.craft+' 项', b.fir && '另需带勾 ×'+b.fir+'，购买无效'].filter(Boolean);
  const demand = row('用途',headline.join('')+note(uses.join(' · ')));
  // 单件投入上限仅供试算。自用卡与制作、交换列表共用同一批材料和毛利口径。
  const cards = [];
  for (const route of c ? [] : report.routes || []) {
    const entry = {recipeId:route.recipeId, kind:route.kind, vendor:route.vendorId, units:route.units,
      itemId:route.outputId, product:route.output, materials:route.materials, status:route.condition};
    const recipe = names?.recipe?.(entry);
    if (recipe?.complete && recipe.profit > 0) cards.push('<div class="price-box">'+recipeCard(entry,esc,{...names,recipe:()=>recipe})+'</div>');
  }
  const budget = row('自用',cards.join(''));
  if (r && !c) technical.push(note(r.label+' · '+r.channel+' '+rub(r.total)+' − 其他材料 '+rub(r.rest)+'，分摊到 '+r.count+' 件。未计工时和燃料。'));
  const maps = s?.maps.map(m=>globalThis.AquaDisplayNames?.mapName?.(m.id,m.name) || m.name).join('、');
  const offers = (report.evidence || []).filter(e => !e.kind && e.directPurchase);
  const shops = offers.map(e => picture(names?.portrait?.(e.vendor),esc) + '<span>' + esc(e.title) + '</span>').join('');
  const supply = (s ? row('搜刮',esc(s.covered ? s.covered+' 张地图可能搜到，主要来自'+(s.share>=.5?'容器':'散落物资') : '未收录战局刷点')+
      note(maps?'相对更常见的地图　'+maps:'')) : '') +
    (shops || b.supplyCount ? row('来源', '<div class="brief-shops">'+shops+'</div>' +
      (b.supplyCount ? '制作或兑换 '+b.supplyCount+' 项' : '')) : '');
  const warning=c ? row('兑换', '<b>'+esc(c.trader+' '+c.level+' 级 · '+c.a+' ×'+c.count+' → ')+'</b>'+
    itemCell(c.product,c.label+' ×1',esc,names)+note('请先在游戏兑换栏确认材料，再决定是否购买。'),'brief-warning') : '';
  const a=b.change;
  const changed=!c && a ? row('配方',esc(a.name+' · 快照用量 '+a.before+' → '+a.after)+
    (a.before && !a.after && a.next ? note('本期列出 '+a.next):'')) : '';
  const odds=s?.containers.map(t=>esc(t.name+' '+(t.share<.0001?'<0.01':+(100*t.share).toFixed(2))+'%')).join(' · ');
  const history = scans.map(x=>'<div class="brief-caption"><span>'+esc(date(x.at))+'</span><span>'+rub(x.price)+'</span></div>').join('');
  const sources='<details class="brief-sources"><summary>数据来源与扫描记录 · '+scans.length+'</summary>'+
    note((b.mode==='pve'?'PvE':'常规服')+' · '+b.source+' · '+date(b.fetchedAt))+
    (b.marketAt?note('制作与兑换 · '+date(b.marketAt)):'')+
    (b.old?note('S'+b.old.season+' 快照 · '+date(b.old.at)+' · '+rub(b.old.price)):'')+
    (s?note('SPT '+s.version+' · 按主图等权，未按玩家人数或搜刮习惯加权。')+
      note('SPT 模拟 · '+(s.group?'同类 '+s.group+' 种中有 '+s.below+' 种供给更少':'暂无同类排序'))+
      (odds?'<div>'+odds+'</div>'+note('为容器池单次抽取的相对权重，正式服每箱出货概率未知。'):''):'')+
    note('下列为本地时间的最低挂价，成交价未知。')+history+'</details>';
  technical.push(changed,sources);
  return '<section class="price-brief">'+stamp+scanLine(scans,stable,esc,date)+prediction+warning+demand+budget+supply+'</section>';
}

// 资料库详情与跳蚤账本共用。没有可信的卢布区间时仍可显示用途，避免给欧元市场套用卢布估值。
export function priceReasonHtml(result, escapeHtml, trial = false, names) {
  if (!result?.summary?.trim() && !result?.report?.headline) return '';
  const { summary, details, low, mid, high, currency, date, basis } = result;
  const range = currency === 'RUB' && [low, mid, high].every(Number.isFinite) && 0 < low && low <= mid && mid <= high;
  const v = result.vendor;
  let vendor = '';
  if (v && [v.sell, v.parity].every(n => Number.isSafeInteger(n) && n > 0) && Number.isSafeInteger(v.difference)) {
    const choice = v.difference === 0 ? '两者到手相同' :
      (v.difference > 0 ? '跳蚤多得 ' : '商人多得 ') + rub(Math.abs(v.difference));
    vendor = '<div class="price-reason-vendor"><strong>' + choice + '</strong>（按最低挂价成交）' +
      '<br>商人回收 ' + rub(v.sell) + ' · 挂到 ' + rub(v.parity) + ' 首次追平</div>';
  }
  const report = result.report;
  if (report?.headline) {
    const esc = escapeHtml;
    const s = report.stable;
    const block = (title,html,cls='') => html ? '<details class="price-fold '+cls+'"><summary>'+title+'</summary>'+html+'</details>' : '';
    const line = (key,value) => '<div class="price-pair"><span>'+esc(key)+'</span><b>'+esc(value)+'</b></div>';
    let stats = '';
    if (s) {
      stats = '<div class="price-box">'+

        (report.floor ? line(report.cash?.startsWith('兑换') ? '兑换回收' : '商人直接回收',rub(report.floor)) : '')+
        (Number.isFinite(report.net) ? line('当前挂价扣费后',rub(report.net)) : '')+'</div>';
    }
    const technical = [];
    const taskRoutes = new Map();
    const classified = { fir:[], scarce:[], optional:[] };
    for (const p of report.paths || []) {
      const target = p.steps?.at(-1);
      if (!target) continue;
      const key = p.taskId || p.task;
      if (!taskRoutes.has(key)) taskRoutes.set(key, { task:p.task, rows:[] });
      const auditSteps = [];
      const jump = taskLink(p.task,p.taskId,esc,names);
      const steps = p.steps.map((step,index) => {
        const material = itemCell(step.id,step.label+' ×'+step.count,esc,names);
        const r = step.recipe;
        if (!r) return '<li>'+material+'</li>';
        const product = p.steps[index+1];
        auditSteps.push('<li>'+esc(step.label)+' ×'+esc(step.count)+' → '+
          (r.kind==='craft'?'制作':'兑换')+esc(product?.label || '产物')+'，共 '+esc(r.batches)+' 批'+
          (r.recipeId ? ' <code>'+esc(r.recipeId)+'</code>' : '')+'</li>');
        return '<li>'+material+'<small>需要 '+esc(r.batches)+' 批 · 以下为单批配方</small>'+recipeCard(r,esc,names)+'</li>';
      }).join('');
      const goal = (p.placement ? '安放' : '需要')+' '+esc(target.label)+' ×'+esc(target.count);
      taskRoutes.get(key).rows.push('<p>'+goal+'</p><ol>'+auditSteps.join('')+'</ol>');
      const kind = p.foundInRaid ? 'fir' : p.category === 'scarce' ? 'scarce' : 'optional';
      const note = kind === 'fir' ? '成品需带 √，藏身处制作有效' :
        kind === 'scarce' ? '成品难买，可考虑自制或兑换' : '可选路线';
      classified[kind].push('<div class="price-chain">'+jump+' · '+goal+
        '<small>'+note+'　'+p.steps.map(s=>esc(s.label)).join(' → ')+'</small><ol class="price-evidence">'+steps+'</ol></div>');
    }
    const paths = [['fir','成品需带 √'],['scarce','成品难买'],['optional','可选配方 · 不限来源']].map(([kind,title])=>{
      const rows = classified[kind];
      if (!rows.length) return '';
      const help = kind === 'optional' ? '<small>可以买成品，亏损配方仅供参考。</small>' : '';
      return block(title+' · '+rows.length,help+rows.join(''),'price-paths '+kind);
    }).join('');
    if (taskRoutes.size) {
      technical.push('<section class="price-route-audit"><h4>任务用料如何推算</h4>'+
        '<p>从任务要求的成品逐步反查制作和兑换配方。可以直接取得成品时，无需收集这些原料。批数向上取整，工具不消耗，替代路径不叠加。</p>'+
        [...taskRoutes.values()].map(group=>'<details><summary>'+esc(group.task)+' · '+group.rows.length+' 条可选路线</summary>'+
          group.rows.join('')+'</details>').join('')+'</section>');
    }
    const anchors = s?.anchors.map(a=>line(a.label,rub(a.value))).join('') || '';
    const math = s ? '<small>'+esc(s.basis || '')+'</small>' : '';
    const source = !s && range ? '同类参考 '+rub(low)+' – '+rub(high)+'。'+(basis || '') : '';
    const notes = [!s && report.budget,report.rangeNote,report.demand,!s && report.sale,source,...(!s ? details || [] : [])];
    const history = s && details?.length ? block('历史对照',details.map(text=>'<p>'+esc(text)+'</p>').join(''),'price-history') : '';
    const audit = notes.filter(Boolean).map(text=>'<p>'+esc(text)+'</p>').join('') + history;
    const context = [!s && result.caution,date].filter(Boolean).join(' · ');
    const trialBox = trial && report.routes?.length ? recipeTrialHtml(report.routes,esc,names) : '';
    const brief = priceBriefHtml(report,esc,names,technical);
    const evidence = evidenceHtml(report.evidence,esc,names,technical);
    const balance = s?.structure;
    if (balance) {
      const pct = n => (n*100).toFixed(1)+'%';
      technical.unshift('<div class="price-box">' +
        line('基准',rub(balance.anchor)) + line('供需系数',balance.factor.toFixed(3)) +
        line('需求 / 供给分值',balance.demand.toFixed(3)+' / '+balance.supply.toFixed(3)) +
        line('供需差额权重',pct(balance.residual)) +
        (Number.isFinite(balance.rank) ? line('同类产出分位',pct((balance.rank+1)/2)) : '') +
        (Number.isFinite(balance.loose) ? line('散物 / 容器相对产出',balance.loose.toPrecision(3)+' / '+balance.container.toPrecision(3)) : '') +
        line('实用或盈利制作 / 兑换',balance.craft+' / '+balance.trade) +
        line('有利可图的产出方案',balance.produced) +
        (balance.alternative ? line('可替代成本',rub(balance.alternative)) : '') +
        (s.unadjusted ? line('模式加价前',rub(s.unadjusted)) + line('当前模式统一涨幅',s.premium+'%') : '') +
        (balance.readilyAvailable ? line('一级商人免任务直购',rub(balance.readilyAvailable)) : '') +
        (balance.decline > 0 ? line('配方用量降幅（平滑后）',pct(balance.decline)) : '') +
        '<small>供需分值按固定成本、商人回收和用途计算。配方卡中的行情毛利仅供参考。</small></div>');
    }
    const key = report.key;
    const loot = key?.loot;
    const keyInfo = key ? '<section class="price-box key-value">'+
      line('满耐久',key.unlimited ? '不限次数' : key.uses ? key.uses+' 次' : '次数未收录')+
      (key.perUseCost ? line('按当前挂价每次开锁',rub(key.perUseCost)) : '')+
      (key.tasks || []).map(t=>'<div>'+taskLink(t.name,t.taskId,esc,names)+(t.alternative?' · 任选钥匙':' · 任务开锁')+'</div>').join('')+
      (loot ? '<h4>'+esc(loot.room)+' · '+(loot.kind === 'sample'?'社区记录':'容器估算')+'</h4>'+
        roomLootLines(loot.boxes || []).map(text=>'<div>'+esc(text)+'</div>').join('')+
        loot.items.map(i=>'<div class="price-material">'+itemCell(i.id,i.name,esc,names)+'<span>×'+esc(i.count)+'</span><span>'+rub(i.unit*i.count)+'</span></div>').join('')+
        line('每次带出后回收参考',rub(loot.perUse))+
        (Number.isFinite(key.netPerUse) ? line('扣除钥匙成本后每次',rub(key.netPerUse))+line('用完满耐久合计',rub(key.netTotal)) : '')+
        '<small>'+esc(loot.note)+'</small>' : '<small>房内收益未收录</small>')+'</section>' : '';
    if (loot?.source) technical.push('<p>开门收益依据　'+esc(loot.source)+'</p>');
    const auditBody = anchors+math+vendor+audit+(context?'<small>'+esc(context)+'</small>':'')+technical.join('');
    const button = auditBody ? '<button type="button" data-act="price-technical">技术细节</button>' : '';
    const dialog = auditBody ?
      '<dialog class="price-technical" aria-label="估值技术细节"><form method="dialog"><strong>估值技术细节</strong><button>关闭</button></form>' +
      '<section class="price-audit">'+auditBody+'</section></dialog>' : '';
    const ask = report.ask, net = report.net, sell = report.vendorSell || v?.sell;
    const margin = Number.isSafeInteger(net) && sell > 0 ? net-sell : null;
    const advice = margin == null ? '' : margin > 0 ? '如能成交，跳蚤多得 '+rub(margin)
      : margin < 0 ? '建议卖给商人，多得 '+rub(-margin) : '到手相同，建议卖给商人';
    const resale = ask > 0 ? '<span class="estimate-sale">最低挂价 '+rub(ask)+
      (Number.isSafeInteger(net) ? ' · 扣费后 '+rub(net) : '')+
      (advice ? '<small class="'+(margin > 0 ? 'up' : 'caution')+'">'+advice+'</small>' : '')+'</span>'
      : sell > 0 ? '<span class="estimate-sale">暂无有效挂单 · 商人回收 '+rub(sell)+'</span>' : '';
    const headline = s ? '<span class="estimate-summary"><span class="estimate-value">稳定估值 <strong>'+rub(s.mid)+'</strong>' +
      (s.low===s.high ? '' : '<small>波动参考 '+rub(s.low)+' – '+rub(s.high)+'</small>')+'</span>'+resale+'</span>' : esc(report.headline);
    const mode = s?.mode==='pve' ? 'PVE' : s?.mode==='regular' ? 'PVP' : '';
    const settings = mode ? '<form class="stable-premium" data-mode="'+s.mode+'">'+
      '<label>'+mode+' 全物品统一涨幅 <input type="number" min="0" step="0.01" required value="'+esc(s.premium)+'"> %</label>'+
      '<button type="submit">应用</button><button type="button" data-act="reset-premium">恢复 0%</button>'+
      '<small>基础估值 '+rub(s.unadjusted)+' × '+(1+s.premium/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:4})+
      (ask>0 ? ' · 当前挂价较稳定估值'+(ask===s.mid ? '持平' : (ask>s.mid?'高 ':'低 ')+Math.abs((ask/s.mid-1)*100).toFixed(1)+'%') : '')+
      '。行情仅作核对。</small><output></output></form>' : '';
    return '<details class="price-reason"><summary>'+headline+'</summary>'+settings+keyInfo+brief+stats+button+medicineHtml(s?.medical,esc,names,ask)+
      block('任务用料路径 · '+(report.paths?.length || 0),paths)+
      block('仪式圈',report.ritual ? '<p>'+esc(report.ritual)+'</p>' : '','price-ritual')+
      evidence+block('用途试算',trialBox,'price-sources')+dialog+'</details>';
  }
  const points = Array.isArray(details) ? details.filter(Boolean) : [];
  let body = range ? '<div class="price-reason-range">需求基线 <strong>' + rub(mid) + '</strong> · 参考区间 ' +
    rub(low) + ' – ' + rub(high) + '</div>' : '';
  if (range && result.caution) body = '<div class="price-reason-caution">' + escapeHtml(result.caution) + '</div>' + body;
  body = vendor + body;
  if (points.length) body += '<ul>' + points.map(point => '<li>' + escapeHtml(point) + '</li>').join('') + '</ul>';
  const source = [basis, date].filter(Boolean).map(escapeHtml).join(' · ');
  if (source) body += '<div class="price-reason-source">' + source + '</div>';
  if (!body) return '<div class="price-reason">' + escapeHtml(summary) + '</div>';
  return '<details class="price-reason"><summary>' + escapeHtml(summary) + '</summary>' + body + '</details>';
}
