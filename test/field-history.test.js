'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher');
const { hardDelete } = require('../tools/lib/suite');
const { records, saleFromPush, networkEvent, observation, completedRaids, assignShots } = require('../src/field-events');
const { readHistory } = require('../src/field-history');
const { fieldMapIds, runHistory, createFieldNotes } = require('../src/field-notes');

const root = path.resolve(__dirname, '..');
const start = Date.parse('2026-10-10T08:00:00');
const pad = n => String(n).padStart(2, '0');
function stamp(seconds) {
  const d = new Date(start + Math.round(seconds * 1000));
  return '2026-10-10 ' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':') +
    '.' + String(d.getMilliseconds()).padStart(3, '0');
}
const line = (s, body, type = 'application') => stamp(s) + '|1.4.0|Info|' + type + '|' + body + '\r\n';
const shot = (s, x) => '2026-10-10[' + stamp(s).slice(11, 16).replace(':', '-') + ']_' + x + ', 1, 5_0, 0, 0, 1_0 (0).png';
const connect = role => "TRACE-NetworkGameCreate profileStatus: 'Location: bigmap" + (role ? ', Side: ' + role : '') + "'";
const money = (n, tpl = '5449016a4bdc2d6f028b456f') => ({ _tpl: tpl, upd: { StackObjectsCount: n } });
function mail(id, changes = {}) {
  return { type: 'new_message', message: {
    type: 4, _id: id, dt: start / 1000 - 86400, maxStorageTime: 3600,
    systemData: { soldItem: 'a'.repeat(24), itemCount: 2 },
    items: { data: [money(10), money(5)] }, ...changes,
  } };
}
const push = (s, id) => line(s, 'Received: ' + JSON.stringify(mail(id), null, 2), 'push-notifications');
function fixture(t) {
  const parent = path.join(root, 'output', 'field-work');
  fs.mkdirSync(parent, { recursive: true });
  const logs = fs.mkdtempSync(path.join(parent, 'field-test-'));
  t.after(() => hardDelete(logs));
  const dir = path.join(logs, 'log_2026.10.10_8-00-00_1.4.0');
  const shots = path.join(logs, 'shots');
  for (const folder of [dir, shots]) fs.mkdirSync(folder);
  return {
    dir, options: { logs, shots, mapIds: {bigmap:'customs'}, scanRaids:true, scanNetwork:true, scanSales:true, readPositions:true },
    write: (name, text) => fs.writeFileSync(path.join(dir, name + '.log'), text),
    point(s, x, time = s) {
      const file = path.join(shots, shot(s, x));
      fs.writeFileSync(file, 'synthetic');
      fs.utimesSync(file, start / 1000 + time, start / 1000 + time);
    },
  };
}

test('成交只认完整收款邮件，按原币合并金额，不暴露原邮件 ID 或纳入混币、重复通知类型', () => {
  const sale = saleFromPush(mail('synthetic-id'), 2);
  assert.equal(sale.amount, 15);
  assert.equal(sale.currency, 'RUB');
  assert.equal(sale.qty, 2);
  assert.equal(sale.expiresAt, sale.at + 3600000);
  assert.equal(sale.season, 2);
  assert.doesNotMatch(JSON.stringify(sale), /synthetic-id/);
  const usd = money(7, '5696686a4bdc2da3298b456a');
  assert.equal(saleFromPush(mail('usd', { items:{data:[usd]} })).currency, 'USD');
  for (const data of [[], [money(1), usd], [money(0)], [money(5, 'unknown')], [money(Number.MAX_SAFE_INTEGER), money(1)]]) {
    assert.equal(saleFromPush(mail('bad', { items: {data} })), null);
  }
  assert.equal(saleFromPush({ ...mail('other'), type: 'RagfairOfferSold' }), null);
  assert.equal(saleFromPush(mail('bad', {systemData: {soldItem: 'bad', itemCount: 1}})), null);
});

test('按收到推送的本地毫秒划档，首档前和未知档留空，跨文件重发同一邮件只记一次', t => {
  const {write, options} = fixture(t);
  write('application_000', '\uFEFF' + line(1, 'Session mode: Pve') + line(2.5, 'Session mode: PvpSeason'));
  write('application_001', line(4, 'Session mode: Future') + line(6, 'Session mode: Regular'));
  write('push-notifications_000', 'truncated}\r\n' + push(.8, 'early') + push(2.499, 'one') +
    push(2.5, 'two') + push(5, 'unknown') + push(7, 'three') + line(8, '{"soldItem":'));
  write('push-notifications_001', push(9, 'one'));
  const sales = readHistory({...options, scanRaids:false, scanNetwork:false, readPositions:false}).sales;
  const expected = [['one','pve'], ['two','pvps'], ['three','regular']].map(([id, mode]) => ({
    ...saleFromPush(mail(id), 2), mode,
  }));
  assert.deepEqual(sales, expected);
});

