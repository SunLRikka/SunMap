#!/usr/bin/env node
/**
 * 队友共享勾选任务 + 「进图要带」验收（E2E）：真起客户端 + 真起房间服务端 + 一个假队友。
 *
 * 验的是这几条需求：
 *   1) 我勾的任务会共享给队友（假队友要收到 quests 消息）
 *   2) 队友勾的任务画在我的图上，**同一个任务两人都勾只画一次**（合并），
 *      鼠标悬停/列表/明细都能看出"是谁勾的"
 *   3) 任务列表里能看出是我勾的还是队友勾的（`我` / 昵称 角标）
 *   4) 新增的「队友勾选」筛选真的能筛；和「已勾选」两个都开 = 只看交集
 *   5) 图例里有「XX勾选的任务」，关掉只隐藏"只被他勾"的任务
 *   6) 展开明细最上面是黄色高亮的「进图要带」（钥匙/要带物品）
 *
 * 隔离：临时 userData（TAKOV_USER_DATA）+ 内存态服务端，不碰你的真实配置与房间。
 *
 * 用法: node tools/verify-quest-share.js [--port=9334] [--keep]
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { buildArgs } = require('./lib/spawn-electron'); // 让步参数（受限宿主）+ 稳定参数
const { mkTempDir } = require('./lib/suite'); // 隔离配置放工作区内（受限宿主 %TEMP% 不可写）

const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith(`--${n}`));
  return a && a.includes('=') ? a.split('=')[1] : d;
};
const PORT = Number(arg('port', 9334));
const ROOT = path.join(__dirname, '..');
const KEEP = process.argv.includes('--keep');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { createRoomServer } = require('../server/server.js');
const P = require('../server/protocol.js');
const ROOM_ID = '自检共享勾选';
const ROOM_PASS = 'pw';
const MY_PID = 'peerMEEE';
const PEER_PID = 'peerAGAN';
const PEER_NICK = '阿甘';

async function targets() {
  const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return r.json();
}

function cdp(wsUrl, calls, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let id = 0;
    let done = false;
    const pending = new Map();
    const results = [];
    const hard = setTimeout(() => {
      if (done) return;
      done = true;
      try { ws.close(); } catch {}
      reject(new Error(`CDP 超时（${timeoutMs}ms）：${calls.map((c) => c[0]).join(',')}`));
    }, timeoutMs);
    ws.onopen = async () => {
      for (const [method, params] of calls) {
        const myId = ++id;
        const p = new Promise((res) => pending.set(myId, res));
        ws.send(JSON.stringify({ id: myId, method, params }));
        results.push(await p);
      }
      ws.close();
      if (done) return;
      done = true;
      clearTimeout(hard);
      resolve(results.map((m) => {
        const r = m && m.result;
        if (r && r.exceptionDetails) {
          const d = r.exceptionDetails;
          return { __error: (d.exception && (d.exception.description || d.exception.value)) || d.text };
        }
        if (r && r.data) return r.data;
        return r && 'result' in r ? r.result.value : m;
      }));
    };
    ws.onerror = (e) => {
      if (done) return;
      done = true;
      clearTimeout(hard);
      reject(new Error('ws error ' + (e.message || '')));
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
    };
  });
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

function makeProfile(port) {
  const userData = mkTempDir('takov-questshare-');
  const shots = path.join(userData, 'shots');
  const logs = path.join(userData, 'logs');
  fs.mkdirSync(shots, { recursive: true });
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({
    logsPath: logs,
    screenshotsPath: shots,
    sound: false,
    miniVisible: false,
    room: {
      enabled: true,
      url: '127.0.0.1',
      port,
      roomId: ROOM_ID,
      pass: ROOM_PASS,
      nick: '我',
      peerId: MY_PID,
      sharePos: true,
      shareAnno: false,
      shareQuests: true,
      shareHideout: false, // 本套件要检查主动开启再撤回的过程
    },
  }, null, 2));
  return { userData, shots, logs };
}

/** 假队友：收消息进队列，next(t) 按类型取 */
function makePeer(url) {
  const ws = new WebSocket(url);
  const inbox = [];
  const waiters = [];
  ws.addEventListener('message', (e) => {
    let m = null;
    try { m = JSON.parse(e.data); } catch { return; }
    const i = waiters.findIndex((w) => w.t === m.t);
    if (i >= 0) { waiters.splice(i, 1)[0].resolve(m); return; }
    inbox.push(m);
  });
  ws.addEventListener('error', () => {});
  return {
    open: () => new Promise((res, rej) => {
      ws.addEventListener('open', () => res(true), { once: true });
      ws.addEventListener('error', (e) => rej(new Error(`假队友连不上: ${e.message || 'error'}`)), { once: true });
    }),
    send: (o) => ws.send(JSON.stringify(o)),
    hello: () => ws.send(JSON.stringify({ t: 'hello', v: P.PROTO, room: P.roomKey(ROOM_ID, ROOM_PASS), nick: PEER_NICK, pid: PEER_PID, routeCap: true, hideoutCap: true })),
    routeFrames: () => inbox.filter(msg => msg.t === 'room-route'),
    questFrames: () => inbox.filter(msg => msg.t === 'peer-quests'),
    next(t, timeout = 8000) {
      const i = inbox.findIndex((m) => m.t === t);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`假队友等「${t}」超时；已收到 ${JSON.stringify(inbox).slice(0, 300)}`)), timeout);
        waiters.push({ t, resolve: (m) => { clearTimeout(timer); resolve(m); } });
      });
    },
    close: () => { try { ws.close(); } catch {} },
  };
}

