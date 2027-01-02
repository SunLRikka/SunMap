'use strict';

const { blockedOnFlea, listingOutcome, trustedSource, fleaBuyLevel, recipeValue } = require('../renderer/common/flea-market');
const { priceConstraints, cashQuotes, valueBounds } = require('./price-constraints');
const { valuationEvidence, edgeGate } = require('./price-evidence');
const { priceBrief } = require('./price-brief');
const { ritualInsight } = require('./price-ritual');
const valid = x => Number.isSafeInteger(x) && x > 0;
const rub = x => Math.round(x).toLocaleString('zh-CN') + ' ₽';
const fuels = new Map([['5d1b36a186f7742523398433',100],['5d1b371186f774253763a656',60]]);

function evaluateUses(model,index,row,community,access) {
  const { rows, short } = model;
  const fullName = id => rows.get(id)?.item.name || short(id);
  const costs = index.independent(row.id);
  const details = new Map();
  // 供给成本和下游用途必须在排除本品的同一张价格表上核算，尤其是可循环制作的物品。
  function total(edge, omit) {
    let cost = 0;
    for (const [id,n] of edge.materials) {
      if (id === omit) continue;
      const value = costs.get(id);
      if (!value || value.ids.has(row.id) || value.ids.has(edge.group.output)) return null;
      cost += value.price*n;
    }
    return Math.ceil(cost);
  }
  const supply = (index.incoming.get(row.id)||[]).map(edge => {
    const sum = total(edge);
    if (!sum) { details.set(edge,'其余材料缺少独立报价，不计入取得成本'); return null; }
    details.set(edge,'按材料替代成本，整批 '+rub(sum)+'，每件约 '+rub(sum/edge.group.units));
    const chain = edge.materials.map(([id])=>costs.get(id)).filter(x=>x?.ids.size > 1)
      .map(x=>x.source).join('、');
    return { price:Math.ceil(sum/edge.group.units),source:edge.label+' · '+edge.input+' → '+short(row.id)+' ×'+edge.group.units,
      chain };
  }).filter(Boolean).sort((a,b)=>a.price-b.price)[0];
  let candidates = 0, assessed = 0;
  const routes = [];
  for (const edge of index.outgoing.get(row.id)||[]) {
    const {group:g,label,signature} = edge;
    const count = g.variants.get(signature).get(row.id);
    candidates++;
    const rest = total(edge,row.id);
    if (rest == null) { details.set(edge,'其他材料缺少独立报价，未估算'); continue; }
    const output = rows.get(g.output);
    const options = [];
    for (const alt of index.incoming.get(g.output)||[]) {
      if (alt.materials.some(([id])=>id === row.id)) continue;
      const sum = total(alt);
      if (!sum) continue;
      const info = alt.group;
      const gate = edgeGate(model,alt,access);
      options.push({ edge:alt,source:alt.label+' · '+alt.input, price:Math.ceil(sum*g.units/info.units),locked:gate.locked });
    }
    const other = options.sort((a,b)=>a.price-b.price)[0];
    const task = g.unlocks.get(signature);
    const gate = edgeGate(model,edge,access);
    const vendor = cashQuotes(output,model,community,access)[0];
    const fuel = fuels.has(g.output), empty = fuels.has(row.id) && g.kind === 'craft';
    const marketLevel = fleaBuyLevel(output?.item);
    const route = {
      recipeId:g.offers.get(signature)?.[0]?.recipeId, kind:g.kind, vendorId:g.vendor, materials:edge.materials,
      input:(empty ? '空' : '')+short(row.id), output:fullName(g.output), units:g.units, rest,count,
      price:empty ? null : row.q?.last, marketPrice:output?.q?.last, vendor,
      marketLocked:!!(marketLevel && access?.pmc && access.pmc < marketLevel),
      alternative:other?.price, alternativeSource:other?.source, alternativeLocked:other?.locked,
      locked:!!gate?.locked, title:label+' · '+fullName(g.output)+' ×'+g.units,
      condition:label+(task ? ' · 需任务解锁' : '')+' · '+gate.status,
      note:fuel ? '按同容量满桶对比。发电机用完后，空桶还能制作，切勿按满桶价购买空桶。' :
        empty ? '可用耗尽的桶，请按空桶机会成本试算。' : output?.operating || '',
      recurring:!!output?.operating || fuel,
    };
    const value = recipeValue(route);
    if (value.options.length) assessed++;
    const best = value.theoreticalBest;
    details.set(edge,best ? '按当前最低替代成本 '+rub(best.total)+'（'+best.source+'），扣除其余材料 '+rub(rest)+
      '，每件最多投入 '+rub(best.ceiling) : '产物无独立替代报价，未估算');
    if (other && best?.source === other.source) details.set(other.edge,'替代方案，按 '+g.units+' 件产物共 '+rub(other.price));
    routes.push({ ...route, outputId:g.output,label,total:best?.total,empty, ceiling:best?.ceiling, channel:best?.source });
  }
  // 反复消耗的产物优先于高单价、低频率的装备。每个方案的上限独立可查。
  routes.sort((a,b) => Number(b.recurring)-Number(a.recurring) ||
    (b.ceiling||0)-(a.ceiling||0));
  return {supply,routes,candidates,assessed,details};
}

