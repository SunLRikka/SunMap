'use strict';
const { unlockOnStart } = require('../renderer/common/player-state');
const { eligibility, cashQuotes } = require('./price-constraints');
const { traderName } = require('../renderer/common/display-names');
const rub = n => n.toLocaleString('zh-CN',{maximumFractionDigits:2})+' ₽';

// 报告传给资料库的可展开明细。配方可能有多个来源，不能把产物 ID 当作配方 ID。
// status 只解释个人进度，排序和估值一律在附加它之前完成。
function evidence({taskIds = [], ...data}) {
  return {...data,taskIds:[taskIds].flat().filter(Boolean)};
}

function gateFor(model, source, access, task = source.taskUnlock) {
  const craft = source.kind === 'craft';
  const key = craft && model.market?.hideout?.modules?.find(x=>x.id===source.vendor)?.normalizedName;
  const actual = craft ? access?.levels?.[key] ?? access?.levels?.[source.vendor] : access?.traders?.[source.vendor];
  const player = craft ? {traders:{[source.vendor]:actual},done:access?.done} : access;
  const gate = eligibility(source.vendor,source.level,task,player,source.itemId || source.output);
  const conditions = [actual == null ? '等级未录入' : '当前 '+actual+' 级'];
  if (task === undefined) conditions.push('任务条件待核对');
  if (task && !Array.isArray(access?.done)) conditions.push('任务进度未知');
  else if (task) {
    const pending = [task].flat().filter(id => !access.done.includes(id));
    if (!pending.length) conditions.push('前置任务已完成');
    else if (pending.every(id => unlockOnStart(id,source.itemId || source.output,source.vendor,source.level))) {
      conditions.push(pending.every(id => access.checked?.includes(id)) ? '已接取任务' : '接取任务即可解锁');
    } else conditions.push('前置任务未完成');
  }
  const status = gate.locked ? '未解锁' : gate.unknown ? '待核对' : '已解锁';
  return {...gate,status:status+' · '+conditions.join(' · ')};
}

function edgeGate(model,edge,access) {
  const {group,signature} = edge;
  const offers = group.offers?.get(signature) || [{taskUnlock:group.unlocks.get(signature)}];
  return offers.map(o => gateFor(model,group,access,o.taskUnlock))
    .sort((a,b)=>Number(a.locked)-Number(b.locked) || Number(a.unknown)-Number(b.unknown))[0];
}

function valuationEvidence(model,row,index,bounds,community,access,analysis) {
  const {floor,low,high,uses} = bounds, entries = [], seen = new Set(), shown = new Set();
  const name = id => model.rows.get(id)?.item.name || model.short(id);
  const append = data => {
    const key = JSON.stringify(data);
    if (!seen.has(key)) entries.push(evidence(data));
    seen.add(key);
  };
  const addOffer = (id,offer) => append({
    directPurchase:id === row.id,
    title:offer.source+' · '+rub(offer.price),
    detail:name(id)+' ×1', itemId:id, taskIds:offer.taskUnlock, vendor:offer.vendor,
    status:gateFor(model,offer,access).status,
  });
  const addEdge = (edge,title,detail) => {
    const {group:g,signature} = edge;
    const inputs = edge.materials.map(([id,n])=>name(id)+' ×'+n).join(' + ');
    for (const {recipeId,taskUnlock} of g.offers.get(signature)) append({
      kind:g.kind, vendor:g.vendor, level:g.level, units:g.units, materials:edge.materials,
      product:name(g.output), names:Object.fromEntries(edge.materials.map(([id])=>[id,name(id)])),
      title:edge.label+' · '+title, detail:inputs+' → '+name(g.output)+' ×'+g.units+'。'+detail,
      status:gateFor(model,g,access,taskUnlock).status, recipeId, itemId:g.output, taskIds:taskUnlock,
    });
  };
  // 只展开实际约束的证据链。循环和同一份原料的重复路径不递归展示。
  function trace(node) {
    if (!node || shown.has(node)) return;
    shown.add(node);
    if (node.offer) addOffer(node.id,node.offer);
    else if (node.edge) {
      addEdge(node.edge,node.id===node.edge.group.output ? '整批采购折算' : '兑换后回收',
        name(node.id)+'每件折合 '+rub(node.price));
      node.refs.forEach(trace);
    } else if (node.source !== '跳蚤') append({title:node.source+' · '+rub(node.price),detail:name(node.id)+' ×1',itemId:node.id});
  }
  if (row.sell) append({vendor:row.buyer,title:'直接回收 · '+rub(floor),detail:
    traderName(row.buyer,model.economy.traders?.[row.buyer]?.name || '商人',community)+'出价最高',itemId:row.id});
  for (const offer of cashQuotes(row,model,community)) addOffer(row.id,offer);
  if (low?.edge) trace(low);
  trace(high);
  for (const {edge,price,output,refs,count,rest} of uses) {
    const product = rub(output.price)+(edge.group.units===1 ? '' : ' × '+edge.group.units);
    addEdge(edge,'用途上限 '+rub(price),output.source+'，'+(rest ? '（'+product+' − '+rub(rest)+'）' : product)+
      ' ÷ '+count+' ≈ '+rub(price)+'／件');
    trace(output);
    refs.forEach(trace);
  }
  for (const [edge,detail] of analysis.details) {
    if (edge===low?.edge || edge===high?.edge) continue;
    addEdge(edge,edge.group.output===row.id ? '取得成本' : '用途对比',detail);
  }
  return entries;
}

module.exports = { valuationEvidence, edgeGate };
