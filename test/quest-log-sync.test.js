'use strict';

/**
 * 任务栏「日志识别任务」：默认开，实时监听 push-notifications，按模式同步任务栏/任务线。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('日志识别只留在设置，任务栏不再挤占标题行', () => {
  const html = read('renderer/map.html');
  const css = read('renderer/map.css');
  assert.doesNotMatch(html, /id="quest-log-sync"/);
  assert.match(html, /id="set-log-sync"/);
  assert.doesNotMatch(html, /id="quest-badge"/, '旧数字角标还在');
  assert.doesNotMatch(css, /\.quest-badge\b/, '旧角标样式还在');
  const js = read('renderer/map.js');
  assert.doesNotMatch(js, /quest-badge/, '旧角标代码还在');
});

test('默认 logSync=true，按钮可暂停，主进程广播按模式快照', () => {
  const js = read('renderer/map.js');
  const main = read('main.js');
  assert.match(js, /logSync: true/, '默认没开');
  assert.match(js, /function applyQuestLogProgress/, '没有应用日志快照');
  assert.match(js, /quest\.ui\.logSync === false/, '没有按开关拦截');
  assert.match(js, /api\.questLogSync\(\)/, '按钮没有手动重扫');
  assert.match(main, /logSync: true/, '主进程默认配置没开');
  assert.match(main, /new QuestLogWatcher/, '没有实时监听');
  assert.match(main, /broadcast\(\{ questLogProgress, questReset \}\)/, '没有广播任务快照');
  assert.match(read('preload.js'), /questLogSync: \(\) => ipcRenderer\.invoke\('quest:log-sync'\)/, 'preload 没接 IPC');
});

/**
 * 设置页「目录」卡片里也放一份日志识别控件（用户 2026-12-01）：
 * 「在目录内，画条线，然后添加日志识别任务的开关按钮、我转生了按钮、刷新」。
 *
 * 为什么要有：换日志目录的时候顺手就能开/关、重读、标记转生，
 * 不用再跑回任务栏那个小按钮上找。两处开关必须共用同一份状态，否则会显示打架。
 */
test('设置页按目录、任务与剧情、角色档案分组提供日志识别和转生管理', () => {
  const html = read('renderer/map.html');
  const dirs = html.indexOf('<h3>游戏目录与截图键</h3>');
  const start = html.indexOf('<h3>任务与剧情</h3>');
  assert.ok(dirs > 0 && dirs < start, '先配置游戏目录，再开启任务同步');
  const paths = html.slice(dirs, html.indexOf('</section>', dirs));
  assert.match(paths, /id="set-logs"/);
  assert.match(paths, /id="set-shots"/);
  const card = html.slice(start, html.indexOf('</section>', start));
  assert.match(card, /id="set-log-sync"[^>]*class="ql-sync active"[^>]*>日志识别任务：开</, '没有日志识别开关（或默认没开）');
  assert.match(card, /id="set-log-refresh"[^>]*>重新读取</, '没有「重新读取」按钮');
  assert.match(card, /id="settings-profile-link"[^>]*>前往角色与档案设置/);
  assert.match(html, /data-settings-panel="levels"[^]*?id="set-log-prestige"[^>]*>转生管理</);
  assert.match(card, /id="set-log-state"/, '没有状态行（读没读到日志得能看见）');
  assert.equal(html.match(/id="set-log-sync"/g).length, 1);
});

test('仅设置页提供日志识别任务开关', () => {
  const js = read('renderer/map.js');
  // 两个按钮都走 toggleLogSync，不要复制一份逻辑
  assert.match(js, /const toggleLogSync = async \(\) => \{/, '没有统一的开关函数');
  assert.doesNotMatch(js, /logSyncBtn/);
  assert.match(js, /if \(setLogSyncBtn\) setLogSyncBtn\.addEventListener\('click', toggleLogSync\);/, '设置页按钮没接统一逻辑');
  // 两处按钮的亮/灭必须由同一个函数画
  assert.match(js, /const sbtn = \$\('#set-log-sync'\);/, '设置页按钮没有同步状态');
  assert.match(js, /sbtn\.textContent = on \? '日志识别任务：开' : '日志识别任务：关';/, '设置页按钮文案不跟状态走');
});

test('主进程的快照带上事件条数，设置页才能显示"读到了多少"', () => {
  const main = read('main.js');
  assert.match(main, /questLogProgress = \{ at: Date\.now\(\), count: questLogEvents\.length, modes \};/, '快照里没有 count');
  const js = read('renderer/map.js');
  assert.match(js, /function paintLogState\(\)/, '没有状态行渲染函数');
  assert.match(js, /条任务事件/, '状态行没显示条数');
});
