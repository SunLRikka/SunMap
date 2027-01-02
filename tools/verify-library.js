#!/usr/bin/env node
/**
 * 资料库窗口验收（v2.5）：真开一个窗口，真点每一个页签。
 *
 * 覆盖的回归点：
 *   1) 主窗口顶栏能打开资料库（走 `api.openLibrary`，不是新窗口里的假路由）
 *   2) 10 个页签都在，且**每一个**都能渲染出内容（不是白屏、不是只有表头）
 *   3) 物品页数据真的加载了（表格行数 > 0），搜索能过滤，模式（PVP / PVE / PVPS）切换会改价格
 *      —— PVPS = PVP 赛季，独立跳蚤市场，切过去价格必须变（和常规 PVP 一样就说明抓错了）
 *   4) 页面上不出现明显坏值（undefined / NaN / null ₽ / [object Object]）
 *   5) 顺手留一张截图给人工看：test-artifacts/verify-library.png
 *
 * 用法:
 *   npx electron . --remote-debugging-port=9222 --no-sandbox --disable-gpu
 *   node tools/verify-library.js [--port=9222] [--boss-only]
 */
const path = require('path');
const { sleep, targets, evaluate, waitFor, waitForTarget, screenshot } = require('./lib/cdp');
const { createReport } = require('./lib/suite');

