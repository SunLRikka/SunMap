'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createScanJobs, wireScanStatus } = require('../renderer/common/ocr-scan-jobs');

const finish = () => new Promise(resolve => setImmediate(resolve));

test('自动分类只等待运行中的作业，保留待核对结果，取消和失败也会解除等待', async () => {
  const jobs = createScanJobs({ makeId: () => 'scan' });
  jobs.start('stash', 'pve', async () => ({ rows: [1] }));
  await finish();
  const previous = jobs.get('stash');
  assert.equal(jobs.waitForRunning(), null);
  let end, fail, continued = false;
  jobs.start('task', 'pve', () => new Promise(resolve => { end = resolve; }), 'story');
  jobs.start('hideout', 'pve', () => new Promise((_, reject) => { fail = reject; }));
  const waiting = jobs.waitForRunning().then(() => { continued = true; });
  end(null);
  await finish();
  assert.equal(continued, false);
  fail(new Error('测试失败'));
  await waiting;
  assert.equal(jobs.waitForRunning(), null);
  assert.equal(jobs.get('stash'), previous);
  assert.equal(previous.phase, 'ready');
  assert.equal(jobs.get('hideout').phase, 'error');
});

test('a non-Error rejection releases its scan entry and does not interfere with another entry', async () => {
  let serial = 0;
  const jobs = createScanJobs({ makeId: () => String(++serial) });
  assert.equal(jobs.start('stash', 'pve', async () => { throw null; }), true);
  assert.equal(jobs.start('task', 'regular', async () => ({ items: [] })), true);
  await finish();
  assert.equal(jobs.get('task').phase, 'ready');
  assert.equal(jobs.get('stash').phase, 'error');
  assert.equal(jobs.get('stash').error, '识别失败');
  assert.equal(jobs.start('stash', 'pve', async () => null), true);
  await finish();
  assert.equal(jobs.get('stash'), undefined);
  assert.equal(jobs.get('task').phase, 'ready');
});


test('opening review prevents discarding that result while other entries stay independent', async t => {
  function element() {
    const events = new Map();
    return { children: [], append(...children) { this.children.push(...children); },
      setAttribute() {}, addEventListener(type, listener) { events.set(type, listener); },
      click() { if (!this.disabled) return events.get('click')?.(); } };
  }
  const originalDocument = globalThis.document;
  globalThis.document = { createElement: element, body: element() };
  t.after(() => { globalThis.document = originalDocument; });
  const jobs = createScanJobs({ makeId: () => 'scan' });
  let finishReview, reviews = 0;
  const panel = wireScanStatus(jobs, () => {
    reviews++;
    return new Promise(resolve => { finishReview = resolve; });
  });
  jobs.start('stash', 'pve', async () => ({ items: [] }));
  jobs.start('task', 'pve', async () => ({ items: [] }));
  await finish();
  const [,, discardTask] = panel.children[0].children;
  const [, review, discard] = panel.children[2].children;
  const opening = review.click();
  assert.equal(review.disabled, true);
  assert.equal(discard.disabled, true);
  review.click();
  discard.click();
  assert.equal(reviews, 1);
  assert.equal(jobs.get('stash').phase, 'ready');
  discardTask.click();
  assert.equal(jobs.get('task'), undefined);
  finishReview();
  await opening;
  // 自动分类收起后独占核对入口，原有结果和随后完成的队列结果都应保留。
  const inline = panel.children.at(-1);
  let restores = 0;
  panel.setInline('自动分类', 'running', () => restores++);
  assert.equal(panel.children[2].hidden, true);
  assert.equal(inline.children[1].textContent, '查看进度');
  jobs.start('task', 'pve', async () => ({ items: [] }), 'story');
  await finish();
  assert.equal(panel.children[0].hidden, true);
  panel.setInline('自动分类', 'ready', () => restores++);
  assert.equal(inline.children[1].textContent, '核对结果');
  assert.equal(restores, 0);
  inline.children[1].onclick();
  assert.equal(restores, 1);
  panel.setInline('');
  assert.equal(inline.hidden, true);
  assert.equal(panel.children[0].hidden, false);
  assert.equal(panel.children[2].hidden, false);
  assert.equal(jobs.get('task').tab, 'story');
  discard.click();
  assert.equal(jobs.get('stash'), undefined);
  discardTask.click();
  assert.equal(panel.hidden, true);
});
