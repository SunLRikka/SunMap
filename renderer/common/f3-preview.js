import * as flea from './flea-market.js';
const { fleaProfit } = flea.default || globalThis.AquaFleaMarket;

const briefFields = {
  sell:'商人收购价', buy:'商人售价', flea:'跳蚤价', avg24:'24h 均价', change:'涨跌幅', reference:'参考买卖价',
  fleaProfit:'单件理论最高到手与对应挂价',
  ritual:'仪式圈基准价', level:'跳蚤等级', inventory:'库存缺口', controls:'库存调整',
  reason:'价格说明', conversion:'转换提示', story:'剧情需求',
};

// 固定示例同时包含各类需求，不依赖当前存档、房间、市场价格和截图权限。
export function f3Sample(display, { edition, side, priceReasons, conversion, strategy } = {}) {
  const rows = [];
  if (display.peers) rows.push({ kind:'task', peer:'A', text:'队友 A · 战地救援', count:2 });
  if (display.peerHideout) rows.push({ kind:'hideout', category:'peerHideout', peer:'A', text:'队友 A · 医疗站', known:true, count:3 });
  if (display.personal !== false) {
    if (display.plain !== false) rows.push({ kind:'task', category:'plain', text:[side,'物资储备'].filter(Boolean).join(' · '), count:2 });
    if (display.fir !== false) rows.push({ kind:'task', category:'fir', text:'医疗补给', count:3, fir:true });
    if (display.key !== false) rows.push({ kind:'task', category:'key', text:'打开诊室', opensDoor:true });
    if (display.pool !== false) rows.push({ kind:'task', category:'pool', text:'储备物资', count:1 });
    if (display.easyFir !== false) rows.push({ kind:'task', anyItem:{label:'医疗'}, text:'应急物资', fir:true, count:1 });
  }
  if (display.hideout !== false) rows.push({ kind:'hideout', text:'医疗站' + (edition ? edition === 'eod' ? ' · 黑边' : ' · 非黑边' : ''), count:4 });
  return { display, priceReasons, name:'医疗物资 · 示例', mode:'pve', itemId:'sample', text:'医疗物资',
    match:{ flea:30000, avg24:32000, offers:17, referenceBuy:31000, referenceSell:28600,
      fleaProfit: display.fleaProfit === false ? null : fleaProfit(17000, 8882, 3, 10),
      sell:[{name:'医生',p:8882}], buy:[{name:'医生',p:51000,conditions:'忠诚度 II'}], ritual:{base:17000} },
    priceClock:'12:30', stablePrice:49497,
    bagPrice:({latest:30000,average:32000,lower:30000,low24:27300,trader:8882})[strategy] ?? 49497,
    storyUse:'救援行动', needs:{ rows, flea:{buy:15}, inventory:display.inventory === false ? null :
      {total:2, fir:1, totalRequired:5, remaining:3, firRequired:2, firRemaining:1} },
    conversionHint: conversion !== false && display.conversion !== false ? {kind:'craft', ownerName:'医疗站',
      level:2, inputCount:2, outputs:[{name:'急救包',count:1}], perSlot:34600, extraPerSlot:4600} : null };
}

export function bindF3Preview(dialog) {
  const $ = s => dialog.querySelector(s);
  const frame = $('#f3-preview iframe'), toggle = $('#f3-preview-toggle');
  const limit = $('#f3-need-limit'), boxes = new Map();
  let display, save, ready = false, active = false, revision = 0;
  function paint() {
    if (!display) return;
    const compact = display.compact !== false;
    $('#f3-brief').disabled = !compact;
    for (const [key, box] of boxes) {
      const primary = key === display.primary;
      box.checked = primary || (display.brief?.[key] ?? ['sell','inventory','reason','story'].includes(key));
      const available = key === 'controls' ? display.inventory !== false : key === 'ritual' ? display.ritual === true :
        key === 'reason' ? $('#set-price-reasons').checked : display[key] !== false;
      box.disabled = primary || !available || (key === 'reference' && display.flea === false) ||
        (key === 'conversion' && !$('#set-profitable-conversion-hints').checked);
      box.parentElement.title = primary ? '已选为主价' : box.disabled ? '需先启用相应信息' : '';
    }
    if (!active || frame.hidden) return;
    if (!frame.hasAttribute('src')) frame.src = 'app://renderer/ocr-price.html';
    if (!ready) return;
    const payload = f3Sample(display, { edition:$('#demand-edition').value, side:$('#demand-side').value,
      priceReasons:$('#set-price-reasons').checked, conversion:$('#set-profitable-conversion-hints').checked,
      strategy:$('#set-backpack-strategy').value });
    payload.ocrRun = ++revision;
    frame.contentWindow.postMessage({type:'f3-sample',payload}, '*');
  }
  function change(key, value) {
    display.brief = { ...display.brief, [key]:value };
    if (key === 'change' && value) display.brief.avg24 = true;
    save();
  }
  for (const [key, name] of Object.entries(briefFields)) {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.brief = key;
    box.onchange = () => change(key, box.checked);
    label.append(box, name);
    $('#f3-brief-fields').append(label);
    boxes.set(key, box);
  }
  limit.onchange = () => change('needs', Number(limit.value));
  frame.onload = () => { ready = true; paint(); };
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || e.data?.type !== 'f3-size' || !Number.isFinite(e.data.height)) return;
    frame.style.height = Math.max(80, Math.min(750, e.data.height)) + 'px';
  });
  toggle.onclick = () => {
    frame.hidden = !frame.hidden;
    toggle.textContent = frame.hidden ? '展开' : '收起';
    toggle.setAttribute('aria-expanded', String(!frame.hidden));
    paint();
  };
  dialog.setF3Preview = (settings, commit) => {
    display = settings;
    save = commit;
    limit.value = String(display.brief?.needs ?? 1);
    paint();
  };
  dialog.addEventListener('change', e => {
    if (['demand-edition','demand-side','set-price-reasons','set-profitable-conversion-hints','set-backpack-strategy'].includes(e.target.id)) paint();
  });
  return page => {
    active = page === 'value';
    if (active) paint();
  };
}
