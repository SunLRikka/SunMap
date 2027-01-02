'use strict';
const { makeProfile, createReport } = require('./lib/suite');
const { evaluate, waitFor, waitForTarget, sleep } = require('./lib/cdp');
const { launchReady } = require('./lib/spawn-electron');
const { nextFreePort } = require('./verify-all');

async function verifyRefresh() {
  const el = selector => document.querySelector(selector);
  const { invalidatePriceDumps } = await import('app://renderer/library.js');
  const { refreshListPage, preserveReport } = await import('app://renderer/common/library-refresh.js');
  const row = el('tr.selected'), table = el('table.lib-table'), tools = el('.list-tools');
  const wrap = el('.table-wrap'), body = el('.detail-body'), price = el('[data-fee-price]');
  const fee = el('.market-fee'), detail = el('[data-price-item]'), id = detail.dataset.priceItem;
  fee.open = true;
  price.value = '246813';
  price.dispatchEvent(new Event('input',{bubbles:true}));
  price.focus({preventScroll:true});
  // 让隔离窗口确定收到一次同值配置，覆盖刚开页与后台广播撞在一起时的焦点丢失。
  await api.setConfig({priceReasons:false});
  await new Promise(resolve=>setTimeout(resolve,200));
  wrap.scrollTop = 167;
  body.scrollTop = 93;
  const top = wrap.scrollTop, detailTop = body.scrollTop;
  const before = { row:row.textContent, facts:el('.market-facts').textContent, page:el('.page-info').textContent };
  const stable = () => table === el('table.lib-table') && tools === el('.list-tools') && wrap === el('.table-wrap') &&
    body === el('.detail-body') && row === el('tr.selected') && price === el('[data-fee-price]') && detail === el('[data-price-item]');
  const draft = () => document.activeElement === price && price.value === '246813' && fee.open &&
    top === wrap.scrollTop && detailTop === body.scrollTop && el('.page-info').textContent === before.page;
  const original = window.fetch;
  let started, resume;
  const pending = new Promise(resolve=>{ started = resolve; });
  const wait = new Promise(resolve=>{ resume = resolve; });
  const result = {};
  try {
    await invalidatePriceDumps();
    result.same = stable() && draft();
    // 只改隔离渲染进程中的返回对象。真实数据文件、主进程报价及用户配置均保持原样。
    window.fetch = async (...args)=>{
      const response = await original(...args);
      if (args[0] !== 'app://data/economy-dump.json') return response;
      const data = await response.json();
      const record = data.items.find(it=>it.id===id).p.pve;
      record.offers += 7;
      const at = Date.parse(record.scan);
      record.scanHistory = [[at-72*3600000,87001,record.base],[at-2*3600000,96002,record.base]];
      started();
      await wait;
      return {ok:true,json:async()=>data};
    };
    const changed = invalidatePriceDumps();
    await pending;
    result.loading = stable() && draft() && row.textContent === before.row;
    resume();
    await changed;
    result.cells = row.textContent !== before.row && el('.market-facts').textContent !== before.facts;
    result.nodes = stable();
    result.draft = draft() && top > 0 && detailTop > 0;
    result.position = [top,wrap.scrollTop,detailTop,body.scrollTop];
    const week = el('[data-chart="168"]'), day = el('[data-chart="24"]');
    result.history = !week.hidden && day.hidden && week.textContent.includes('87,001') &&
      day.textContent.includes('96,002') && !day.textContent.includes('87,001') && !week.querySelector('.price-guide');
    const svg = week.querySelector('svg');
    await invalidatePriceDumps();
    result.plot = svg && svg===week.querySelector('svg');
    // 固定样本使不同报价快照都能验到排序换位和配方增减。
    const test = document.createElement('div');
    const renderRows = names => '<div class="table-wrap"><table><tbody>' +
      names.map((name,i)=>'<tr data-idx="'+i+'"><td>'+name+'</td></tr>').join('') + '</tbody></table></div>';
    test.innerHTML = renderRows(['A','B','C']);
    const originalRow = test.querySelector('tr');
    refreshListPage(test,{ids:['A','B','C']},renderRows(['B','D','A']),['B','D','A']);
    result.move = test.textContent==='BDA' && test.querySelectorAll('tr')[2]===originalRow && originalRow.dataset.idx==='2';
    const trial = '<details class="price-reason"><select data-recipe-route><option>配方甲</option><option>配方乙</option></select>' +
      '<input data-recipe-price value="300"><input data-recipe-market value="250"></details>';
    test.innerHTML = trial;
    test.querySelector('details').open = true;
    test.querySelector('select').selectedIndex = 1;
    test.querySelector('[data-recipe-price]').value = '444';
    const restore = preserveReport(test,[{price:300},{marketPrice:250}]);
    test.innerHTML = trial.replace('<option>配方甲</option>','').replace('250','270');
    restore();
    result.trial = test.querySelector('details').open && test.querySelector('[data-recipe-price]').value==='444' &&
      test.querySelector('[data-recipe-market]').value==='270' && test.querySelector('select').selectedIndex===0;
  } finally {
    resume();
    window.fetch = original;
  }
  return result;
}