test('截图时间须与本地文件名匹配，按起点含、终点不含归档，交叠时不猜测归属', () => {
  assert.deepEqual(observation(shot(0, 2), start), { x:2, y:1, z:5, yaw:0, at:start });
  for (const time of [start - 2001, start + 65000, NaN]) assert.equal(observation(shot(0, 2), time), null);
  assert.equal(observation('2026-10-10[08-00].png', start), null);
  const raids = [{start:2, end:5, shots:[]}, {start:4, end:7, shots:[]}];
  assignShots(raids, [7,6,5,4,3,2,1].map(at => ({at})));
  assert.deepEqual(raids.map(r => r.shots.map(p => p.at)), [[2,3],[5,6]]);
});

test('换档、重连、缺少结束、超长和地图未知的战局不会带入下一局', () => {
  const events = [{ts:1, type:'network-game-create', raidCode:'bigmap'}, {ts:2, type:'game-started'}];
  const finish = {ts:10, type:'profile-selected'};
  const collect = (rest, map = () => 'customs') => completedRaids([...events,...rest], [], map, () => 'pve');
  for (const type of ['reconnect','session-mode','matching-start','scene-preset']) {
    assert.deepEqual(collect([{ts:4,type},finish]), []);
  }
  assert.deepEqual(collect([]), []);
  assert.deepEqual(collect([{...finish,ts:7200003}]), []);
  assert.deepEqual(collect([finish], () => null), []);
  const transit = collect([{...finish,type:'transit'}])[0];
  assert.equal(transit.end, 10);
  assert.equal(transit.transit, true);
  assert.equal(collect([finish])[0].transit, undefined);
});

test('按配置实际解包到隔离目录，Worker 独立读取截图时间和局内末次统计，只计本局超时', async t => {
  const {write, options, point} = fixture(t);
  const { build } = require('../package.json');
  const filters = [build.files, build.asarUnpack].map(patterns => new FileMatcher(root, root, p => p, patterns).createFilter());
  const dest = path.join(options.logs, 'app.asar.unpacked');
  for (const dir of ['src', 'renderer/common']) {
    fs.mkdirSync(path.join(dest, dir), { recursive:true });
    for (const name of fs.readdirSync(path.join(root, dir))) {
      if (!name.endsWith('.js')) continue;
      const src = path.join(root, dir, name);
      if (filters.every(filter => filter(src, fs.statSync(src)))) fs.copyFileSync(src, path.join(dest, dir, name));
    }
  }
  write('application_000', line(0,'Session mode: Pve') + line(1,connect('Bear')) + line(2,'GameStarted:') + line(30,'GameEnded'));
  const net = (s, body) => line(s, body, 'network-connection');
  write('network-connection_000', net(1,'Timeout') + net(3,'Statistics rtt: 70') + net(4,'Timeout') +
    net(20,'Statistics rtt=42 lose: 0 sent:100 received:9e1') + net(31,'Statistics rtt: 99'));
  write('push-notifications_000', push(8,'example'));
  point(2, 1); point(11, 3); point(30, 8); point(120, 5, 18);
  const result = await runHistory(path.join(dest, 'src', 'field-history.js'), options);
  assert.deepEqual(result, readHistory(options));
  assert.equal(result.sales.length, 1);
  assert.equal(result.raids.length, 1);
  const [raid] = result.raids;
  assert.equal(raid.role, 'pmc');
  assert.equal(raid.mode, 'pve');
  assert.deepEqual(raid.shots.map(p => p.x), [1,3]);
  assert.deepEqual(raid.network, { rtt:42, lose:0, sent:100, received:90, timeouts:1 });
  assert.doesNotMatch(JSON.stringify(result), /synthetic|\.png|\.log|example/);
  assert.equal(networkEvent([...records(net(3, 'Statistics invalid'))][0]), null);
  assert.equal(networkEvent([...records(net(4, 'Statistics rtt: 0'))][0]).stats.lose, null);
});

test('个人速度只取同档明确 PMC，角色缺失、Scav 与异档不能补足样本', t => {
  const {write, options, point} = fixture(t);
  let text = '';
  function raid(index, mode, side, speed) {
    const s = index * 200 + 5;
    text += line(s-2, 'Session mode: ' + mode) + line(s-1, connect(side)) + line(s, 'GameStarted:') + line(s+181, 'GameEnded');
    for (let dt = 0; dt <= 180; dt += 10) point(s+dt, dt*speed);
  }
  raid(0,'Pve','Bear',3);
  raid(1,'Pve',null,5);
  raid(2,'Pve','Savage',5);
  raid(3,'Regular','Usec',4);
  write('application_000', text);
  assert.deepEqual(readHistory(options).profiles, { pve:null, regular:null });
  raid(4,'Pve','Usec',3);
  write('application_000', text);
  assert.deepEqual(readHistory(options).profiles, {
    pve:{samples:6,games:2,speed:3,slow:3,fast:3,byMap:{customs:{samples:6,games:2,speed:3,slow:3,fast:3}}}, regular:null,
  });
});

