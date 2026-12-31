'use strict';

/**
 * 配置落盘不能挡事件循环 + 卡顿探针。
 *
 * 用户反馈（2026-11-11）："展开任务和缩小任务还是会卡死"、"点击之后，整个鼠标键盘失灵 1 秒"。
 * 排查结论：`config:set` 是每一次交互（勾选任务 / 切筛选 / 开合面板 / 拖透明度）都会走的路径，
 * 而它以前是 `fs.writeFileSync` —— 配置又落在用户选的盘上（机械盘 / 网络盘 / 被杀软实时扫描），
 * 一次同步写盘就能把主进程卡几百毫秒到一秒。主进程一卡，整个窗口的鼠标键盘事件全排队，
 * 表现就是"点一下，整台机器卡死一秒，然后自己好了"，且与点哪儿、雷达开不开都无关。
 *
 * 这里把三条约束钉住：
 *   1. 主进程不许再同步写 SETTINGS_FILE（退出兜底那一处除外）；
 *   2. 改动要合并（同一轮多次改动只落一次盘），且"写的过程中又改了"要能补上；
 *   3. 卡顿探针要在（主进程心跳 + 渲染层 longtask），否则下次再卡还是只能猜。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf-8');
const mapJs = fs.readFileSync(path.join(ROOT, 'renderer', 'map.js'), 'utf-8');

/** 截出某个函数体（从 `function 名字` 到下一个顶格的 `}`），避免断言被别处的代码误伤 */
function body(src, name) {
  const at = src.indexOf(`function ${name}(`);
  if (at < 0) return '';
  const end = src.indexOf('\n}', at);
  return src.slice(at, end < 0 ? at + 2000 : end + 2);
}

test('连续编辑合并，写入期间的新内容在下一轮异步写入', async () => {
  const { createSettingsWriter } = require('../src/settings-writer');
  const tasks = new Set(), writes = [];
  let body = 'a', finish;
  const writer = createSettingsWriter({
    serialize: () => body, log: assert.fail, writeSync: assert.fail,
    schedule(fn) { tasks.add(fn); return fn; }, cancel: fn => tasks.delete(fn),
    write(file, text) { writes.push(text); return new Promise(resolve => { finish = resolve; }); },
  });
  writer.request();
  body = 'b';
  writer.request();
  assert.deepEqual(writes, []);
  assert.equal(tasks.size, 1);
  const pending = [...tasks][0]();
  body = 'c';
  writer.request();
  assert.equal(tasks.size, 0);
  finish();
  await pending;
  assert.equal(tasks.size, 1);
  const next = [...tasks][0]();
  finish();
  await next;
  assert.deepEqual(writes, ['b', 'c']);
  assert.equal(tasks.size, 0);
  writer.flush();
});

test('退出前要把没落盘的改动同步补上（否则刚改完就关会丢配置）', () => {
  assert.match(body(main, 'flushSettingsSync'), /settingsWriter\.flush\(\)/);
  const quit = main.slice(main.indexOf("app.on('before-quit'"), main.indexOf("app.on('before-quit'") + 600);
  assert.match(quit, /flushSettingsSync\(\)/, 'before-quit 里没调用 flushSettingsSync');
});

test('broadcast 落 state.json 也要异步（它在每次 config:set 的路径上）', () => {
  const at = main.indexOf('function broadcast(patch)');
  assert.ok(at > 0, '找不到 broadcast');
  const fn = main.slice(at, main.indexOf('\n}', at) + 2);
  const code = fn.replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/writeFileSync/.test(code), 'broadcast 还在同步写 state.json —— 每次点击都会走这条路');
  assert.match(code, /fs\.promises\.writeFile\(/, 'state.json 没改成异步写');
});

test('config:set 慢的时候要能报出是哪一段慢', () => {
  assert.match(main, /\[slow\] config:set 分段/, '没有分段计时，卡了也不知道卡在哪一步');
  const at = main.indexOf("ipcMain.handle('config:set'");
  const end = main.indexOf("ipcMain.handle('room:test'", at);
  assert.ok(end > at);
  const fn = main.slice(at, end);
  assert.match(fn, /const tStart = Date\.now\(\)/, 'config:set 没有起点计时');
  assert.match(fn, /const tSave = Date\.now\(\)/, '没量 saveSettings 那段');
  assert.match(fn, /const tEnd = Date\.now\(\)/, '没量结尾');
});

test('卡顿探针在：主进程心跳 + 渲染层 longtask', () => {
  // 主进程：每 100ms 心跳一次，迟到超过 300ms 就写 app.log
  const wd = body(main, 'startLagWatchdog');
  assert.match(wd, /setInterval\(/, '主进程没有心跳定时器');
  assert.match(wd, /\[lag\] 主进程事件循环卡了/, '主进程卡顿没有日志');
  assert.match(wd, /startLagWatchdog\(\)/, '探针函数写了但没人启动');
  assert.ok(main.includes('startLagWatchdog();'), 'app.whenReady 里没有启动探针');

  // 渲染层：longtask 观察器。阈值 2026-11-11 从 300ms 降到 150ms ——
  // 用户报的"点一下卡一下"实测是 55~95ms 的整表重画，300ms 的阈值把它们全漏掉了。
  // 150ms 仍然远高于正常操作（勾选 ~44ms、展开任务行 ~7ms、缩放 ~6ms/帧），不会刷屏。
  assert.match(mapJs, /entryTypes: \['longtask'\]/, '渲染层没有 longtask 观察器');
  assert.match(mapJs, /\[lag\] 渲染层长任务/, '渲染层长任务没有日志');
  assert.match(mapJs, /e\.duration >= 150/, '渲染层阈值不是 150ms（正常操作会刷屏）');
  // 逐次点击计时：够不上长任务、但人手明显有感的那一档（60ms）也要能留痕，
  // 而且日志里要带被点的元素，否则又变成"知道卡了不知道卡在哪"。
  assert.match(mapJs, /\[jank\] 点击 /, '没有逐次点击计时');
  assert.match(mapJs, /addEventListener\('click'[\s\S]{0,80}true\)/, '点击探针没挂在 capture 阶段（会漏掉目标自己的监听器耗时）');
});

test('设置序列化异常保留待保存状态，定时和退出重试均可恢复', async () => {
  const { createSettingsWriter } = require('../src/settings-writer');
  const saved = [], logs = [];
  let fail = true;
  const writer = createSettingsWriter({ file: 'synthetic', schedule: () => ({}), cancel() {},
    serialize() { if (fail) throw Error('serialization'); return 'ok'; },
    write: async (_, body) => saved.push(body), writeSync: (_, body) => saved.push(body),
    log: msg => logs.push(msg) });
  writer.request();
  await writer.pump();
  writer.flush();
  assert.equal(logs.length, 2);
  assert.equal(logs[0], logs[1]);
  assert.match(logs[0], /序列化失败.*serialization/);
  assert.deepEqual(saved, []);
  fail = false;
  await writer.pump();
  writer.request();
  writer.flush();
  assert.deepEqual(saved, ['ok', 'ok']);
});
