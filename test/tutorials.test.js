'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lessons, tutorialProgress, tutorialStep, tutorialTarget } = require('../renderer/common/tutorials');
const { SUITES } = require('../tools/verify-all');
test('任务跟做在日志接取或完成后指向同一行任务名，未接时仍指向勾选框', () => {
  const name = {}, row = { querySelector: sel => sel === '.quest-row-name' ? name : null };
  const box = { matches: sel => sel === '.quest-check-hit input', closest: () => row, checked: false };
  assert.equal(tutorialTarget(box).next, box);
  assert.deepEqual(tutorialTarget({...box,checked:true}), { next: name, synced: true, completed: false });
  row.querySelector = sel => sel === '.quest-row-name' ? name : sel === '.quest-row-done.on' ? {} : null;
  assert.deepEqual(tutorialTarget(box), { next: name, synced: false, completed: true });
});

test('旧课程 ID 保留，每一步都配离线实图，实操使用业务控件', () => {
  const old = ['setup','tasks','scan','carry','story','price'];
  assert.deepEqual(lessons.map(([id]) => id), old);
  assert.deepEqual(tutorialProgress([...old, 'old'], '').done, old);
  for (const [id, title, art, caption, steps] of lessons) {
    assert.ok(title && caption && steps.length >= 4);
    assert.ok(fs.existsSync(path.join(__dirname,'../renderer/guides', art + '.png')));
    steps.forEach(({ title, text, event, target }, n) => {
      const shot = fs.readFileSync(path.join(__dirname,'../renderer/guides', 'lesson-' + id + '-' + (n + 1) + '.webp'));
      assert.equal(shot.toString('ascii',8,12), 'WEBP');
      assert.ok(title && text && target && event);
      if (target.includes('apply') || target.includes('quest-row-done')) assert.equal(event, 'read');
      assert.equal(tutorialStep({[id]:n}, id), n);
    });
    for (const bad of [null,-1,3.5,steps.length,'2',{}]) assert.equal(tutorialStep({[id]:bad}, id), 0);
  }
  assert.ok(SUITES.some(s => s.id === 'tutorials' && s.kind === 'spawn'));
});
test('查价与截图图解指向现有开关，区分派遣和建造以及实时和批量识别', () => {
  const copy = id => lessons.find(([key]) => key === id)[4].map(s => s.text).join(' ');
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');
  for (const label of ['战局与交易','识物与资料库刷新','个人交易账本']) {
    assert.ok(html.includes(label) && copy('price').includes(label), label);
  }
  assert.match(copy('price'), /F3.*扣费.*私酒.*带勾.*派遣.*成交与估价.*仪式圈/);
  assert.match(copy('price'), /点线.*藏身处.*补购.*清空/);
  assert.match(copy('story'), /未匹配.*匹配多步/);
  const { footerActions } = require('../renderer/common/recognition-shell');
  for (const live of [true,false]) {
    const label = footerActions('auto','collecting',{live, files:1}).find(a => a.id === 'scan').label;
    assert.ok(copy('scan').includes(label), label);
  }
});

test('教程入口不替玩家提交或绕过识别离开守卫', () => {
  const src = fs.readFileSync(path.join(__dirname,'../renderer/common/tutorials.js'), 'utf8');
  assert.doesNotMatch(src,/api\.|\.submit\(|innerHTML|\.checked\s*=[^=]/);
  assert.match(src,/\.removeEventListener\(/);
  assert.equal(tutorialStep(null,'bad'),0);
});

test('日志同步是任务的默认来源，勾选、截图和完成按钮只用于补记', () => {
  const steps = id => lessons.find(([key]) => key === id)[4];
  const setup = steps('setup')[0].text;
  const tasks = steps('tasks').map(s => s.text).join(' ');
  for (const label of ['切图', '接取', '完成', '失败', '截图文件名']) assert.ok(setup.includes(label), label);
  for (const label of ['自动勾选', '日志识别任务', '重新读取', '无需', '漏记', '失败后重新接取']) {
    assert.ok(tasks.includes(label), label);
  }
  assert.match(tasks,/任务与剧情.*日志识别任务.*同局/);
  assert.match(steps('story')[0].text,/本图要带.*跟踪剧情当前阶段/);
  assert.match(steps('carry')[1].text,/圈号.*小队共享/);
  assert.match(steps('scan')[1].text, /角色页.*进行中.*商人页/);
  const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');
  assert.match(html, /<b>任务清单<\/b>[^<]*接取、完成和失败/);
  assert.match(html, /for="setup-logs"[^>]*>[^<]*切图[^<]*任务同步/);
});
