'use strict';

// 使用套件提供的隔离实例。只验证资料库渲染与切换，合成成交数据放在独立节点，不修改玩家记录。
const { targets, waitForTarget, evaluate, waitFor } = require('./lib/cdp');
const { createReport } = require('./lib/suite');
const port = Number(process.argv.find(x => x.startsWith('--port='))?.split('=')[1] || 9222);

(async () => {
  const report = createReport('跳蚤账本与行情估价');
  try {
    const main = (await targets(port)).find(t => /map\.html/.test(t.url));
    await evaluate(main.webSocketDebuggerUrl, "window.api.openLibrary({tab:'ledger'})");
    const lib = await waitForTarget(port, t => /library\.html/.test(t.url), 18000);
    const run = expr => evaluate(lib.webSocketDebuggerUrl, expr);
    const loaded = await waitFor(() => run("!!document.querySelector('.ledger [data-estimate]')"), 30000);
    if (!report.check('资料库可直接打开跳蚤账本', loaded)) return;
    report.check('切换前行情与当前价格模式一致', await run(
      "document.querySelector('.ledger').dataset.mode === document.querySelector('#mode-switch .active').dataset.mode"));
    report.check('账本提供日志、时段与收款期限入口', await run(
      "['refresh','slot','soon'].every(k=>document.querySelector('[data-ledger='+k+']'))"));
    report.check('历史索引随账本加载', await run(
      "document.querySelector('.ledger [data-season-baseline]')?.parentElement.textContent.includes('json.tarkov.dev') || document.querySelector('.ledger').dataset.mode === 'pvps'"));
    const result = await run(`(async () => {
      const {createLedger} = await import('./common/market-insights-ui.js');
      const now = Date.now();
      const sales = [1200,1500,1800].map((amount,i)=>({id:String(i+1),itemId:'sample',currency:'RUB',
        qty:3,amount,season:2,at:now-i*10000,expiresAt:now+900000}));
      const stamp = new Date(now).toISOString();
      const item = {id:'sample',name:'测试导线',p:{regular:{base:80000,offers:5, last:500, updated:stamp, scan:stamp}}};
      const baseline = {schema:1,source:'json.tarkov.dev',s1:{economyAt:stamp,marketAt:stamp},s2:{economyAt:stamp,marketAt:stamp},
        prices:{sample:[400,300]},recipes:{regular:{uses:{sample:[2,1,0,0,0,0]},
          changes:{sample:[{slot:0,product:'测试接头',before:[1],after:[]}]}}}};
      const box=document.createElement('div');
      const context={mode:'regular',modeLabel:'PVP',enabled:true,notes:{mode:'regular',available:true,sales},
        economy:{items:[item],fetchedAt:stamp,source:'json.tarkov.dev'},baseline,query:'',itemById:()=>item,escapeHtml:x=>x,fmtTime:at=>new Date(at).toISOString(),
        blockedOnFlea:()=>false,fleaQuote:q=>q||{}};
      context.market={hideout:{modules:[{normalizedName:'cultist-circle',levels:[
        {level:1,requirements:[{item:'sample',count:3,fir:true}]}]}]}};
      context.hideoutName=()=>'仪式圈';
      context.requirements={modes:{regular:{sample:[{placement:true,count:2,name:'测试任务'}]}}};
      const ledger=createLedger(async()=>null);
      ledger.draw(box,context);
      const shown=box.querySelectorAll('tbody tr').length===3 && box.querySelectorAll('circle').length===3 &&
        box.querySelectorAll('td.ledger-soon').length===3 && box.querySelector('[data-estimate]').textContent.includes('₽');
      const hiddenByDefault=!box.querySelector('[data-season-uses]') && !box.textContent.includes('测试接头');
      context.libraryLegacyRecipes=true;
      ledger.draw(box,context);
      const seasonal=hiddenByDefault && box.querySelector('[data-season-offers]').textContent.includes('+25.0%') &&
        box.querySelector('[data-season-uses]').textContent.includes('2 → 1') &&
        box.textContent.includes('测试接头') && box.textContent.includes('S2 快照未收录');
      const demand=['升级须战局中找到','仪式圈 Lv.1 ×3','测试任务（放置） ×2','同种物品 ×5'].every(x=>box.textContent.includes(x));
      const currency=box.querySelector('[data-ledger=currency]');
      currency.value='EUR';
      currency.dispatchEvent(new Event('change',{bubbles:true}));
      const isolated=box.querySelector('[data-estimate]').textContent==='—' &&
        !box.querySelector('[data-season-offers]').textContent.includes('+25.0%');
      ledger.draw(box,{...context,mode:'pve',modeLabel:'PVE'});
      return {shown,seasonal,demand,isolated,switched:!box.querySelector('tbody tr')&&!box.querySelector('circle')};
    })()`);
    report.check('合成成交展示到期提示、走势与估值', result.shown);
    report.check('S1 配方默认隐藏，开启参考后列出跨季挂单、用途和未收录提示', result.seasonal);
    report.check('升级带勾、任务放置和仪式圈可选材料分列', result.demand);
    report.check('切币种不混入卢布估值', result.isolated);
    report.check('模式错配不显示旧成交', result.switched);
  } catch (err) {
    report.check('资料库核验脚本执行', false, err.message);
  } finally { report.finish(); }
})();