function priceReport(model, row, estimate, community = true, intelligence, extraDiscount = 0, access) {
  const { mode,economy,short } = model;
  const market = ['regular','pve'].includes(mode) && trustedSource(economy.source);
  const currency = row.item.p?.[mode]?.currency;
  const tradable = market && (!currency || currency === 'RUB') && !blockedOnFlea(row.item);
  const price = row.q?.last;
  const index = market ? priceConstraints(model,community) : null;
  const analysis = index ? evaluateUses(model,index,row,community,access) :
    {routes:[],candidates:0,assessed:0};
  const {supply,routes,candidates,assessed} = analysis;
  const bounds = valueBounds(index,row);
  const {low,high,floor,ceiling,uses} = bounds;
  const conflict = floor && ceiling && floor > ceiling;
  const use = routes.find(r=>valid(r.ceiling));
  const direct = row.direct + row.facilities;
  const fir = row.tasks.filter(x=>x.foundInRaid).reduce((n,x)=>n+x.count,0) +
    row.upgrades.filter(x=>x.fir).reduce((n,x)=>n+x.count,0);
  const budget = [], parts = [];
  // 无条件双边界只取商人和配方。材料挂价与本品历史仅用于有条件的今日估值。
  const useMax = uses[0]?.price;
  const stable = model.stableFor?.(row);
  const cash = row.sell ? '商人回收 '+rub(row.sell) : floor ? '兑换回收 '+rub(floor) : '';
  const range = stable && stable.low !== stable.high ? rub(stable.low)+' – '+rub(stable.high) : '';
  const headline = !market ? (mode === 'pvps' ? '赛季交易使用欧元，暂无可靠估价' : '缺少可靠报价') :
    (stable ? ['参考 '+rub(stable.mid),range].filter(Boolean).join(' · ') :
      [cash,ceiling ? '固定采购 '+rub(ceiling) : useMax ? '已知用途最高 '+rub(useMax) : '',
        conflict ? '价格倒挂' : ''].filter(Boolean).join(' · ') || '缺少可比样本');
  if (row.sell) budget.push('直接卖给商人最高可得 '+rub(row.sell));
  if (low?.edge) budget.push(low.source + '，按整批每件折合 '+rub(low.price)+'，受兑换条件限制');
  if (ceiling) budget.push(high.source + '每件 ' + rub(ceiling));
  else if (useMax) budget.push('没有固定采购价。按已知固定报价，用于'+
    (model.rows.get(uses[0].edge.group.output)?.item.name || '该产物')+'时最多值得投入 '+rub(useMax)+'／件');
  const replacement = supply && (!ceiling || supply.price < ceiling) ? supply : null;
  if (replacement) budget.push('按其他材料现价，' + (replacement.chain ? '先用「'+replacement.chain+'」，再用' : '') +
    replacement.source + '，每件约 ' + rub(replacement.price));
  const cap = replacement?.price || ceiling;
  const onlyRecipes = !direct && !row.operating && assessed && assessed === candidates &&
    !row.item.types?.some(t => ['meds','provisions','ammo','weapon','keys','mods','armor','helmet','headphones'].includes(t));
  let fair = null;
  if (tradable && !conflict) {
    const preferred = use?.recurring ? use.ceiling : estimate?.mid || use?.ceiling || cap;
    if (preferred) {
      const limit = onlyRecipes && use ? Math.max(...routes.map(r=>r.ceiling||0)) : Infinity;
      fair = Math.min(preferred,cap || Infinity,limit);
      if (floor) fair = Math.max(floor,fair);
    }
    if (floor && cap && floor > cap) {
      fair = null;
      budget.push('当前材料成本低于回收折算价，限购、工时和剩余耐久会影响实际收益');
    }
  }
  if (stable) fair = stable.mid;
  if (fair && price) {
    const diff = Math.round(100*(price/fair-1));
    budget.push('参考单价 ' + rub(fair) + (diff ? '，当前挂价' + (diff>0?'高 ':'低 ') + Math.abs(diff)+'%' : '，接近当前挂价'));
  } else if (fair) budget.push('参考单价 '+rub(fair));
  if (price && cap && price > cap && !(floor && floor > cap)) budget.push('满足条件时，改用上述取得方式每件可省 ' + rub(price-cap));
  if (fuels.has(row.id) && market) {
    const volume = fuels.get(row.id);
    const empty = Math.max(0,...routes.map(r=>r.ceiling || 0));
    const uses = (index.outgoing.get(row.id)||[]).filter(e=>e.group.kind==='craft')
      .map(e=>model.rows.get(e.group.output)?.item.name).filter(Boolean);
    parts.push('满桶 '+volume+' 单位先供发电机使用'+(uses.length ? '，耗尽后可用空桶制作'+[...new Set(uses)].join('、') : ''));
    if (assessed) parts.push(empty ? '按最划算的自用方案，每个空桶最多抵 '+rub(empty) :
      '按现价，其他材料已用完产物预算，空桶暂不计抵扣');
    if (cap && assessed) {
      const full = ceiling || cap;
      const net = Math.max(0,full-empty);
      parts.push('满桶按 '+rub(full)+' 取得，扣除空桶自用价值后燃料净成本约 '+rub(net)+'，每单位约 '+rub(net/volume));
    }
  } else if (use) {
    const cashLimit = use.vendor && Math.max(0,Math.floor((use.vendor.price*use.units-use.rest)/use.count));
    if (cashLimit && use.recurring) budget.push('仅比较'+use.vendor.source+'，投入'+use.input+'的单价上限为 '+rub(cashLimit));
    parts.push(use.condition+' · '+use.input+' ×'+use.count+' → '+use.output+' ×'+use.units+
      '。与'+use.channel+'比较，每件投入上限 '+rub(use.ceiling)+
      (price ? (price > use.ceiling ? '，超过这个价格可改用替代渠道' : '，当前挂价仍有节省空间') : ''));
    if (use.recurring && use.note) parts.push(use.note.replace(/。$/,''));
  } else if (row.operating) parts.push(row.operating);
  else if (/热成像/.test(row.item.name)) parts.push('主要用于热成像观测，未解锁时可能需要为直接购入支付溢价');
  if (row.actions[0]?.change) {
    const a = row.actions[0];
    parts.push('「'+short(a.group.output)+'」单次从 '+a.a+' 件变为 '+a.b+' 件，'+(a.change<0?'本期配方用量较少':'本期配方用量较多'));
  }
  if (direct) parts.push('任务和设施合计可用购买品 '+direct+' 件');
  if (fir) parts.push('另有 '+fir+' 件要求带勾，无法靠跳蚤补齐');
  if (candidates>assessed) parts.push((candidates-assessed)+' 个方案缺少报价，未参与估值');
  const net = tradable && row.q && listingOutcome(row.q.feeBase ?? row.q.base,price,intelligence,extraDiscount);
  const sale = net ? '按当前挂价成交，扣费后到手 ' + rub(net.net) + (row.sell ?
    net.net === row.sell ? '，与商人回收相同' : (net.net < row.sell ? '，卖商人多得 ' : '，比商人回收多得 ') + rub(Math.abs(net.net-row.sell)) : '') + '。' : '';
  return { headline,stable,cash,key:row.key,net:net?.net,ask:price,vendorSell:row.sell,floor,ceiling,fair:fair || null,assessed,candidates,routes,
    brief:market ? priceBrief(model,row,routes,stable,community) : null,
    paths:(row.taskPaths || []).map(p => ({task:p.task,taskId:p.taskId,placement:p.placement,
      category:p.category,foundInRaid:p.foundInRaid,
      steps:p.steps.map((step,i)=>({...step,label:i === p.steps.length-1 ? model.name(step.id) : short(step.id)}))})),
    useMax:useMax || null, ritual:market ? ritualInsight(model,row) : '',
    evidence:index ? valuationEvidence(model,row,index,bounds,community,access,analysis) : [],
    rangeNote:market ? '全服估值按全部解锁、整批折算。个人进度、库存和限购不改变理论价格。未计工时及燃料。' +
      (assessed ? '共核算 '+assessed+' 个用途方案。' : '') : '',
    demand:parts.length ? parts.join('。')+'。' : '', budget:budget.length ? budget.join('。')+'。' : '', sale };
}
module.exports = { priceReport };