async function run() {
  const port = await nextFreePort(Number(process.argv.find(a=>a.startsWith('--port='))?.split('=')[1]) || 19565);
  const report = createReport('资料库价格刷新');
  const profile = makeProfile('sunmap-refresh-', { gameInputSetupDone:true, gameImeGuard:false, autoUpdateCheck:false,
    autoShowMap:false, goonAlert:false, minimizeToTray:false, carryReminder:false,
    libraryWideDetail:false, priceReasons:false });
  let app;
  try {
    const started = await launchReady({ port, userData:profile.userData, logFile:profile.path('electron.log'),
      args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'],
      match:t => t.url==='app://renderer/map.html' });
    app = started.app;
    const item = require('../data/economy-dump.json').items.find(it=>it.name.includes('M4A1') && it.p?.pve?.offers>0 && !it.types.includes('noFlea'));
    await evaluate(started.target.webSocketDebuggerUrl, 'api.openLibrary(' + JSON.stringify({ tab:'items', id:item.id, mode:'pve' }) + ')');
    const target = await waitForTarget(port,t=>t.url==='app://renderer/library.html',15000);
    const lib = code=>evaluate(target.webSocketDebuggerUrl,code,30000);
    if (!await waitFor(()=>lib(`!!document.querySelector('tr.selected') &&
      !!document.querySelector('#detail [data-price-item="${item.id}"][data-mode="pve"]') &&
      !!document.querySelector('#detail .market-fee [data-fee-price]')`),18000)) throw Error('等待报价超时');
    const results = await lib('('+verifyRefresh.toString()+')()');
    for (const [key,title] of Object.entries({same:'无变化保留列表和详情节点', loading:'等待读取时仍显示上轮报价',
      cells:'变化的挂单数同步更新到表格和详情', nodes:'变价后保留选中行及操作控件', draft:'保留挂价输入、焦点、页码、展开和双侧滚动位置',
      history:'7 天与 24 小时只画时段内的扫描，关闭说明仍有走势', plot:'相同行情不重建图表节点',
      move:'列表换位时只增删必要的行', trial:'配方换位后保留试算输入，未手改的产物报价更新'})) {
      report.check(title, results[key], results[key] ? '' : JSON.stringify(results));
    }
    const selected = h=>lib('!!document.querySelector(\'[data-period="'+h+'"][aria-pressed="true"]\') && !document.querySelector(\'[data-chart="'+h+'"]\').hidden');
    await lib('api.setConfig({libraryWeekChart:false,priceReasons:true})');
    report.check('切换默认周期即时显示 24 小时',await waitFor(()=>selected(24)));
    report.check('打开价格说明后两个周期均显示稳定估值虚线',await waitFor(()=>lib(`
      [...document.querySelectorAll('[data-chart] path.price-guide')].filter(line=>{
        const style=getComputedStyle(line);
        return style.strokeDasharray!=='none' && style.stroke!==getComputedStyle(line.closest('svg')).color;
      }).length===2`),15000));
    await lib('document.querySelector(\'[data-period="168"]\').click()');
    report.check('手动切回周图',await selected(168));
    await lib('api.setConfig({libraryWeekChart:true,priceReasons:false})');
    report.check('关闭说明时清除估值线并保留扫描',await waitFor(()=>lib(`
      !document.querySelector('[data-chart] .price-guide') && !!document.querySelector('[data-chart="168"] .price-current')`)));
  } catch (e) {
    report.check('隔离验收',false,e.message);
    console.error(profile.read('electron.log').slice(-1000));
  } finally {
    if (app?.alive) { app.kill(); await sleep(1200); }
    profile.cleanup();
    report.finish();
  }
}
run().catch(error=>{ console.error(error); process.exitCode=1; });