test('无法完整判断切档时跳过该会话，旧版无模式日志仍按网关识别', t => {
  const {write, options, dir} = fixture(t);
  write('backend_000', 'https://gw-pve.escapefromtarkov.com/synthetic');
  write('push-notifications_000', push(12, 'via-gateway'));
  assert.equal(readHistory(options).sales[0].mode, 'pve');
  write('backend_001', 'https://gw-pvp.escapefromtarkov.com/synthetic');
  assert.deepEqual(readHistory(options).sales, []);
  write('application_000', line(0, 'Session mode: Pvp'));
  write('application_001', '');
  fs.truncateSync(path.join(dir, 'application_001.log'), 32 * 1024 * 1024 + 1);
  const result = readHistory(options);
  assert.equal(result.partial, true);
  assert.deepEqual(result.sales, []);
});

function service(extra = {}, respond = (_, data) => data) {
  let time = 0;
  const config = {logsPath:'logs', screenshotsPath:'shots', ...extra};
  const calls = [];
  const data = {
    available:true, partial:false,
    sales:[{mode:'regular'}, {mode:'pvps'}],
    raids:['pve','regular'].map(mode => ({mode, shots:[{x:1}], network:{rtt:7}})),
    profiles:{pve:{speed:3}},
  };
  const notes = createFieldNotes({ getOptions:() => config, now:() => time,
    run:arg => { calls.push(arg); return respond(arg, data); } });
  const query = (section, mode = 'pve', refresh = false) => notes.query({mode,section,refresh});
  return { config, calls, query, clear:notes.clear, tick:ms => { time += ms; } };
}

test('活动图使用独立 ID，查询拒绝未知入口、无效模式，关闭功能及目录未配时不启动 Worker', async () => {
  const ids = fieldMapIds({getByRaidCode:code => ({id:code})});
  assert.equal(ids.factory_event, 'factory_event');
  assert.equal(ids.factory4_day, 'factory4_day');
  const {query,calls,config} = service({fleaLedger:false, raidReview:false, raidNetwork:false});
  await assert.rejects(query('other'), /无效/);
  await assert.rejects(query('sales','other'), /无效/);
  await assert.rejects(query('sales',['pve']), /无效/);
  assert.equal((await query('sales')).available, false);
  assert.equal((await query('raids')).available, false);
  Object.assign(config, {raidReview:true, personalEta:false});
  assert.equal((await query('profile')).available, false);
  config.logsPath = '';
  assert.equal((await query('raids')).available, false);
  assert.equal(calls.length, 0);
});

test('请求按用途最少读取，网络模式不枚举截图，个人估时不泄露关闭的回顾和网络', async () => {
  const {query,calls,config} = service({raidReview:false, personalEta:false});
  const result = await query('raids');
  assert.deepEqual(result.raids, [{mode:'pve', shots:[], network:{rtt:7}}]);
  assert.equal(result.profile, null);
  assert.equal(calls[0].shots, '');
  assert.equal(calls[0].readPositions, false);
  assert.equal(calls[0].scanSales, false);
  Object.assign(config, {raidNetwork:false, personalEta:true});
  const profile = await query('profile');
  assert.equal(profile.profile.speed, 3);
  assert.deepEqual(profile.raids, []);
  assert.equal(calls[1].shots, 'shots');
  assert.equal(calls[1].scanNetwork, false);
  config.raidReview = true;
  assert.equal((await query('raids')).raids[0].network, null);
  assert.deepEqual((await query('sales','pvps')).sales, [{mode:'pvps'}]);
  const sale = calls.at(-1);
  assert.equal(sale.scanSales, true);
  assert.equal(sale.scanNetwork || sale.scanRaids || sale.readPositions, false);
  assert.equal(sale.shots, '');
});

test('同批并发合并但按档过滤，回顾和速度复用一分钟，账本独立，刷新及清空失效', async () => {
  const {query,calls,tick,clear} = service();
  const [a,b,c] = await Promise.all([query('profile'), query('raids','regular',true), query('raids')]);
  assert.equal(calls.length, 1);
  assert.deepEqual(a.raids, []);
  assert.equal(b.profile, null);
  assert.equal(b.raids[0].mode, 'regular');
  assert.equal(c.raids[0].mode, 'pve');
  tick(59999);
  await query('raids');
  assert.equal(calls.length, 1);
  await query('sales','regular');
  tick(1);
  await query('raids');
  await query('sales','pvps');
  assert.equal(calls.length, 3);
  await query('raids','pve',true);
  clear();
  await query('profile');
  assert.equal(calls.length, 5);
});

test('更换目录、关闭功能或清空时丢弃在途结果，Worker 失败后可立即重试', async () => {
  for (const change of [
    s => { s.config.logsPath = 'other'; }, s => { s.config.screenshotsPath = 'other'; },
    s => { s.config.raidReview = false; }, s => s.clear(),
  ]) {
    const s = service();
    const pending = s.query('raids');
    change(s);
    assert.equal((await pending).available, false);
  }
  let failed = false;
  const s = service({}, (_, data) => {
    if (!failed) { failed = true; throw Error('fixture'); }
    return data;
  });
  assert.equal((await s.query('raids')).partial, true);
  assert.equal((await s.query('raids')).available, true);
  assert.equal(s.calls.length, 2);
});