const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}`));
  return a && a.includes('=') ? a.split('=')[1] : d;
};
const PORT = Number(arg('port', 9222));
const ART = path.join(__dirname, '..', 'test-artifacts');

const TABS = `[...document.querySelectorAll('#tabs [data-tab]')].map(e => e.textContent.trim())`;
const ROWS = `document.querySelectorAll('table tbody tr').length`;
const BAD = `(function(){const t=document.body.innerText||'';const hits=[];for(const p of ['undefined','NaN','[object Object]','null ₽','Infinity']) if(t.includes(p)) hits.push(p);return hits;})()`;

/** 按可见文字点一个元素（找不到就返回 false） */
const clickByText = (text) => `(function(){
  const want = ${JSON.stringify(text)};
  const els = [...document.querySelectorAll('button,a,[role="tab"],li,div')];
  const hit = els.find(e => (e.textContent || '').trim() === want)
    || els.find(e => (e.textContent || '').trim().startsWith(want) && e.children.length <= 3);
  if (!hit) return false;
  hit.click();
  return true;
})()`;

async function verifyBosses(ws, rep) {
  await evaluate(ws, 'document.querySelector("#tabs [data-tab=boss]").click()');
  const ready = await waitFor(() => evaluate(ws, 'document.querySelectorAll("#list-host [data-boss]").length'), 12000);
  rep.check('BOSS 列表可用', !!ready);
  if (!ready) return;
  const inspected = await evaluate(ws, `(async () => {
    const rows = [...document.querySelectorAll('#list-host [data-boss]')], bad = [];
    const panel = document.querySelector('#detail');
    for (const row of rows) {
      row.click();
      const hero = panel.querySelector('.boss-hero');
      const first = panel.querySelector('[data-act=item-detail] img');
      if (!hero || !first || !panel.textContent.includes('总生命值') ||
          !panel.querySelector('[data-url*=eftarkov]') || !panel.querySelector('[data-url*=fandom]') ||
          (hero.dataset.fallback || hero.src) !== row.closest('tr').querySelector('img')?.src) {
        bad.push(row.dataset.boss + '/详情'); continue;
      }
      first.loading = 'eager';
      try { await Promise.all([hero.decode(), first.decode()]); }
      catch { bad.push(row.dataset.boss + '/图片'); }
      if (hero.dataset.fallback && Math.min(hero.naturalWidth, hero.naturalHeight) < 600) bad.push(row.dataset.boss + '/原图');
      if (first.src.includes('placeholder') || hero.src.includes('placeholder')) bad.push(row.dataset.boss + '/占位图');
    }
    const killa = document.querySelector('[data-boss=bossKilla]');
    killa?.click();
    const image = panel.querySelector('.boss-hero');
    const cfg = (await window.api.getState()).config;
    const cos = cfg.mascotBossUnlocked && cfg.mascotBoss && !cfg.mascotPaused;
    const expected = cos ? '/boss-portraits/cos_killa.webp' : '/boss-portraits/bossKilla.webp';
    const hero = image?.src;
    await image?.decode();
    image?.click();
    const zoom = document.querySelector('#shot-viewer[open] #shot-viewer-img')?.src === hero;
    document.querySelector('#shot-viewer-close')?.click();
    let fallback = true;
    if (cos) {
      image.dispatchEvent(new Event('error'));
      await image.decode();
      fallback = image.src.endsWith('/icons/cos_killa.png') && image.naturalWidth === 160;
    }
    return { count:rows.length, bad, hero, zoom, fallback, costume:!!cos, matched:!!hero?.endsWith(expected),
      ammo:!!panel.querySelector('.boss-rounds button[data-act=item-detail] img') };
  })()`, 30000);
  rep.check('所有 Boss 资料、头像和首件装备加载成功', inspected?.count === ready && !inspected.bad.length, JSON.stringify(inspected));
  rep.check('BOSS 详情立绘跟随当前换装状态', inspected?.matched, inspected?.hero);
  rep.check('BOSS 立绘放大读取详情原图，换装缺图可回退', inspected?.zoom && inspected?.fallback);
  rep.check('枪械下方的弹药有图且可点击', inspected?.ammo);
  const item = await evaluate(ws, `(() => {
    const target = document.querySelector('#detail .boss-rounds [data-act=item-detail]');
    target?.click();
    return target?.dataset.id;
  })()`);
  rep.check('弹药跳至对应物品详情', !!item && !!await waitFor(() => evaluate(ws,
    'document.querySelector("#detail [data-inspect-item]")?.dataset.inspectItem === ' + JSON.stringify(item)), 10000));
}

(async () => {
  const rep = createReport('资料库窗口');

  const list = await targets(PORT).catch(() => []);
  const mapT = list.find((t) => /map\.html/.test(t.url));
  rep.check('主窗口在（先 npm start 或 npx electron .）', !!mapT);
  if (!mapT) { rep.summary(); process.exitCode = 1; return; }

  // 打开资料库
  await evaluate(mapT.webSocketDebuggerUrl, `window.api.openLibrary({})`).catch(() => {});
  const libT = await waitForTarget(PORT, (t) => /library\.html/.test(t.url), 20000);
  rep.check('资料库窗口打开', !!libT, libT ? libT.url : '20s 内没等到 library.html');
  if (!libT) { rep.summary(); process.exitCode = 1; return; }
  const ws = libT.webSocketDebuggerUrl;

  // 数据加载（8MB JSON，给足时间）
  const rows = await waitFor(async () => {
    const n = await evaluate(ws, ROWS).catch(() => 0);
    return Number(n) > 0 ? Number(n) : 0;
  }, 30000);
  rep.check('物品页表格有数据', rows > 0, `${rows} 行`);
  if (process.argv.includes('--boss-only')) {
    await verifyBosses(ws, rep);
    rep.summary();
    process.exitCode = rep.failed.length ? 1 : 0;
    return;
  }

  const tabs = await evaluate(ws, TABS).catch(() => []);
  const wants = ['物品', '弹药', '防具', '钥匙', '收集', '藏身处', '仪式圈', '制作', '交换', '倒卖', '跳蚤账本', '角色状态', '技能', '特质', 'BOSS', 'BTR', '来源'];
  const missing = wants.filter(w => !tabs.includes(w));
  rep.check(`${wants.length} 个页签都在`, !missing.length && tabs.length === wants.length,
    missing.length ? '缺少: ' + missing.join(',') : tabs.join('/'));

  const hint = await evaluate(ws, `(async()=>{
    const parent=document.createElement('div'), label=document.createElement('span');
    parent.title='外层提示';label.dataset.itemCopy='示例';parent.append(label);document.body.append(parent);
    try {
      label.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));
      if(label.getAttribute('title')!=='' || parent.title!=='外层提示')return false;
      label.title='更新后';await Promise.resolve();
      if(label.getAttribute('title')!=='')return false;
      label.dispatchEvent(new PointerEvent('pointerout',{bubbles:true}));
      return label.title==='更新后';
    } finally {parent.remove();}
  })()`);
  rep.check('自绘提示阻断继承并保留最新标题',hint);
  const bad = await evaluate(ws, BAD).catch(() => []);
  rep.check('页面无坏值', Array.isArray(bad) && bad.length === 0, (bad || []).join(','));

  // 模式切换：PVP/PVE 价格必须不同
  const priceOf = `(function(){
    const tr = document.querySelector('table tbody tr');
    if (!tr) return null;
    const t = tr.innerText || '';
    const m = t.match(/[0-9][0-9,]{2,}/g);
    return m ? m.join(',') : null;
  })()`;
  const before = await evaluate(ws, priceOf).catch(() => null);
  const switched = await evaluate(ws, clickByText('PVP')).catch(() => false);
  await sleep(600);
  let afterPvp = await evaluate(ws, priceOf).catch(() => null);
  if (switched && afterPvp === before) {
    await evaluate(ws, clickByText('PVE')).catch(() => {});
    await sleep(600);
    afterPvp = await evaluate(ws, priceOf).catch(() => null);
  }
  rep.check('模式切换按钮存在', !!switched);
  rep.check('切换模式后价格会变', !!before && !!afterPvp && before !== afterPvp, `${before} -> ${afterPvp}`);

  // PVPS = PVP 赛季（用户 2026-11-11："给地图软件加上 PVP season 的分类，就叫 PVPS"）。
  // 赛季角色是独立跳蚤市场，价格必须和常规 PVP 不一样 —— 一样就说明抓的还是 regular。
  const pvpsClicked = await evaluate(ws, clickByText('PVPS')).catch(() => false);
  await sleep(600);
  const afterPvps = await evaluate(ws, priceOf).catch(() => null);
  rep.check('PVPS（PVP 赛季）按钮存在', !!pvpsClicked);
  const note = await evaluate(ws, "document.querySelector('#season-market:not([hidden])')?.textContent || ''");
  rep.check('PVPS 明示全局任务、欧元结算与卢布估值', /全局任务.*欧元.*卢布/.test(note));
  rep.check('切到 PVPS 价格会变（不是常规 PVP 的副本）', !!afterPvps && afterPvps !== before, `${before} -> ${afterPvps}`);
  await evaluate(ws, clickByText('PVP')).catch(() => {}); // 复位，别影响后面的用例
  await sleep(300);

  // 搜索过滤
  // 经济数据（8.5MB）：给"买不到不显示数量"和"检测出什么就搜什么"两处取真实样本用。
  // 必须在下面所有用到它的检查之前声明（const 有 TDZ，挪到后面会 ReferenceError）。
  const dump = require(path.join(__dirname, '..', 'data', 'economy-dump.json'));
  const setQuery = (q) => `(function(){
    const el = document.querySelector('input[type="search"]') || document.querySelector('input[type="text"]') || document.querySelector('input');
    if (!el) return false;
    el.value = ${JSON.stringify(q)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`;
  const beforeRows = await evaluate(ws, ROWS).catch(() => 0);
  const typed = await evaluate(ws, setQuery('急救')).catch(() => false);
  await sleep(700);
  const afterRows = await evaluate(ws, ROWS).catch(() => 0);
  rep.check('搜索框存在', !!typed);
  rep.check('搜索能过滤（行数变少且 > 0）', afterRows > 0 && afterRows < beforeRows, `${beforeRows} -> ${afterRows}`);
  await evaluate(ws, setQuery('')).catch(() => {});
  await sleep(400);

  // 逐个页签点开：内容区必须有东西
  for (const w of wants) {
    const ok = await evaluate(ws, clickByText(w)).catch(() => false);
    // 「来源」页是版权说明 + 外链；「仪式圈」正常渲染也就是一句话汇总 + 一张小表。
    // 文案精简后这两个页签天然比别的短，单独放宽；其余页签仍要求真实数据量（不靠废话凑字数）。
    const minLen = w === '来源' ? 150 : (w === '仪式圈' ? 120 : 400);
    const readTab = `(function(){
      if (document.querySelector('#tabs .active')?.textContent.trim() !== ${JSON.stringify(w)}) return null;
      if (${w === '跳蚤账本'} && !document.querySelector('.ledger [data-ledger="item"] option')) return null;
      if (${w === '收集'} && !document.querySelector('.collect-summary')) return null;
      const t = document.body.innerText || '';
      return { len: t.length, rows: document.querySelectorAll('table tbody tr').length };
    })()`;
    // 数据是异步读的（app:// 协议 fetch + JSON 解析），固定 sleep 偶尔会量到"正在加载数据…"占位
    // —— 表现就是文字只有 90 来字、0 行（BTR 页就因此偶发红过一次）。改成轮询到够长为止，
    // 超时再取一次快照给断言看（真缺数据时仍然是红的，只是不再冤枉）。
    await waitFor(async () => {
      const i = await evaluate(ws, readTab).catch(() => null);
      return i && i.len > minLen ? i : null;
    }, w === '仪式圈' ? 8000 : 5000);
    const info = await evaluate(ws, readTab).catch(() => null);
    if (w === '收集') {
      rep.check('收集页展示三项进度、未完成筛选、截图识别和紧凑货币余额', await evaluate(ws, `(() => {
        const shot = document.querySelector('.collection-tools [data-act="collection-shot"][data-tab="stash"]');
        const box = document.querySelector('.collect-cash');
        const summary = box?.querySelector('summary');
        if (!shot || shot.disabled || !shot.textContent.includes('仓库截图识别') || !summary) return false;
        const wasOpen = box.open;
        try {
          if (!wasOpen) summary.click();
          return box.open && !!document.querySelector('#collect-unfinished') &&
            ['rub', 'usd', 'eur'].every(code => box.querySelector('input[name="' + code + '"]')?.offsetWidth > 0) &&
            document.querySelectorAll('.collect-summary strong').length === 3 &&
            [...document.querySelectorAll('.lib-table thead th')].map(th => th.textContent.trim().split(' ')[0]).join('/') ===
              '收集/物品/优先级/收集数量/藏身处/具体设施/任务/具体任务';
        } finally {
          if (box.open !== wasOpen) summary.click();
        }
      })()`));
    }
    if (w === '制作') {
      rep.check('制作页提供按模式收藏和只看收藏入口', await evaluate(ws, `(() => {
        const toggle = document.querySelector('[data-act="favorite-crafts-only"]');
        const favorite = document.querySelector('[data-act="favorite-craft"]');
        return !!toggle && !!favorite?.dataset.mode && !!favorite?.dataset.id && favorite.hasAttribute('aria-pressed');
      })()`));
    }
    if (w === '藏身处') {
      await evaluate(ws, "window.api.openLibrary({tab:'hideout', hideoutModule:'scav-case'})");
      const plan = await waitFor(() => evaluate(ws, `(() => {
        const first = document.querySelector('#detail .level-block');
        if (!first?.querySelector('[data-upgrade-plan]')) return false;
        const moon = [...first.querySelectorAll('.upgrade-item')].find(n => n.textContent.includes('私酒'));
        return first.querySelector('[data-act="open-unlock"]')?.textContent.includes('情报中心') &&
          moon?.parentNode.textContent.includes('需战局中找到') &&
          moon.parentNode.querySelector('[data-act=copy-name]')?.dataset.term.length >= 3;
      })()`), 5000);
      rep.check('Scav 宝箱按下一等级显示前置设施、带勾材料和复制入口', !!plan);
      if (plan) {
        await evaluate(ws, "document.querySelector('#detail [data-act=open-unlock]').click()");
        rep.check('点击前置设施查看对应的建造清单', !!await waitFor(() => evaluate(ws,
          "document.querySelector('#detail .detail-name')?.textContent.includes('情报中心')"), 5000));
      }
      rep.check('藏身处目标、缺口记忆、报价局部刷新及材料子窗保留原页',await evaluate(ws,`(async()=>{
        const el=s=>document.querySelector(s);
        const wait=async pred=>{for(let i=0;i<100;i++){if(pred())return true;await new Promise(r=>setTimeout(r,50))}return false};
        const picker=el('#detail [data-goal]');
        if(!picker || picker.options.length<2 || picker.selectedIndex!==0) return false;
        const last=picker.options.length-1;
        const only=el('#detail [data-act="hide-ready"]');
        if(!only.checked)only.click();
        picker.selectedIndex=last;
        picker.dispatchEvent(new Event('change',{bubbles:true}));
        if(!await wait(()=>el('#detail [data-goal]')?.selectedIndex===last && !el('#detail .goal-later')))return false;
        const row=el('#list-host tr[data-idx]'), thumb=el('.library-facilities img');
        const item=el('#detail .upgrade-item'), stage=el('#detail .level-block');
        if(!item || !row || !thumb || !stage || !el('#detail [data-act="hide-ready"]').checked) return false;
        item.click();
        if(!await wait(()=>el('dialog.material-preview[open] .detail-close')))return false;
        el('dialog.material-preview .detail-close').click();
        if(!await wait(()=>el('#detail .level-block')===stage))return false;
        const lib=await import('./library.js');
        await lib.invalidatePriceDumps();
        const retained=el('#list-host tr[data-idx]')===row && el('.library-facilities img')===thumb && el('#detail .level-block')===stage;
        el('#detail [data-act="hide-ready"]').click();
        el('.library-facilities [data-hideout]').click();
        const single=el('dialog.edit-facility[open]')?.querySelectorAll('[data-hideout]').length===1;
        el('dialog.edit-facility[open]')?.close();
        return retained && single;
      })()`));
      rep.check('圣诞树使用设施图标', !!await waitFor(() => evaluate(ws,
        'document.querySelector(".library-facilities [data-hideout=christmas-tree] img")?.naturalWidth === 42'), 5000));
    }
    if (w === 'BOSS') {
      await evaluate(ws, setQuery('Povodyr'));
      const hasRow = await waitFor(() => evaluate(ws, 'document.querySelectorAll("[data-boss]").length === 1 && !!document.querySelector("[data-boss=bossPovodyr]")'), 6000);
      rep.check('Povodyr 的资料库头像可加载', !!hasRow && !!await waitFor(() => evaluate(ws,
        'document.querySelector("img[src*=bossPovodyr],img[src*=cos_povodyr]")?.naturalWidth > 0'), 5000));
      if (hasRow) await evaluate(ws, 'document.querySelector("[data-boss=bossPovodyr]").click()');
      rep.check('Povodyr 的本体、护卫和幻影资料', !!hasRow && await evaluate(ws,
        '[990,665,700,"幻影","AP-20","中文 Wiki","英文 Wiki"].every(v=>document.querySelector("#detail")?.innerText.includes(v))' +
        ' && !!document.querySelector("#detail [data-url*=eftarkov]") && !!document.querySelector("#detail [data-url*=fandom]")'));
      await evaluate(ws, setQuery(''));
      await waitFor(() => evaluate(ws, 'document.querySelectorAll("[data-boss]").length > 1'), 5000);
      await verifyBosses(ws, rep);
    }
    if (w === '仪式圈') {
      rep.check('仪式圈分开说明普通献祭、特殊配方和 6 小时奖励限制', await evaluate(ws, `(() => {
        const rules = document.querySelector('.ritual-rules');
        if (!rules) return false;
        rules.querySelector('summary').click();
        const rewards = rules.querySelector('.ritual-rewards').textContent;
        return rules.open && rules.textContent.includes('66 项') && rules.textContent.includes('Labrys') &&
          ['直流变压器', 'GPS', 'LEDX'].every(label => rewards.includes(label));
      })()`));
      const ritual = await evaluate(ws, `(() => {
        const selector = 'input[aria-label="调整献祭阈值"]';
        const slider = document.querySelector(selector);
        slider.value = '1350001';
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        const buttons = document.querySelectorAll('[name="ritual-item-limit"]');
        buttons[1].click();
        const current = document.querySelector(selector);
        return { count: buttons.length, threshold: current.value, max: current.max,
          selected: document.querySelector('[name="ritual-item-limit"]:checked').value };
      })()`);
      rep.check('仪式圈拖动阈值后切换件数仍保持数值', ritual.count === 5 && ritual.threshold === '1350001'
        && ritual.max === '2000000' && ritual.selected === '2', JSON.stringify(ritual));
    }
    const good = ok && info && info.len > minLen;
    rep.check(`页签「${w}」有内容`, good, info ? `文字 ${info.len} 字 / ${info.rows} 行` : '取不到内容');
  }

  // ---------------------------------------------------------------- 钥匙详情的信息顺序
  // 用户原话（2026-11-11）："资料库「钥匙」界面下的钥匙，先显示获取方式，再显示用途，
  // 再显示商人需求，最后是价格"。这里按渲染出来的 <h4> 顺序验，不看源码。
  const keysTab = await evaluate(ws, clickByText('钥匙')).catch(() => false);
  await sleep(900);
  const opened = await evaluate(ws, `(function(){
    const tr = document.querySelector('table tbody tr[data-idx]');
    if (!tr) return false;
    tr.click();
    return true;
  })()`).catch(() => false);
  const heads = await waitFor(async () => {
    const h = await evaluate(ws,
      `[...document.querySelectorAll('#detail .detail-body h4,#item-supply>summary')].map(function (e) { return (e.textContent || '').trim(); })`,
    ).catch(() => null);
    // 价格先画出来，获取和任务要等 keyInfo 返回。
    return h?.some(title => title.startsWith('开锁位置')) ? h : null;
  }, 8000, 300);
  rep.check('钥匙页能点开详情（详情里有小标题）', !!keysTab && !!opened && !!heads,
    heads ? heads.join(' → ') : '没等到 #detail 里的 h4');
  const iGet = (heads || []).findIndex((h) => h.startsWith('获取渠道'));
  const iUse = (heads || []).findIndex((h) => h.startsWith('开锁位置'));
  // 首行随快照变化。单纯开门的钥匙只有「任务开锁」，上交或设施所需的钥匙另列「商人需求」。
  const keyData = await evaluate(ws, `(async () => {
    const id = document.querySelector('#detail [data-key-id]').dataset.keyId;
    const mode = document.querySelector('#mode-switch .active').dataset.mode;
    const info = await window.api.keyInfo(id, mode);
    const links = [...document.querySelectorAll('#key-extra [data-key-doors] [data-act="map-detail"][data-kind="task"]')];
    const counts = new Map(info.spawns.map(g => [g.mapId, g.points.length]));
    for (const loc of info.spawnLocations) if (!counts.has(loc.mapId)) counts.set(loc.mapId, loc.count || 1);
    return {
      spawn: [...counts.values()].reduce((a, b) => a + b, 0),
      tasks: info.doors.length,
      linksMatch: links.length === info.doors.length && info.doors.every(task =>
        links.some(link => link.dataset.id === task.questId && link.textContent.includes(task.name) &&
          (!task.traderId || link.closest('tr').querySelector('.collect-trader img')?.src))),
      needs: info.tasks.length + info.hideout.length,
    };
  })()`);
  const iDoors = (heads || []).indexOf('任务开锁');
  const iNeed = (heads || []).indexOf('商人需求');
  const showNeed = keyData.needs > 0 || !keyData.tasks;
  rep.check('钥匙详情先列获取和使用位置，再按实际需求显示任务开锁链接和商人需求',
    iGet >= 0 && iUse > iGet && keyData.linksMatch && (keyData.tasks ? iDoors > iUse : iDoors < 0) &&
      (showNeed ? iNeed > Math.max(iDoors, iUse) : iNeed < 0), heads?.join(' → '));
  const iFlea = (heads || []).findIndex((h) => h.startsWith('跳蚤市场'));
  const iSell = (heads || []).findIndex((h) => h.startsWith('各商人收购价'));
  rep.check('跳蚤市场和商人收购价排在钥匙用途之后',
    iFlea > Math.max(iNeed, iDoors, iUse) && iSell > iFlea, `跳蚤 ${iFlea} / 收购 ${iSell}`);
  rep.check('跳蚤市场使用游戏菜单图标', await evaluate(ws, `(async()=>{
    const h=document.querySelector('#detail h4.flea-label');
    const icon=new Image();icon.src='app://data/profile-icons/flea.webp';await icon.decode();
    return h && getComputedStyle(h,'::before').backgroundImage.includes(icon.src) && icon.naturalWidth===28;
  })()`));
  const { spawn } = keyData;
  const fixed = heads?.find(h => h.startsWith('固定位置刷新'));
  rep.check('钥匙固定刷新点数与地图数据相符', spawn > 0 ? fixed === '固定位置刷新（' + spawn + ' 处）' : !fixed,
    JSON.stringify({ spawn, fixed }));

  // 钥匙详情的「打开中文 Wiki」（用户："也加一个打开中午wiki的按钮" = 中文 wiki）。
  // 物品详情一直有，钥匙漏了；这里验它真在、真指向当前这把钥匙的 /item/<id>。
  const keyWiki = await evaluate(ws, `(function(){
    const b = document.querySelector('#detail [data-act="open-url"]');
    if (!b) return { missing: true };
    const id = document.querySelector('#detail [data-key-id]')?.dataset.keyId || '';
    return { text: (b.textContent || '').trim(), url: b.getAttribute('data-url') || '', id: id.trim() };
  })()`).catch(() => null);
  rep.check('钥匙详情有「中文 Wiki」按钮，且指向这把钥匙的 /item/<id>',
    !!keyWiki && !keyWiki.missing && keyWiki.text === '中文 Wiki'
      && !!keyWiki.id && keyWiki.url === 'https://www.eftarkov.com/item/' + keyWiki.id,
    keyWiki ? `${keyWiki.text} -> ${keyWiki.url}` : '取不到');

  // ---------------------------------------------------------------- 钥匙只在「钥匙」页
  // 用户原话（2026-11-11）："钥匙信息窗口的「在资料库打开」，ocr查询钥匙，应该直接跳到
  // 资料库的「钥匙」那一部分，顺便，把所有钥匙类物品全部从「物品」移除，只留在「钥匙」"。
  // 拿当前选中的这把钥匙当样本（名字 + id 都从详情里读，不写死数据）。
  const keySample = await evaluate(ws, `(function(){
    const name = (document.querySelector('#detail .detail-name') || {}).textContent || '';
    const id = document.querySelector('#detail [data-key-id]')?.dataset.keyId || '';
    return { name: name.trim(), id: id.trim() };
  })()`).catch(() => null);
  rep.check('拿到一把钥匙的名字和 id（下面三件事都拿它当样本）',
    !!(keySample && keySample.name && keySample.id), JSON.stringify(keySample));

  if (keySample && keySample.name) {
    // 1) 物品分类树与钥匙专页都能查到同一把钥匙
    await evaluate(ws, clickByText('物品')).catch(() => {});
    await sleep(700);
    await evaluate(ws, setQuery(keySample.name)).catch(() => {});
    const readItems = `(function(){
      return { rows: document.querySelectorAll('table tbody tr[data-idx]').length,
               empty: ((document.querySelector('table tbody tr.empty-row') || {}).innerText || '').trim(),
               text: (document.body.innerText || '') };
    })()`;
    await waitFor(async () => {
      const s = await evaluate(ws, readItems).catch(() => null);
      return !!s && s.rows > 0 && s.text.includes(keySample.name);
    }, 8000);
    const itemsHit = await evaluate(ws, readItems).catch(() => null);
    rep.check('物品页的手册分类中能搜到这把钥匙', itemsHit?.rows > 0 && itemsHit.text.includes(keySample.name),
      itemsHit ? itemsHit.rows + ' 行' : '取不到');

    // 2) 钥匙页搜同一个名字 -> 至少 1 行（搜索词还留着，正好一起验了）
    await evaluate(ws, clickByText('钥匙')).catch(() => {});
    await sleep(900);
    const keysHit = await evaluate(ws, `(function(){
      const rows = [...document.querySelectorAll('table tbody tr[data-idx]')];
      return { rows: rows.length, first: rows.length ? (rows[0].innerText || '').split('\\n')[0].trim() : '' };
    })()`).catch(() => null);
    rep.check('「钥匙」页搜同一个名字 -> 至少 1 行（钥匙只留在这儿）',
      !!keysHit && keysHit.rows >= 1, keysHit ? `${keysHit.rows} 行，第一条：${keysHit.first}` : '取不到');

    // 3) 走 OCR 那条路：openLibrary({ tab:'keys', id }) -> 落到钥匙页并选中这一把，
    //    且搜索框被清空（上一轮的搜索词会把目标行过滤掉，看着像跳错了页）
    if (keySample.id) {
      await evaluate(ws, `window.api.openLibrary({ tab: 'keys', id: ${JSON.stringify(keySample.id)} })`).catch(() => {});
      await sleep(1300);
      const landed = await evaluate(ws, `(function(){
        const active = document.querySelector('#tabs button.tab.active');
        const name = (document.querySelector('#detail .detail-name') || {}).textContent || '';
        const q = document.getElementById('q');
        return { tab: active ? active.textContent.trim() : '', name: name.trim(), q: q ? q.value : '' };
      })()`).catch(() => null);
      rep.check('openLibrary({tab:"keys", id}) -> 落到「钥匙」页并选中这一把',
        !!landed && landed.tab.indexOf('钥匙') >= 0 && landed.name === keySample.name,
        JSON.stringify(landed));
      rep.check('跳转时把搜索框清空（不然目标行会被上一轮的搜索词过滤掉）',
        !!landed && landed.q === '', landed ? JSON.stringify(landed.q) : '取不到');

      // 3b) 带搜索词的那种 —— OCR 浮窗点「搜」走的就是这条（q 原样进搜索框）：
      //     用户原话"点击搜按钮之后没有把检测出的字扔进钥匙里面搜索"，
      //     所以除了落到钥匙页、选中这一把，搜索框里也得有字、列表要跟着筛。
      //     注意这里传的 q 就是 keySample.name（"检测出的字恰好等于钥匙名"那种情况），
      //     真正的规则见 3c：q 永远等于**检测出的字**，不是物品全名。
      await evaluate(ws, `window.api.openLibrary({ tab: 'keys', id: ${JSON.stringify(keySample.id)}, q: ${JSON.stringify(keySample.name)} })`).catch(() => {});
      await sleep(1300);
      const landedQ = await evaluate(ws, `(function(){
        const active = document.querySelector('#tabs button.tab.active');
        const name = (document.querySelector('#detail .detail-name') || {}).textContent || '';
        const q = document.getElementById('q');
        return { tab: active ? active.textContent.trim() : '', name: name.trim(),
                 q: q ? q.value : '', rows: document.querySelectorAll('table tbody tr[data-idx]').length };
      })()`).catch(() => null);
      rep.check('带搜索词跳转（OCR 浮窗那条路）：搜索框里是这把钥匙的名字，列表筛出它',
        !!landedQ && landedQ.tab.indexOf('钥匙') >= 0 && landedQ.q === keySample.name
          && landedQ.rows >= 1 && landedQ.name === keySample.name,
        JSON.stringify(landedQ));

      // 3c) 用户报的那个场景（2026-11-11）："检测出是什么字就搜索什么 —— 检测海关 Tarcone
      //     主管办公室钥匙后半段，办公室钥匙，应该只搜索办公室钥匙"。
      //     OCR 只截到「办公室钥匙」时，认出来的第一件是 17 把里排第一的 Tarcone 那把；
      //     点「搜」**搜索框必须是「办公室钥匙」**（列表筛出多把），同时仍选中认到的那把。
      //     之前填的是物品全名 —— 列表只剩一行，等于替用户挑了物品。
      const tarcone = (dump.keys || []).find((k) => /Tarcone/.test(k.name));
      if (tarcone) {
        await evaluate(ws, `window.api.openLibrary({ tab: 'keys', id: ${JSON.stringify(tarcone.id)}, q: '办公室钥匙' })`).catch(() => {});
        await sleep(1300);
        const byWord = await evaluate(ws, `(function(){
          const q = document.getElementById('q');
          const name = (document.querySelector('#detail .detail-name') || {}).textContent || '';
          return { q: q ? q.value : '', name: name.trim(),
                   rows: document.querySelectorAll('table tbody tr[data-idx]').length };
        })()`).catch(() => null);
        rep.check('搜「办公室钥匙」：搜索框就是检测出的这几个字，列表筛出多把（不是只剩认到的那一把）',
          !!byWord && byWord.q === '办公室钥匙' && byWord.rows > 1, JSON.stringify(byWord));
        rep.check('同时仍选中认到的那把（海关 Tarcone 主管办公室钥匙）',
          !!byWord && byWord.name === tarcone.name,
          byWord ? `${byWord.name}（期望 ${tarcone.name}）` : '取不到');
      }
    }
  }

  // 即使首行只有开门用途，也要用实际存在上交需求的钥匙验「商人需求」表及任务名称。
  const requirements = require('../data/requirements-dump.json').modes.regular;
  const keyIds = dump.keys.filter(key => requirements[key.id]?.length).map(key => key.id);
  const handIn = await evaluate(ws, `(async () => {
    for (const id of ${JSON.stringify(keyIds)}) {
      const info = await window.api.keyInfo(id, 'regular');
      const task = info?.tasks.find(t => t.questId && t.traderId);
      if (task) {
        await window.api.openLibrary({ tab: 'keys', id, mode: 'regular' });
        return { id, task };
      }
    }
  })()`);
  rep.check('有上交任务的钥匙显示商人需求表，任务名与主进程一致', !!handIn && !!await waitFor(() => evaluate(ws, `(() => {
    if (document.querySelector('#detail [data-key-id]')?.dataset.keyId !== ${JSON.stringify(handIn.id)}) return false;
    const sections = [...document.querySelectorAll('#detail .detail-body h4')];
    const need = sections.findIndex(h => h.textContent === '商人需求');
    const use = sections.findIndex(h => h.textContent.startsWith('开锁位置'));
    const flea = sections.findIndex(h => h.textContent.startsWith('跳蚤市场'));
    const task = ${JSON.stringify(handIn.task)};
    const link = document.querySelector('[data-key-needs] [data-kind=task][data-id="' + task.questId + '"]');
    const trader = link?.closest('tr')?.querySelector('.collect-trader');
    return use >= 0 && need > use && flea > need && link?.textContent.includes(task.name) &&
      !!trader?.textContent.trim() && !!trader.querySelector('img')?.naturalWidth;
  })()`)));

  // ---- 在卖（跳蚤挂单数）：用户要求"能不能查询跳蚤内有几个在卖？放资料库里就好，
  //      不能买的不显示数量" —— 数据本来就有（p.<mode>.offers），这里验它真显示出来了。
  const readOffersCol = (limit) => `(function(){
    const ths = [...document.querySelectorAll('table thead th')];
    const idx = ths.findIndex(t => (t.textContent || '').trim().indexOf('在卖') === 0);
    if (idx < 0) return { idx: -1, header: ths.map(t => (t.textContent || '').trim()).join(' | ') };
    const rows = [...document.querySelectorAll('table tbody tr[data-idx]')].slice(0, ${limit || 20});
    const vals = rows.map(tr => ((tr.children[idx] || {}).innerText || '').trim());
    return {
      idx: idx, header: ths[idx].textContent.trim(), rows: rows.length,
      nums: vals.filter(v => /^[0-9,]+$/.test(v)).length,
      dashes: vals.filter(v => v === '—').length,
      sample: vals.slice(0, 6),
      title: ths[idx].getAttribute('title') || '',
    };
  })()`;

  await evaluate(ws, clickByText('物品')).catch(() => {});
  await sleep(500);
  await evaluate(ws, setQuery('')).catch(() => {});
  await waitFor(async () => (await evaluate(ws, ROWS).catch(() => 0)) > 10, 8000);
  const itemOffers = await evaluate(ws, readOffersCol(20)).catch(() => null);
  rep.check('物品页有「在卖」这一列（表头带悬停说明）',
    !!itemOffers && itemOffers.idx >= 0 && !!itemOffers.title,
    itemOffers ? (itemOffers.idx >= 0 ? itemOffers.title : itemOffers.header) : '取不到');
  rep.check('物品页「在卖」列里真有数字（不是一排破折号）',
    !!itemOffers && itemOffers.nums >= 10,
    itemOffers ? `前 ${itemOffers.rows} 行里 ${itemOffers.nums} 个数字 / ${itemOffers.dashes} 个破折号：${(itemOffers.sample || []).join(',')}` : '取不到');
  // 多了一列最容易挤坏版面，留一张给人工看（钥匙页那张在最后）
  if (process.env.TAKOV_VERIFY_NO_SCREENSHOTS !== '1') await screenshot(ws, path.join(ART, 'verify-library-items.png')).then(
    () => {},
    () => {},
  );

  // 行情解读请求晚于选行返回。等到当前物品的图和说明都到齐，再检查展开前后的内容。
  const drink = dump.items.find(item => item.short === '私酒');
  rep.check('物品页含私酒样本', !!drink);
  if (drink) {
    const art = 'item-art/' + drink.id + '.webp';
    const hasArt = require('node:fs').existsSync(path.join(__dirname, '..', 'data', art));
    const reasonsEnabled = await evaluate(ws, '(async () => (await window.api.getState()).config.priceReasons !== false)()');
    await evaluate(ws, setQuery(drink.id));
    const picked = await waitFor(() => evaluate(ws, `(() => {
      const row = document.querySelector('#list-host tr[data-idx]');
      if (row?.querySelector('.cell-sub')?.textContent !== '私酒') return false;
      row.click();
      return true;
    })()`));
    const info = picked && await waitFor(() => evaluate(ws, `(async () => {
      const row = document.querySelector('#list-host tr.selected .thumb');
      const big = document.querySelector('#detail .thumb.big');
      const slot = document.querySelector('#detail [data-price-item]');
      if (!row?.naturalWidth || !big?.naturalWidth || slot?.dataset.priceItem !== ${JSON.stringify(drink.id)}) return null;
      const reason = slot.querySelector('.price-reason');
      if (${reasonsEnabled} && !reason) return null;
      const summary = reason?.querySelector('summary');
      const closed = reason && !reason.open;
      summary?.click();
      reason?.querySelector('.price-sources > summary')?.click();
      const model = reason && await window.api.priceInsight({ mode:slot.dataset.mode, itemId:slot.dataset.priceItem });
      const report = model?.report;
      const entries = [...slot.querySelectorAll('.price-sources > .price-evidence > li')];
      const audit = reason?.querySelector('dialog.price-technical');
      const technicalHidden = audit && !audit.open && !/计算与 ID|数据来源与扫描记录/.test(reason.innerText);
      const idBlocks = [...(audit?.querySelectorAll('.price-evidence-ids') || [])];
      const sources = entries.length > 0 && entries.length === report?.evidence?.length && entries.every((el,i) => {
        const row = report.evidence[i];
        const ids = idBlocks[i];
        const taskIds = row.taskIds || [];
        const hasIds = [row.recipeId,row.itemId,...taskIds].filter(Boolean);
        return el.querySelector('b')?.textContent === row.title && (!row.detail || (row.kind ? ids : el)?.textContent.includes(row.detail)) &&
          (row.kind ? el.querySelectorAll('.price-material').length > 1 && !!el.querySelector('.price-material.product') :
            !row.status || el.querySelector('.price-evidence-status')?.textContent.includes(row.status)) &&
          hasIds.every(id => ids?.textContent.includes(id)) &&
          (!row.recipeId || !ids.open);
      });
      const recipeIndex = report?.evidence?.findIndex(row => row.recipeId);
      const ids = idBlocks[recipeIndex];
      const trial = reason?.querySelector('.price-recipe');
      trial?.closest('details')?.querySelector('summary')?.click();
      const selector = trial?.querySelector('[data-recipe-route]');
      const price = trial?.querySelector('[data-recipe-price]');
      const output = trial?.querySelector('[data-recipe-market]');
      if (selector && selector.options.length > 1) {
        selector.selectedIndex = 1;
        selector.dispatchEvent(new Event('change', {bubbles:true}));
        price.value = '35000';
        output.value = '280000';
        output.dispatchEvent(new Event('input', {bubbles:true}));
      }
      const visibleTrial = trial?.querySelector('[data-trial-card]:not([hidden])');
      const fits = slot.scrollWidth <= slot.clientWidth + 1;
      reason?.querySelector('[data-act=price-technical]')?.click();
      ids?.querySelector('summary')?.click();
      audit?.querySelector('.price-history > summary')?.click();
      const quote = report?.routes?.[1] && window.AquaFleaMarket.recipeValue(report.routes[1], 35000, 280000);
      const result = {
        images: row.width >= 44 && big.width >= 82 && row.src.endsWith(${JSON.stringify(hasArt ? art : drink.icon)}) &&
          big.src.endsWith(${JSON.stringify(hasArt ? art : drink.grid)}),
        reason: ${reasonsEnabled} ? closed && reason.open && technicalHidden && audit?.open && /THICC/i.test(audit.innerText) &&
          (report.stable ? summary?.innerText.includes(report.stable.mid.toLocaleString('zh-CN')+' ₽') &&
            /波动参考.*₽/s.test(summary.innerText) : /同类参考.*₽/.test(audit.innerText)) &&
          /商人回收.*₽.*首次追平/.test(reason.querySelector('.price-reason-vendor')?.innerText) &&
          /交换物挂价指数/.test(audit.innerText) && /Scav 宝箱每次可用私酒 ×1/.test(reason.innerText) &&
          /Scav宝箱.*×3.*战局中找到/.test(audit.innerText) : !reason,
        evidence: !${reasonsEnabled} || sources && ids?.open && !!ids.querySelector('code')?.offsetWidth &&
          (!report.ritual || reason.querySelector('.price-ritual')?.textContent.includes(report.ritual)),
        trial: !${reasonsEnabled} || selector?.options.length === report?.routes?.length && selector?.selectedIndex === 1 &&
          visibleTrial?.dataset.trialCard==='1' && visibleTrial.querySelector('.price-material.product')?.textContent.includes(report.routes[1].output) &&
          trial?.querySelector('[data-recipe-result]')?.textContent.includes(quote.materialCost.toLocaleString('zh-CN') + ' ₽') &&
          trial?.querySelector('[data-theoretical-ceiling]')?.innerText === quote.theoreticalBest.ceiling.toLocaleString('zh-CN') + ' ₽/件',
        fits,
      };
      audit?.close();
      return result;
    })()`));
    rep.check('私酒列表保留缩略图，详情使用本地大图', !!info?.images);
    rep.check('私酒说明遵循开关，展开可核对 THICC 需求、宝箱建造与派遣、回收追平价、交换物指数和估价区间', !!info?.reason && info.fits);
    rep.check('私酒报告展示全部来源和个人解锁条件，配方 ID 单独展开核对', !!info?.evidence);
    rep.check('私酒可切换配方并按两项单价试算全服上限', !!info?.trial);
    await evaluate(ws, 'document.querySelector("#detail .detail-close")?.click()');
  }

  // 阿波罗香烟的少数高挂单会倒贴手续费。明确输入高价，避免快照更新后失去亏损覆盖。
  const apollo = dump.items.find(item => item.short === '阿波罗' && item.name.includes('香烟'));
  rep.check('物品页含阿波罗香烟样本', !!apollo);
  if (apollo) {
    await evaluate(ws, setQuery(apollo.id));
    const opened = await waitFor(() => evaluate(ws, `(() => {
      const row = document.querySelector('#list-host tr[data-idx]');
      if (row?.querySelector('.cell-name')?.textContent !== ${JSON.stringify(apollo.name)}) return false;
      row.click();
      return true;
    })()`));
    const calc = opened && await evaluate(ws, `(() => {
      const box = document.querySelector('#detail .market-fee');
      if (!box || box.open) return null;
      box.querySelector('summary').click();
      const price = box.querySelector('[data-fee-price]');
      const extra = box.querySelector('[data-fee-discount]');
      const enter = (input, value) => {
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const values = () => [...box.querySelectorAll('.fee-totals strong')].map(node =>
        Number(node.textContent.replace(/[^0-9-]/g, '')));
      enter(price, '1000000');
      const high = values();
      const warned = !!box.querySelector('[data-fee-result] .fee-loss');
      const header = () => box.querySelector('summary .fee-loss').textContent;
      const lossBefore = header();
      enter(extra, '30');
      const lossAfter = header();
      enter(extra, '10');
      const reduced = values();
      box.querySelector('[data-fee-best]').click();
      return { level: Number(box.dataset.level), high, warned, reduced, best: values(), price: price.valueAsNumber,
        lossBefore, lossAfter };
    })()`);
    const { listingOutcome, bestFleaListing } = require('../renderer/common/flea-market');
    const expected = listingOutcome(apollo.p.regular.base, 1000000, calc?.level);
    const reduced = listingOutcome(apollo.p.regular.base, 1000000, calc?.level, .1);
    const best = bestFleaListing(apollo.p.regular.base, calc?.level, .1);
    const matches = (values, outcome) => values?.[0] === outcome?.fee && values?.[1] === outcome?.net;
    rep.check('手续费试算默认折叠，香烟高挂显示手续费与到手亏损',
      !!calc?.warned && expected.net < 0 && matches(calc.high, expected));
    const loss = extra => listingOutcome(apollo.p.regular.base, apollo.p.regular.last, calc?.level, extra)?.net < 0;
    rep.check('试算标题的最低价亏损提示跟随额外减免',
      !!calc && !!calc.lossBefore === loss(0) && !!calc.lossAfter === loss(.3));
    rep.check('额外减免生效，最高净到手按钮填入试算挂价', !!calc && matches(calc.reduced, reduced) &&
      calc.price === best.price && matches(calc.best, best), JSON.stringify(calc));
    try {
      await evaluate(ws, clickByText('PVPS'));
      rep.check('PVPS 不使用卢布挂价试算或扣费比较', !!await waitFor(() => evaluate(ws,
        '!!document.querySelector("#detail [data-price-item][data-mode=pvps]") && !document.querySelector("#detail .market-fee")' +
        ' && !document.querySelector("#detail").innerText.includes("跳蚤净卖价")')));
    } finally {
      await evaluate(ws, clickByText('PVP'));
      await waitFor(() => evaluate(ws, '!!document.querySelector("#detail [data-price-item][data-mode=regular]")'));
      await evaluate(ws, 'document.querySelector("#detail .detail-close")?.click()');
    }
  }

  // 买不到的（noFlea）一件都不许显示数字。两个样本：
  //   卢布                     —— 压根没有挂单数据
  //   一件纯弹药（types 带 noFlea，上游却给了 offers 残留数字）—— 从 dump 里现找，不写死名字。
  // 注意别拿"弹药包"（ammoBox）当样本：那个**能**在跳蚤交易，显示数字是对的（踩过一次）。
  const noFleaSample = (dump.items || []).find((x) => require('../renderer/common/flea-market').blockedOnFlea(x)
    && (x.types || []).indexOf('ammo') >= 0
    && x.p && x.p.regular && typeof x.p.regular.offers === 'number');
  const samples = [{ q: '卢布', label: '卢布', upstream: null }];
  if (noFleaSample) {
    // 按 id 搜：名字搜出来可能是好几条（M855 / M855A1），id 一定唯一
    samples.push({ q: noFleaSample.id, label: noFleaSample.name, upstream: noFleaSample.p.regular.offers });
  }
  rep.check('找到一个"上游有挂单数但买不到"的样本（noFlea 优先这条才有东西可验）',
    !!noFleaSample, noFleaSample ? `${noFleaSample.name}（上游 ${noFleaSample.p.regular.offers} 个挂单）` : '数据里没有这种样本');

  for (const sample of samples) {
    await evaluate(ws, setQuery(sample.q)).catch(() => {});
    await waitFor(async () => (await evaluate(ws, ROWS).catch(() => 0)) > 0, 6000);
    await sleep(400);
    const row = await evaluate(ws, `(function(){
      const ths = [...document.querySelectorAll('table thead th')];
      const idx = ths.findIndex(t => (t.textContent || '').trim().indexOf('在卖') === 0);
      const tr = document.querySelector('table tbody tr[data-idx]');
      if (!tr || idx < 0) return null;
      return { name: ((tr.children[1] || {}).innerText || '').trim().split('\\n')[0],
               offers: ((tr.children[idx] || {}).innerText || '').trim() };
    })()`).catch(() => null);
    rep.check(`买不到的「${sample.label}」不显示数量（单元格是破折号）`,
      !!row && row.offers === '—',
      row ? `${row.name} -> ${JSON.stringify(row.offers)}${sample.upstream != null ? `（上游其实给了 ${sample.upstream}）` : ''}` : '取不到');
  }

  // 钥匙页同样有这一列（215/259 把钥匙有挂单数，不该一排破折号）
  await evaluate(ws, setQuery('')).catch(() => {});
  await evaluate(ws, clickByText('钥匙')).catch(() => {});
  await waitFor(async () => (await evaluate(ws, ROWS).catch(() => 0)) > 10, 8000);
  const keyOffers = await evaluate(ws, readOffersCol(20)).catch(() => null);
  rep.check('钥匙页也有「在卖」列，且大部分是数字',
    !!keyOffers && keyOffers.idx >= 0 && keyOffers.nums >= 10,
    keyOffers ? `前 ${keyOffers.rows} 行：${keyOffers.nums} 个数字 / ${keyOffers.dashes} 个破折号` : '取不到');

  // ---- 顶栏「刷新」：数据时间右边的手动刷新（用户要求"这样可以手动获取最新的数据"）。
  //      只验位置和通道，不真点 —— 真点会去下 8.5MB，套件里不该联网。
  const refreshBtn = await evaluate(ws, `(function(){
    const b = document.getElementById('data-refresh');
    const t = document.getElementById('data-time');
    if (!b || !t) return { missing: true };
    const rb = b.getBoundingClientRect(), rt = t.getBoundingClientRect();
    return {
      text: (b.textContent || '').trim(),
      title: b.getAttribute('title') || '',
      rightOfTime: rb.left >= rt.right - 2,
      sameRow: Math.abs((rb.top + rb.height / 2) - (rt.top + rt.height / 2)) < 12,
      visible: rb.width > 0 && rb.height > 0,
      api: typeof (window.api && window.api.refreshData),
    };
  })()`).catch(() => null);
  rep.check('顶栏有「刷新」按钮，紧挨着数据时间右边（同一行）',
    !!refreshBtn && refreshBtn.visible && refreshBtn.rightOfTime && refreshBtn.sameRow,
    refreshBtn ? JSON.stringify(refreshBtn) : '取不到');
  rep.check('刷新走的是主进程那条通道（api.refreshData 是个函数），且按钮有悬停说明',
    !!refreshBtn && refreshBtn.api === 'function' && /跳蚤价/.test(refreshBtn.title || ''),
    refreshBtn ? `${refreshBtn.api} / ${refreshBtn.title}` : '取不到');

  if (process.env.TAKOV_VERIFY_NO_SCREENSHOTS !== '1') await screenshot(ws, path.join(ART, 'verify-library.png')).then(
    (p) => rep.check('截图已保存', true, p),
    (e) => rep.check('截图已保存', false, String(e.message).slice(0, 120)),
  );

  rep.summary();
  process.exitCode = rep.failed.length ? 1 : 0;
})();
