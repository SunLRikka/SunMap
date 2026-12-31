'use strict';

// 只在 runner 的临时页面里载入真实模板。所有浮窗接口均以样例代替，不调用截图、按键或库存 IPC。
const { waitForTarget, evaluate, waitFor } = require('./lib/cdp');
const { createReport } = require('./lib/suite');
const port = Number(process.argv.find(arg => arg.startsWith('--port='))?.split('=')[1] || 9222);

async function inspect(html, boot, hose) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-1000px;top:0;width:360px;height:600px;border:0';
  document.body.append(frame);
  try {
    const doc = frame.contentDocument;
    doc.documentElement.innerHTML = html;
    const el = selector => doc.querySelector(selector);
    const visible = selector => !!el(selector)?.getClientRects().length;
    let emit, height, jump, opened, calls = 0;
    const summary = '升级工作台和制作零件都需要这件物品，<样例> 需求较多。';
    const view = { api: {
      onOcrResult: fn => { emit = fn; },
      priceInsight: async () => { calls++; return { summary }; },
      ocrResize: h => { height = h; },
      ocrJump: index => { jump = index; },
      openLibrary: value => { opened = value; },
    } };
    boot(view, doc, view);
    const fits = () => height === Math.ceil(el('.card').getBoundingClientRect().height) + 12 &&
      doc.documentElement.scrollWidth <= 360 && height <= 600;
    const sample = {
      name: '零件', text: '原文', itemId: 'sample', mode: 'pve',
      match: { avg24: 12345, flea: 13000, offers: 3, quoteCaution: '仅 3 个挂单，最低价易波动。', sell: [{ name: '商人', p: 8000 }], buy: [{ name: '商人', p: 15500 }] },
      needs: { flea: { locked: true, buy: 20 }, inventory: { total: 1, totalRequired: 3, remaining: 2 },
        rows: [{ kind: 'task', text: '任务甲', questId: 'a' }, { kind: 'hideout', text: '工作台', moduleId: 'b' }] },
      conversionHint: { kind: 'craft', ownerName: '工作台', level: 1, inputCount: 1,
        outputs: [{ name: '零件乙', count: 1 }], perSlot: 15000, extraPerSlot: 2000 },
    };
    emit(sample);
    const before = height;
    await Promise.resolve();
    const compact = height;
    const checks = {
      '默认突出均价和收购价，保留跳蚤限制与库存缺口': visible('.avg24') && visible('.sell') &&
        visible('.flea-locked') && visible('.inventory') && el('.inventory').textContent.includes('还缺 2'),
      '默认显示一条需求，收起次价、涨跌、其他需求、库存按钮及转换明细': visible('[data-jump="0"]') &&
        ['.flea', '.buy', '.ch', '[data-jump="1"]', '#inventory-controls', '#conversion-hint'].every(s => !visible(s)),
      '说明按纯文本显示，异步换行后重算高度': visible('#price-reason') &&
        el('#price-reason').textContent === summary && !el('#price-reason').children.length && compact > before && fits(),
    };
    el('#price-details').click();
    checks['稀疏报价的提示附在跳蚤价上'] = el('.flea .v').title === sample.match.quoteCaution &&
      doc.defaultView.getComputedStyle(el('.flea .v')).textDecorationStyle === 'dotted';
    checks['展开后恢复价格、库存、转换和需求，窗口随之增高'] = height > compact && fits() &&
      ['.flea', '.buy', '.ch', '[data-jump]', '#inventory-controls', '#conversion-hint'].every(visible);
    el('[data-jump="1"]').click();
    el('#lib').click();
    el('#price-details').click();
    checks['保留跳转索引、搜索词和模式，收起后恢复原高度'] =
      jump === 1 && opened.q === sample.text && opened.mode === sample.mode && height === compact && fits();
    emit({ ...sample, display: { primary: 'bag', compact: false, avg24: false }, bagPrice: 35000, priceReasons: false });
    checks['关闭精简与说明后保留背包主价和原有字段开关'] = visible('.buy') && !visible('.avg24') &&
      !visible('#price-details') && !visible('#price-reason') && calls === 1 && el('.primary').textContent.includes('35,000');
    emit({ ...sample, needs: { inventory: {total:2, fir:1, totalRequired:5, firRequired:2, remaining:3} },
      display: {primary:'stable'}, stablePrice:12500, priceReasons:false });
    const gold = el('.stock-bar .fir'), any = el('.stock-bar .any');
    const width = node => node.getBoundingClientRect().width;
    checks['五件需求按二比三分段，金色和蓝色各收集一件'] = visible('.stock-bar') && fits() &&
      Math.abs(width(gold)/width(any) - 2/3) < .01 &&
      Math.abs(width(gold.firstChild)-width(any.firstChild)) < 1 &&
      doc.defaultView.getComputedStyle(gold.firstChild).backgroundColor !== doc.defaultView.getComputedStyle(any.firstChild).backgroundColor &&
      el('.inventory').textContent.includes('还缺 3') && el('.sell .k').textContent==='收购价 · 商人';
    const mate = { kind:'task', peer:true, text:'队友 · 化学实验', count:2 };
    emit({ ...sample, itemId:hose, priceReasons:false, needs:{ rows:[mate,{...mate,kind:'hideout',category:'peerHideout'}] } });
    for (let i=0;i<50 && !el('#peer-discard')?.title;i++) await new Promise(resolve => setTimeout(resolve,40));
    checks['仅首条队友普通需求显示单人丢弃上限，不占额外需求行'] = visible('#peer-discard') &&
      doc.querySelectorAll('#peer-discard').length===1 && el('#peer-discard').textContent==='每人每局可丢 1 件' && fits();
    emit({ ...sample, itemId:hose, priceReasons:false, needs:{rows:[{...mate,fir:true},{...mate,category:'key'}]} });
    checks['队友金勾和开门无需显示丢弃上限'] = !el('#peer-discard') && visible('.need-pill.fir');
    emit({ ...sample, mode: 'pvps', display: { primary: 'flea', sell: false } });
    checks['赛季模式按设定显示跳蚤参考并隐藏收购价'] = visible('.flea') && !visible('.sell') &&
      !visible('.avg24') && el('.flea').textContent.includes('跳蚤参考');
    emit({ notice: '识别中' });
    await Promise.resolve();
    checks['临时提示不残留上次结果与说明'] = !visible('#price-details') && !visible('#price-reason') && !visible('.flea');
    return checks;
  } finally { frame.remove(); }
}

(async () => {
  const report = createReport('F3 精简查价与价格说明');
  try {
    const target = await waitForTarget(port, t => /\/map\.html(?:[?#]|$)/.test(t.url));
    const run = expr => evaluate(target.webSocketDebuggerUrl, expr);
    if (!await waitFor(() => run("!!document.body && document.readyState !== 'loading'"), 10000)) throw Error('等待地图文档超时');
    const html = await run("fetch('app://renderer/ocr-price.html').then(r => r.text())");
    const code = Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g), m => m[1]).join('\n');
    const hose = require('../data/economy-dump.json').items.find(item => item.name === '波纹软管').id;
    const results = await run(`(${inspect.toString()})(${JSON.stringify(html)}, (window, document, globalThis) => { ${code} },${JSON.stringify(hose)})`);
    for (const [name, ok] of Object.entries(results)) report.check(name, ok);
  } catch (error) {
    report.check('浮窗样例验收', false, error.message);
  } finally { report.finish(); }
})();