(async () => {
  const srv = createRoomServer({ host: '127.0.0.1', port: 0, logLevel: 'error' });
  const port = await new Promise((r) => srv.start(r));
  const prof = makeProfile(port);
  const proc = spawn(require('electron'), [...buildArgs({ port: PORT }), '--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'], {
    cwd: ROOT,
    env: { ...process.env, TAKOV_USER_DATA: prof.userData, TAKOV_VERIFY_QUIET: '1', HTTP_PROXY: '', HTTPS_PROXY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const tail = [];
  proc.stdout.on('data', (d) => tail.push(String(d)));
  proc.stderr.on('data', (d) => tail.push(String(d)));
  const kill = () => {
    try { spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    try { proc.kill(); } catch {}
  };

  let peer = null;
  try {
    // ---------------------------------------------------------------- 起客户端
    let mapWs = null;
    for (let i = 0; i < 120; i++) {
      try {
        const t = (await targets()).find((x) => x.url.endsWith('/map.html'));
        if (t) { mapWs = t.webSocketDebuggerUrl; break; }
      } catch {}
      await sleep(250);
    }
    if (!mapWs) throw new Error(`客户端没起来（端口 ${PORT}）；输出：\n${tail.join('').slice(-1200)}`);
    // 表达式抛异常时要直接炸出来（否则拿到 {__error} 会一路装成"返回了个怪东西"）
    const ev = async (expr) => {
      const v = await cdp(mapWs, [['Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }]]).then((r) => r[0]);
      if (v && typeof v === 'object' && v.__error) throw new Error(`页面里执行失败：${String(v.__error).split('\n')[0]}`);
      return v;
    };

    // 房间连上（服务端在起客户端之前就起来了）
    let online = null;
    for (let i = 0; i < 40; i++) {
      online = await ev('window.api?.roomStatus?.().then((s) => (s && s.status) || null) ?? null');
      if (online === 'online') break;
      await sleep(300);
    }
    check('客户端已连上本地房间服务端', online === 'online', String(online));

    // ---------------------------------------------------------------- 假队友进房
    peer = makePeer(`ws://127.0.0.1:${port}/ws`);
    await peer.open();
    peer.hello();
    const welcome = await peer.next('welcome');
    check('服务端 welcome 声明了 quests 能力', Array.isArray(welcome.caps) && welcome.caps.includes('quests'), JSON.stringify(welcome.caps));

    // 等渲染层初始化完成再操作：地图下拉被填充 = init() 已经走到注册 onState 之后，
    // 否则此刻 selectMap 的广播会赶在监听器注册之前发出，直接被丢掉（踩过）。
    let pageReady = false;
    for (let i = 0; i < 60; i++) {
      pageReady = await ev(`!!(document.querySelector('#map-select') && document.querySelector('#map-select').options.length > 1 && window.__quest && window.__view)`);
      if (pageReady === true) break;
      await sleep(250);
    }
    check('渲染层初始化完成（地图下拉已填充 / __view 与任务库就位）', pageReady === true, String(pageReady));

    // ---------------------------------------------------------------- 我勾一个任务
    const picked = await ev(`window.api.selectMap({ key: 'customs' }).then(s => s.mapId)`);
    // 等地图与任务库都就绪（7MB maps-dump + 880KB quests-dump，别抢跑）
    let ready = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      ready = await ev(`(() => ({
        map: !!(window.__view && window.__view.detail),
        quests: !!(window.__quest && window.__quest.dump),
        mapId: window.__view && window.__view.detail ? window.__view.detail.id : null,
      }))()`);
      if (ready && ready.map && ready.quests && ready.mapId) break;
    }
    const loaded = !!(ready?.map && ready.quests && picked && ready.mapId === picked);
    check('海关已加载 + 任务库已就绪', loaded, JSON.stringify(ready));
    if (!loaded) throw Error('切图未完成，主进程选择 ' + picked + '，请检查初始房间状态与任务库加载');

    const transits = await ev(`(async () => {
      const painted = () => new Promise(resolve => setTimeout(resolve, 110));
      const v = window.__view;
      const scales = v.groupScales, icons = v.markerToggles, labels = v.labelToggles;
      const read = () => v.markerCache.filter(m => m.group === 'transit' && m._el?.isConnected)
        .map(m => m._el.querySelector('text')?.textContent || '');
      try {
        v.setMarkerToggles({ transit: true });
        v.setMarkerGroupScales({ ...scales, transit: 2 });
        v.setLabelToggles({ 'g-extract': true });
        await painted();
        const visible = read();
        v.setLabelToggles({ 'g-extract': false });
        await painted();
        return { visible, hidden: read() };
      } finally {
        v.markerToggles = icons;
        v.labelToggles = labels;
        v.setMarkerGroupScales(scales);
      }
    })()`);
    check('海关两倍图例显示四个转移目的地，关闭文字仍保留图标',
      transits?.visible.length === 4 && new Set(transits.visible).size === 4 && transits.visible.every(name => /^[←↖↑↗→↘↓↙] 往.+/.test(name))
      && transits.hidden.length === 4 && !transits.hidden.some(Boolean), JSON.stringify(transits));

    const candidates = await ev(`(() => {
      const v = window.__view, q = window.__quest;
      const mapId = v.detail.id;
      const out = [];
      for (const t of (q.dump && q.dump.tasks) || []) {
        let zones = 0, spots = 0;
        for (const o of t.objectives || []) {
          for (const z of o.zones || []) if (!z.map || z.map === mapId) zones++;
          for (const s of o.spots || []) if (!s.map || s.map === mapId) spots++;
        }
        if (zones || spots) out.push({ id: t.id, name: t.name, zones, spots });
        if (out.length >= 30) break;
      }
      return out;
    })()`);
    check('找到本图有地点的任务候选', Array.isArray(candidates) && candidates.length >= 2,
      Array.isArray(candidates) ? `${candidates.length} 个` : String(candidates));
    if (!Array.isArray(candidates) || candidates.length < 2) throw new Error('候选任务不足，后面的断言没法做');

    const toggle = (id, name, on) => ev(`(async () => {
      const box = document.querySelector('#quest-q');
      box.value = ${JSON.stringify(name)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 500));
      const row = document.querySelector('#quest-list .quest-row[data-task-id=' + JSON.stringify(${JSON.stringify(id)}) + ']');
      if (!row) return { row: false };
      const cb = row.querySelector('input[type="checkbox"]');
      if (cb.checked !== ${on ? 'true' : 'false'}) cb.click();
      await new Promise((r) => setTimeout(r, 900));
      box.value = '';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      return { row: true, checked: cb.checked, items: (window.__view.questItems || []).length };
    })()`);

    // 找一个"勾上就能画出来"的任务（击杀类默认不画，可能要试几个）
    let mine = null;
    for (const cand of (candidates || []).slice(0, 8)) {
      const r = await toggle(cand.id, cand.name, true);
      if (r && r.row && r.items >= 1) { mine = cand; break; }
      if (r && r.row) await toggle(cand.id, cand.name, false);
    }
    check('勾选的任务画到了地图上', !!mine, mine ? mine.name : '8 个候选都没画出来');

    // 共享出去（勾选 -> config:set -> 主进程 pushQuests -> 服务端广播 peer-quests 给其他人）
    let shared = null;
    try {
      // 注意：服务端**不回显给本人**，队友收到的是 peer-quests（带着我的 peerId），不是 quests
      shared = await peer.next('peer-quests', 8000);
    } catch (e) {
      shared = null;
    }
    check('假队友收到了我共享的勾选任务（peer-quests）',
      !!shared && shared.id === MY_PID && Array.isArray(shared.ids) && shared.ids.includes(mine && mine.id),
      shared ? JSON.stringify(shared).slice(0, 140) : '没收到');

    // ---------------------------------------------------------------- 队友勾：一个相同的 + 一个只他勾的
    const peerOnly = (candidates || []).find((c) => !mine || c.id !== mine.id) || null;
    check('还有一个"只队友勾"的候选任务', !!peerOnly, peerOnly ? peerOnly.name : '没有第二个候选');
    peer.send({ t: 'quests', ids: [mine.id, peerOnly.id] });
    await sleep(1500);

    // 合并显示：同一个任务只画一次，且能看出是谁勾的
    const merged = await ev(`(() => {
      const items = window.__view.questItems || [];
      const same = items.filter((it) => it.id === ${JSON.stringify(mine.id)});
      const only = items.filter((it) => it.id === ${JSON.stringify(peerOnly.id)});
      return {
        sameCount: same.length,
        mine: same[0] ? same[0].mine : null,
        peers: same[0] ? same[0].peers : null,
        ownersText: same[0] ? same[0].ownersText : null,
        onlyCount: only.length,
        onlyMine: only[0] ? only[0].mine : null,
        onlyPeers: only[0] ? only[0].peers : null,
      };
    })()`);
    check('两人都勾的任务只画一次（合并，不重复）', merged.sameCount === 1, `画了 ${merged.sameCount} 次`);
    check('合并项同时标出"我也勾了"和队友', merged.mine === true && Array.isArray(merged.peers) && merged.peers.includes(PEER_PID), JSON.stringify(merged));
    const owners = merged.ownersText?.split(' + ') || [];
    check('合并项按昵称标出我和阿甘', owners.length === 2 && owners.includes('我') && owners.includes(PEER_NICK), String(merged.ownersText));
    check('只被队友勾的任务也在图上（但不是"我勾的"）', merged.onlyCount === 1 && merged.onlyMine === false && merged.onlyPeers.includes(PEER_PID), JSON.stringify({ n: merged.onlyCount, mine: merged.onlyMine }));

    // ---------------------------------------------------------------- 列表角标
    const badges = await ev(`(() => {
      const rowOf = (id) => document.querySelector('#quest-list .quest-row[data-task-id=' + JSON.stringify(id) + ']');
      const read = (id) => {
        const r = rowOf(id);
        if (!r) return null;
        return {
          mine: !!r.querySelector('.qbadge.mine:not([hidden])'),
          peers: [...r.querySelectorAll('.qbadge.peer')].map((e) => e.textContent.trim()),
          expected: window.__view.memberBadges.get(${JSON.stringify(PEER_PID)}),
          rowChecked: r.classList.contains('checked'),
        };
      };
      return { shared: read(${JSON.stringify(mine.id)}), peerOnly: read(${JSON.stringify(peerOnly.id)}) };
    })()`);
    check('共同已接的任务同时显示本人和队友编号',
      !!badges.shared && badges.shared.mine && badges.shared.peers.length === 1 && badges.shared.peers[0]===badges.shared.expected,
      JSON.stringify(badges.shared));
    check('列表里"只队友勾"的行：没有「我」角标，但有队友角标、且行不显示为已勾选',
      !!badges.peerOnly && badges.peerOnly.mine === false && badges.peerOnly.peers.length === 1 && badges.peerOnly.rowChecked === false,
      JSON.stringify(badges.peerOnly));

    // ---------------------------------------------------------------- 展开明细：谁勾选的
    const detail = await ev(`(async () => {
      const row = document.querySelector('#quest-list .quest-row[data-task-id=' + JSON.stringify(${JSON.stringify(mine.id)}) + ']');
      if (!row) return null;
      row.querySelector('.quest-row-main').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      return [...row.querySelectorAll('.quest-detail .quest-owner')].map(e=>e.textContent);
    })()`);
    check('展开明细只列本人和队友完整名',
      detail?.length===2 && detail.every(name=>name && !name.includes('已接')) && detail.includes(PEER_NICK),
      JSON.stringify(detail));

    // ---------------------------------------------------------------- 「队友勾选」筛选
    const chipState = () => ev(`(() => ({
      checked: document.querySelector('#qc-checked').classList.contains('active'),
      peer: document.querySelector('#qc-peer').classList.contains('active'),
    }))()`);
    const rowIds = () => ev(`[...document.querySelectorAll('#quest-list .quest-row')].map((r) => r.dataset.taskId)`);
    const clickChip = (sel) => ev(`(() => { document.querySelector('${sel}').click(); return true; })()`);

    // 只开「队友勾选」
    await clickChip('#qc-peer');
    await clickChip('#qc-map'); // 关掉「本图」让列表更全（免得别的筛选干扰）
    await sleep(400);
    let st = await chipState();
    let ids = await rowIds();
    check('开「队友勾选」-> 列表里有队友勾的任务',
      st.peer === true && ids.includes(peerOnly.id) && ids.includes(mine.id),
      `chips=${JSON.stringify(st)} 命中=${ids.filter((x) => x === peerOnly.id || x === mine.id).length}`);

    // 再开「已勾选」-> 变成交集：只剩"我也勾了"的那个
    await clickChip('#qc-checked');
    await sleep(400);
    st = await chipState();
    ids = await rowIds();
    check('两个筛选都开 = 只看交集（只剩我和队友都勾的那个）',
      st.checked === true && st.peer === true && ids.includes(mine.id) && !ids.includes(peerOnly.id),
      `勾选=${ids.includes(mine.id)} 只他勾=${ids.includes(peerOnly.id)}`);

    // 只开「已勾选」-> 队友独有的那个不该出现（但队友勾的合并项还在，因为我也勾了）
    await clickChip('#qc-peer');
    await sleep(400);
    ids = await rowIds();
    check('只开「已勾选」-> 只列我勾的（队友独有任务不出现）',
      ids.includes(mine.id) && !ids.includes(peerOnly.id), `命中我=${ids.includes(mine.id)} 命中他=${ids.includes(peerOnly.id)}`);
    await ev(`window.stableRow = document.querySelector('#quest-list .quest-row[data-task-id="${mine.id}"]');
      window.stableMain = stableRow.querySelector('.quest-row-main');
      window.stableScroll = document.querySelector('#quest-list').scrollTop; true`);
    peer.send({ t: 'quests', ids: [mine.id] });
    const { waitFor } = require('./lib/cdp');
    const updated = await waitFor(() => ev(`!__quest.peerIdx.ids.has('${peerOnly.id}')`));
    check('队友取消独有任务后，个人列表保留原节点和滚动位置', updated && await ev(`stableMain.isConnected &&
      stableRow.isConnected && stableScroll === document.querySelector('#quest-list').scrollTop`));
    peer.send({ t: 'quests', ids: [mine.id, peerOnly.id] });
    await waitFor(() => ev(`__quest.peerIdx.ids.has('${peerOnly.id}')`));
    await clickChip('#qc-checked'); // 恢复
    await clickChip('#qc-map');     // 恢复本图
    await sleep(400);

    // ---------------------------------------------------------------- 图例：XX勾选的任务
    check('多人任务按玩家与类型分级，折叠不会修改开关，重画仍记住分类', await ev(`(() => {
      const peer = () => document.querySelector('.legend-quest-player[data-owner="${PEER_PID}"]');
      const self = document.querySelector('.legend-quest-player[data-owner="self"]');
      const side = () => peer()?.querySelector('.legend-quest-kind[data-kind="side"]');
      const toggle = () => side()?.querySelector('input[data-group="quest:peer:${PEER_PID}"]');
      if (!self || !side()?.open || !toggle()?.checked || !side().querySelector('input[data-group="quest:zone:peer:${PEER_PID}"]') ||
        !side().querySelector('input[data-group="quest:spot:peer:${PEER_PID}"]')) return false;
      side().querySelector('summary').click();
      peer().querySelector('summary').click();
      if (peer().open || side().open || !toggle().checked) return false;
      const mine = () => document.querySelector('input[data-group="quest:mine"]');
      mine().click(); mine().click();
      if (peer().open || side().open) return false;
      peer().querySelector('summary').click();
      side().querySelector('summary').click();
      return peer().open && side().open && toggle().checked;
    })()`));
    const legend = await ev(`window.__view.getLegend().flatMap((g) => g.items).filter((it) => it.id.startsWith('quest:peer:'))`);
    check('图例里有「阿甘勾选的任务」那一项',
      Array.isArray(legend) && legend.length === 1 && legend[0].id === `quest:peer:${PEER_PID}` && /勾选的任务$/.test(legend[0].label) && legend[0].count >= 1,
      JSON.stringify(legend));

    const afterToggle = await ev(`(async () => {
      const row = [...document.querySelectorAll('#legend-body .legend-item')].find((r) => r.querySelector('input').dataset.group === 'quest:peer:${PEER_PID}');
      if (!row) return { found: false };
      const input = row.querySelector('input');
      input.click();
      await new Promise((r) => setTimeout(r, 600));
      const items = window.__view.getLegend().flatMap((g) => g.items).filter((it) => it.id.startsWith('quest:peer:'));
      const toggleOff = window.__view.markerToggles['quest:peer:${PEER_PID}'] === false;
      const own = window.__view.getLegend().flatMap(g=>g.items).find(it=>it.id==='quest:mine');
      const toggle = id => document.querySelector('#legend-body input[data-group="' + id + '"]').click();
      toggle('quest:mine');
      const none = window.__view.getLegend().flatMap(g=>g.items).filter(it=>it.id==='quest:zone'||it.id==='quest:spot').every(it=>!it.count);
      toggle('quest:mine');
      toggle(input.dataset.group);
      await new Promise((r) => setTimeout(r, 500));
      const back = window.__view.getLegend().flatMap((g) => g.items).filter((it) => it.id.startsWith('quest:peer:'));
      return { found: true, toggleOff, own:own?.count, none, countAfterOff: items.length ? items[0].count : -1, countBack: back.length ? back[0].count : -1 };
    })()`);
    check('关闭队友时保留我参与的共同任务，两个开关都关则隐藏全部任务点',
      afterToggle.found === true && afterToggle.toggleOff === true && afterToggle.countAfterOff === 0 && afterToggle.own === 1 && afterToggle.none,
      JSON.stringify(afterToggle));
    check('再打开那一项 -> 计数回到 2（开关是活的，不是一次性）',
      afterToggle.countBack === 2, JSON.stringify(afterToggle));

    const skipped = await ev(`(() => {
      const items = () => window.__view.questItems;
      const hadMine = items().some(i => i.mine);
      document.querySelector('#quest-skip-all').click();
      const peersOnly = items().length > 0 && items().every(i => !i.mine && i.peers.length);
      document.querySelector('#quest-restore').click();
      return { hadMine, peersOnly, restored: items().some(i => i.mine) };
    })()`);
    check('本局全不参与只移除本人点位，队友目标保留，恢复后本人重新出现',
      skipped.hadMine && skipped.peersOnly && skipped.restored, JSON.stringify(skipped));

    // ---------------------------------------------------------------- 「进图要带」
    // 挑一个"要钥匙 + 在本图有地点"的任务（否则会被"本图/有地点"筛选挡在列表外，找不到行）
    const bring = await ev(`(async () => {
      const mapId = window.__view.detail.id;
      const tasks = (window.__quest.dump && window.__quest.dump.tasks) || [];
      const hasKey = (t) => (t.objectives || []).some((o) => (o.requiredKeys || []).length);
      const onMap = (t) => (t.objectives || []).some((o) => (o.zones || []).some((z) => !z.map || z.map === mapId) || (o.spots || []).some((s) => !s.map || s.map === mapId));
      const t = tasks.find((x) => hasKey(x) && onMap(x)) || tasks.find(hasKey);
      if (!t) return { found: false };
      const box = document.querySelector('#quest-q');
      const search = async (v) => { box.value = v; box.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 500)); };
      await search(t.name);
      let row = document.querySelector('#quest-list .quest-row[data-task-id=' + JSON.stringify(t.id) + ']');
      // 兜底：被"本图"挡住就把本图关掉再搜一遍
      if (!row) {
        document.querySelector('#qc-map').click();
        await search(t.name);
        row = document.querySelector('#quest-list .quest-row[data-task-id=' + JSON.stringify(t.id) + ']');
        document.querySelector('#qc-map').click();
      }
      if (!row) { await search(''); return { found: true, row: false, name: t.name }; }
      const badge = row.querySelector('.qbadge.bring');
      row.querySelector('.quest-row-main').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      const block = row.querySelector('.quest-detail .quest-bring');
      const keys = block ? [...block.querySelectorAll('.qb-keys')].map((e) => e.textContent.trim()) : [];
      const out = {
        found: true, row: true, name: t.name,
        badge: badge ? badge.textContent.trim() : null,
        block: block ? block.textContent.replace(/\\s+/g, ' ').trim() : null,
        keys,
        yellow: block ? getComputedStyle(block).borderLeftColor : null,
      };
      await search('');
      return out;
    })()`);
    check('要钥匙的任务：折叠行有黄色「带N」角标', !!bring && bring.row === true && !!bring.badge,
      `${bring && bring.name} → ${bring && bring.badge}`);
    check('展开明细最上面有「进图要带」并列出钥匙',
      !!bring && !!bring.block && bring.block.startsWith('进图要带') && (bring.keys || []).some((k) => k.includes('钥匙')),
      String(bring && bring.block).slice(0, 100));
    check('「进图要带」是黄色高亮（rgba(250,204,21)）',
      !!bring && /250,\s*204,\s*21/.test(String(bring.yellow)), String(bring && bring.yellow));
    const squad = await ev(`(() => {
      const $ = sel => document.querySelector(sel);
      const open = sel => {
        $(sel).click();
        const menu = $(sel + '-menu');
        if (!menu.matches(':popover-open')) throw Error('成员列表未显示 ' + sel);
        return menu;
      };
      const select = (menu, name) => [...menu.children].find(l => l.textContent === name).querySelector('input').click();
      const menu = open('#quest-peers');
      const picker = $('#quest-peers'), peer = $('#qc-peer');
      const joined = picker.parentElement === peer.parentElement && picker.parentElement.classList.contains('quest-peer-filter')
        && Math.abs(peer.getBoundingClientRect().right - picker.getBoundingClientRect().left) < 1
        && picker.textContent.trim() === '1 ▾' && menu.querySelectorAll('input:checked').length === 2;
      const shared = () => __view.questItems.find(row => row.id === '${mine.id}');
      const peerOnly = () => __view.questItems.some(row => row.id === '${peerOnly.id}');
      const legend = () => $('input[data-group="quest:peer:${PEER_PID}"]');
      const number = __quest.taskNumbers.get('${mine.id}');
      select(menu, ${JSON.stringify(PEER_NICK)});
      menu.hidePopover();
      const ownMarkers = !legend() && !peerOnly() && shared()?.mine && !shared().peers.length &&
        __quest.taskNumbers.get('${mine.id}') === number;
      const statuses = ['#qc-done','#qc-failed','#qc-ignored'].map(id => $(id));
      const muted = statuses.every(b => b.disabled && b.title.includes('含队友的接取筛选') &&
        getComputedStyle(b).cursor === 'not-allowed' && getComputedStyle(b).borderStyle === 'dashed');
      const pickerState = { joined, muted, picker:picker.textContent, carry:$('#qcarry-member').textContent, active:$('#qc-peer').classList.contains('active') };
      const chosen = joined && $('#qc-peer').classList.contains('active') && muted
        && picker.textContent.trim() === '0 ▾' && $('#qcarry-member').textContent.includes('我');
      $('#qc-peer').click();
      const enabled = statuses.every(b => !b.disabled && getComputedStyle(b).cursor !== 'not-allowed');
      window.__view.setPlayer({x:0,y:0,z:0});
      $('#btn-route').click();
      const route = open('#route-members');
      select(route, ${JSON.stringify(PEER_NICK)});
      select(route, '我');
      route.hidePopover();
      const peerMarkers = legend()?.checked && legend().closest('.legend-quest-player')?.dataset.owner === '${PEER_PID}' &&
        peerOnly() && shared()?.mine === false &&
        shared().peers.includes('${PEER_PID}') && !$('input[data-group="quest:mine"]');
      const status = $('#route-status').textContent;
      const routeMark = $('#route-status .route-member-mark');
      const markedPeer = routeMark?.getAttribute('data-member') === ${JSON.stringify(PEER_PID)} && !!routeMark.querySelector('circle');
      const badge = [...route.children].find(l => l.textContent === ${JSON.stringify(PEER_NICK)})?.dataset.member;
      const safe = $('#route-complete').hidden && picker.textContent.trim() === '1 ▾'
        && $('#qcarry-member').textContent.includes(${JSON.stringify(PEER_NICK)});
      $('#route-clear').click();
      const season = window.__view.getLegend().find(g => g.id === 'g-season');
      return { pickerState, chosen, enabled, ownMarkers, peerMarkers, status, safe, badge, markedPeer, season:!!season || window.__view.markerCache.some(m=>m.group.startsWith("season:")) };
    })()`);
    check('侧栏取消队友隐藏右侧图例和独有点位，共同点保留原号；顺路只选队友时只显示队友任务',
      squad?.ownMarkers && squad.peerMarkers, JSON.stringify(squad));
    check('队友已接下个人状态按钮变灰、禁用并可恢复', squad?.chosen && squad?.enabled, JSON.stringify(squad));
    check('指定队友的顺路路线标注圆形队号并禁止代完成', squad?.safe && squad.badge && squad.markedPeer, squad?.status);
    check('已结束的第二赛季不再显示图例和旧点位', squad?.season === false, squad?.season);
    const carry = await ev(`(async () => {
      const $ = sel => document.querySelector(sel);
      const q = window.__quest;
      const task = q.dump.tasks.find(t => t.name === '背景调查');
      if (!task) return null;
      const search = $('#quest-q');
      search.value = task.name;
      search.dispatchEvent(new Event('input', { bubbles:true }));
      await new Promise(r => setTimeout(r,450));
      const find = () => $('#quest-list .quest-row[data-task-id="' + task.id + '"]');
      const check = find()?.querySelector('input[type=checkbox]');
      if (!check) return null;
      if (!check.checked) check.click();
      const dropdown = $('#qcarry-member');
      dropdown.click();
      const menu = $('#qcarry-member-menu');
      const pick = name => [...menu.children].find(l => l.textContent === name).querySelector('input').click();
      const selected = name => [...menu.children].find(l => l.textContent === name)?.querySelector('input')?.checked;
      if (!selected('我')) pick('我');
      if (!selected(${JSON.stringify(PEER_NICK)})) pick(${JSON.stringify(PEER_NICK)});
      const both = selected('我') && selected(${JSON.stringify(PEER_NICK)}) &&
        (dropdown.textContent.includes('2 人') || dropdown.textContent.includes('全队'));
      pick(${JSON.stringify(PEER_NICK)});
      menu.hidePopover();
      const ownMarkers = !$('input[data-group="quest:peer:${PEER_PID}"]') &&
        __view.questItems.some(row => row.mine) && __view.questItems.every(row => !row.peers.length);
      const keys = () => [...document.querySelectorAll('#qcarry-body .qcarry-chip')].filter(c => c.dataset.tasks?.includes(task.name)).length;
      const before = keys();
      const mine = [...menu.children].find(l => l.textContent === '我')?.dataset.member;
      const owners = [...document.querySelectorAll('#qcarry-body .qcarry-chip')].find(c => c.dataset.tasks?.includes(task.name))
        ?.querySelector('.carry-needed .carry-members:not(.carry-held)')?.textContent;
      const include = find().querySelector('.quest-task-skip');
      if (include.checked) include.click();
      const after = keys();
      include.click();
      return {both, ownMarkers, before, after, restored: keys(), mine, owners};
    })()`);
    check('本图要带仅选本人同步到地图和右侧任务标记', carry?.ownMarkers, JSON.stringify(carry));
    check('仅看自己时钥匙只标本人队号', carry?.mine && carry.mine !== squad?.badge &&
      carry.owners === carry.mine.normalize('NFKC').replace(/^\[(\d+)\]$/, '$1'), JSON.stringify(carry));
    check('本图要带切换多人和本人，本局退出后去除钥匙并可恢复',
      carry?.both && carry.before > 0 && !carry.after && carry.restored === carry.before, JSON.stringify(carry));
    const chemical = await ev("window.__quest.dump.tasks.find(t=>t.name==='化学实验')?.id");
    peer.send({ t:'quests', ids:[chemical] });
    await sleep(700);
    const startFrame = peer.questFrames().length;
    const assisted = await ev(`(async () => {
      document.querySelector('#qcarry-member').click();
      const menu = document.querySelector('#qcarry-member-menu');
      menu.querySelector('input').click();
      menu.hidePopover();
      const hose = () => [...document.querySelectorAll('#qcarry-body .carry-choice')].find(el => el.querySelector('img')?.alt.includes('波纹软管'));
      const assist = () => {
        hose()?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
        return document.querySelector('.carry-pop.interactive .carry-assist');
      };
      const send = assist();
      if (!send) return null;
      const tile = hose().querySelector('.qcarry-chip');
      if (!tile.getAttribute('aria-description').includes('中键代带')) return null;
      tile.dispatchEvent(new MouseEvent('auxclick',{button:1,bubbles:true,cancelable:true}));
      await new Promise(resolve=>setTimeout(resolve,400));
      const undo=assist();
      const yes = hose()?.dataset.carried === 'true' && undo?.parentElement.textContent.includes('我 代带');
      const record = (await api.getState()).questCarried.find(s=>s.startsWith('i:help|'));
      undo?.click();
      return {yes, cleared:hose()?.dataset.carried === 'false', record};
    })()`);
    check('中键为队友代带化学实验波纹软管并从右键详情撤销', assisted?.yes && assisted.cleared &&
      assisted.record?.startsWith('i:help|' + PEER_PID + '|' + chemical + '|'), JSON.stringify(assisted));
    await sleep(450);
    const frames = peer.questFrames().slice(startFrame);
    const includesHelp = frame => frame?.plan?.carried?.includes(assisted?.record);
    check('队友端按顺序收到代带记录和撤销快照', frames.some(includesHelp) && !includesHelp(frames.at(-1)));
    const leader = await ev("document.querySelector('#route-leader').selectedOptions[0]?.textContent");
    check('首位成员清除路线后仍是队长', leader?.includes('队长 · 我') && (peer.routeFrames().at(-1) || welcome).leaderId === MY_PID, leader);
    const launch = await ev("window.__view.setPlayer({x:0,y:0,z:0}); document.querySelector('#btn-route').click(); document.querySelector('#route-status').textContent");
    await sleep(500);
    const sharedRoute = peer.routeFrames().at(-1)?.squadRoute;
    check('队员收到队长路线和有序点位', sharedRoute?.points?.length > 1, JSON.stringify({launch, count:sharedRoute?.points?.length, frames:peer.routeFrames().map(r=>r.squadRoute?.points.length)}));
    await ev("document.querySelector('#route-clear').click(); true");
    await sleep(300);
    await ev(`(() => {
      const el = document.querySelector('#route-leader');
      el.value = 'transfer:${PEER_PID}';
      el.dispatchEvent(new Event('change'));
    })()`);
    await sleep(400);
    const mapId = await ev("window.__view.detail.id");
    peer.send({ t: 'map', map: mapId });
    peer.send({ t: 'route', op: 'set', route: {mapId, points:[{x:0,z:0},{x:15,z:25,label:'队长目标'}]} });
    await sleep(600);
    const synced = await ev(`(async () => {
      const state = await window.api.getState();
      const summary = document.querySelector('#route-summary');
      return [summary.classList.contains('following') && !summary.hidden,
        document.querySelector('#route-status').textContent, state.localRoute?.points[1].label];
    })()`);
    check('移交后按队长点序显示，雷达状态使用同一路线', synced?.[0] && synced[1].includes('队长目标') && synced[2] === '队长目标', JSON.stringify(synced));
    await ev("document.querySelector('#route-clear').click(); true");
    await sleep(350);
    check('停止跟随只清本地显示', await ev("!document.querySelector('#route-summary').classList.contains('following')") &&
      peer.routeFrames().at(-1)?.squadRoute?.points[1].label === '队长目标');
    const ground = await ev(`(() => {
      const tasks = __quest.dump.tasks;
      const rescue = tasks.find(t => t.name === '救援行动');
      return { map:rescue.objectives.find(o => o.keyPickup).zones[0].map,
        garage:tasks.find(t=>t.name==='塔科夫屠夫').id,
        ids:[rescue.id, tasks.find(t => t.name === '危机四伏塔科夫').id] };
    })()`);
    await ev("api.selectMap({ key:'ground-zero' })");
    peer.send({ t:'map', map:ground.map });
    peer.send({ t:'quests', ids:ground.ids });
    check('队友单独接取救援行动，科学家钥匙默认局里搜，银行收银机不进入清单', await waitFor(() => ev(`(() => {
      const tiles = [...document.querySelectorAll('#qcarry-body .qcarry-chip')];
      const tile = tiles.find(t => t.dataset.tasks.includes('救援行动'));
      if (!tile?.closest('[data-search=true]') || tiles.some(t => t.dataset.tasks.includes('危机四伏塔科夫'))) return false;
      tile.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));
      return !!document.querySelector('.carry-pop.interactive') && !document.querySelector('.carry-pop .carry-skip');
    })()`), 8000));
    const pickup = await ev(`(() => {
      __view.setPlayer({x:-17,y:31,z:62});
      document.querySelector('#btn-route').click();
      return document.querySelector('#route-status').textContent;
    })()`);
    check('已到楼上不强制折返远处搜钥匙', pickup?.includes('阔剑地雷') && !pickup.includes('科学家尸体'), pickup);
    await ev("document.querySelector('#route-clear').click()");
    const onPath = await ev(`(() => {
      const task = __quest.tasksById.get(${JSON.stringify(ground.ids[0])});
      const {point} = task.objectives.find(o=>o.keyPickup).keyPickup;
      const destination = __quest.tasksById.get(${JSON.stringify(ground.ids[1])}).objectives
        .flatMap(o=>o.zones).find(p=>p.map===${JSON.stringify(ground.map)});
      __view.setPlayer({x:point.x+(point.x-destination.x)*.02, y:point.y, z:point.z+(point.z-destination.z)*.02});
      document.querySelector('#btn-route').click();
      return document.querySelector('#route-status').textContent;
    })()`);
    check('钥匙在前往下个目标的沿途且位于门锁前才优先搜',onPath?.includes('科学家尸体'),onPath);
    await ev("document.querySelector('#route-complete').click()");
    const unlocked = await waitFor(() => ev(
      "document.querySelector('#route-status').textContent.includes('去开门') && __quest.carried.size > 0"));
    check('确认取钥匙后导航到办公室门锁，保留队友进度',unlocked,
      await ev("JSON.stringify({status:document.querySelector('#route-status').textContent, keys:__quest.carried.size,found:__quest.keyRoutes.map(k=>k.found)})"));
    await ev("document.querySelector('#route-clear').click()");
    peer.send({t:'quests',ids:[ground.garage]});
    await sleep(600);
    const guideAt = (x,y,z) => ev(`(() => {
      __view.setPlayer({x:${x},y:${y},z:${z}});
      document.querySelector('#btn-route').click();
      return document.querySelector('#route-status').textContent;
    })()`);
    const upstairs=await guideAt(76.74,24.06,101.42);
    check('中心区正对地下容器时先去银行楼梯',upstairs?.includes('楼梯下车库'),upstairs);
    await ev("document.querySelector('#route-clear').click()");
    const downstairs=await guideAt(82.17,15.48,105.24);
    check('转到车库层后直接导航化学品容器',downstairs?.includes('化学品容器') && !downstairs?.includes('楼梯'),downstairs);
    const localSkip = await ev(`(async () => {
      const $ = s => document.querySelector(s);
      const id = ${JSON.stringify(ground.garage)};
      const count = () => __view.questItems.filter(t => t.id === id).reduce((n,t)=>n+t.spots.length,0);
      const before = count();
      const button = $('#route-inactive');
      const visible = button.getClientRects().length > 0;
      button.click();
      const hidden = count() === 0 && !$('#route-reset-stops').hidden;
      const state = await api.getState();
      const [obj] = [...__quest.peerSkipped];
      const local = !!obj && state.routeResume?.peerSkipped?.includes(obj) && !state.questSkipped?.includes(obj)
        && !state.room.peers.some(p=>p.plan?.hidden?.includes(obj)) && !__quest.completedObjectives.has(obj);
      $('#route-reset-stops').click();
      return { visible, before, hidden, local, restored: count() === before && !__quest.peerSkipped.size };
    })()`);
    check('本机跳过队友子目标隐藏全部刷点，重置排查可恢复且双方进度不变',
      localSkip?.visible && localSkip.before > 1 && localSkip.hidden && localSkip.local && localSkip.restored, JSON.stringify(localSkip));
    await ev("document.querySelector('#route-clear').click()");
    peer.send({ t: 'quests', ids: [] });
    await sleep(600);
    check('关闭任务共享后从选择器移除', await ev("document.querySelector('#quest-peers').hidden"));
    await ev("window.api.setConfig({room:{shareHideout:true}})");
    const materials = await peer.next('peer-hideout');
    check('主动开启后收到设施等级和升级需求，不含本机库存表', materials.id === MY_PID &&
      materials.needs?.rows.length > 0 && !!P.sanitizeHideoutNeeds(materials.needs) &&
      Object.keys(materials.needs).sort().join() === 'levels,mode,rows', materials.needs?.rows.length);
    await ev("window.api.setConfig({room:{shareHideout:false}})");
    check('关闭分享立即撤回', (await peer.next('peer-hideout')).needs === null);
  } finally {
    if (peer) peer.close();
    kill();
    await sleep(600);
    await new Promise((r) => srv.close(r));
    if (!KEEP) {
      for (let i = 0; i < 6; i++) {
        try { fs.rmSync(prof.userData, { recursive: true, force: true }); break; } catch { await sleep(300); }
      }
    } else {
      console.log(`[keep] 临时配置目录: ${prof.userData}`);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  if (failed.length) {
    console.log('失败项：' + failed.map((f) => f.name).join('；'));
    process.exit(1);
  }
})().catch((e) => {
  console.error('验收失败：', e.message);
  process.exit(2);
});
