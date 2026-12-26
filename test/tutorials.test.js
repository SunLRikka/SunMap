'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { lessons, tutorialProgress, tutorialStep } = require('../renderer/common/tutorials');
const { SUITES } = require('../tools/verify-all');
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
test('教程入口不替玩家提交或绕过识别离开守卫', () => {
  const src = fs.readFileSync(path.join(__dirname,'../renderer/common/tutorials.js'), 'utf8');
  assert.doesNotMatch(src,/api\.|\.submit\(|innerHTML|\.checked\s*=[^=]/);
  assert.match(src,/\.removeEventListener\(/);
  assert.equal(tutorialStep(null,'bad'),0);
});
