'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { bindMapChoice } = require('../renderer/common/map-choice');
const { needsCarryClearance } = require('../renderer/common/carry-clearance');
const { carryGestures } = require('../renderer/common/carry-grid');

function fixture() {
  const win = Object.assign(new EventTarget(), { innerWidth: 640, innerHeight: 420 });
  let redraw;
  win.MutationObserver = class {
    constructor(fn) { redraw = fn; }
    observe() {}
  };
  const doc = Object.assign(new EventTarget(), { defaultView: win, createElement: () => new El() });
  class El extends EventTarget {
    ownerDocument = doc;
    children = [];
    dataset = {};
    style = {};
    hidden = true;
    classList = new Set();
    offsetWidth = 216;
    offsetHeight = 100;
    setAttribute(k, v) { this[k] = v; }
    removeAttribute(k) { delete this[k]; }
    contains(el) { return el === this || this.children.includes(el); }
    replaceChildren(...children) { this.children = children; }
    focus() {}
    scrollIntoView() {}
    getBoundingClientRect() { return { left: 414, right: 630, top: 40, bottom: 150, width: 216 }; }
    send(type, patch = {}) {
      const e = Object.assign(new Event(type, { cancelable: true }), patch);
      this.dispatchEvent(e);
      return e.defaultPrevented;
    }
  }
  El.prototype.key = function (key) { return this.send('keydown', { key }); };
  const select = Object.assign(new El(), { title: '切换地图', selectedIndex: 1, value: 'a',
    options: [{ value:'', textContent:'请选择' }, { value:'a', textContent:'海关', title:'本图任务', selected:true },
      { value:'b', textContent:'森林', title:'队友 <A>\n共同支线 2' }] });
  const list = Object.assign(new El(), { id: 'list' }), hint = Object.assign(new El(), { id: 'hint' });
  doc.createElement = () => {
    const el = new El();
    el.classList.remove = el.classList.delete;
    return el;
  };
  let changes = 0;
  select.addEventListener('change', () => changes++);
  bindMapChoice(select, list, hint);
  return { select, list, hint, doc, redraw, changes: () => changes };
}

test('地图列表悬停按纯文字显示统计和队友名，更新计数不误切地图，点击只派发一次 change', () => {
  const { select, list, hint, redraw, changes } = fixture();
  select.send('pointerenter');
  assert.equal(hint.textContent, '本图任务');
  assert.equal(select.send('mousedown', { button: 0 }), true);
  select.send('click');
  select.send('pointerleave');
  assert.equal(select.title, '切换地图');
  assert.equal(list.hidden, false);
  list.children[2].onpointerenter();
  assert.equal(hint.textContent, '队友 <A>\n共同支线 2');
  assert.equal(hint.style.left, '190px');
  assert.equal(select.selectedIndex, 1);
  select.options[2].title = '剧情 3';
  redraw();
  assert.equal(hint.textContent, '剧情 3');
  assert.equal(changes(), 0);
  list.children[2].onclick();
  assert.equal(select.selectedIndex, 2);
  assert.equal(changes(), 1);
  assert.ok(list.hidden && hint.hidden);
});

test('地图键盘预览可以取消，Tab、失焦和外部按下会收起，回车才切图', () => {
  const { select, list, hint, doc, changes } = fixture();
  select.key('Enter');
  select.key('End');
  assert.equal(select['aria-activedescendant'], 'list-2');
  assert.equal(select.key('Escape'), true);
  assert.equal(select.key('Escape'), false);
  assert.equal(select.selectedIndex, 1);
  select.key(' ');
  select.key('Home');
  assert.equal(select['aria-activedescendant'], 'list-1');
  assert.equal(select.key('Tab'), false);
  assert.ok(list.hidden && hint.hidden);
  select.key('ArrowDown');
  select.send('blur');
  assert.ok(list.hidden);
  select.key('F4');
  doc.dispatchEvent(new Event('pointerdown'));
  assert.ok(list.hidden);
  assert.equal(changes(), 0);
  select.key('Enter');
  select.key('ArrowDown');
  select.key('Enter');
  assert.equal(changes(), 1);
  assert.equal(select.selectedIndex, 2);
  assert.equal(select['aria-expanded'], 'false');
});

test('左侧任务卡只避让相交的顶部清单和顺路摘要，贴边、隐藏、已下移和短卡不误判', () => {
  const card = { left: 12, right: 372, top: 540, height: 560 };
  const middle = { left: 500, right: 980, top: 10, bottom: 320, width: 480, height: 310 };
  const collide = { ...middle, left: 371 };
  assert.equal(needsCarryClearance(card, 12, [middle]), false);
  assert.equal(needsCarryClearance(card, 12, [{ ...middle, left: 372 }]), false);
  assert.equal(needsCarryClearance(card, 12, [collide]), true);
  assert.equal(needsCarryClearance(card, 12, [middle, collide]), true);
  assert.equal(needsCarryClearance(card, 12, [{ ...collide, width: 0 }]), false);
  assert.equal(needsCarryClearance({ ...card, height: 40 }, 12, [{ ...collide, top: 60 }]), false);
  const css = fs.readFileSync('renderer/map.css', 'utf8');
  assert.match(css, /\.info-card\[data-clear-carry\]\s*\{ grid-area: 1 \/ 1 \/ -1 \/ -1/);
});

test('清单鼠标示意图分别高亮左键、滚轮、右键并提供读屏名称，无中键动作则省略', () => {
  const before = global.document;
  try {
    global.document = { createElement: () => ({ children: [], append(x) { this.children.push(x); } }) };
    const icons = carryGestures('代带').children;
    assert.deepEqual(icons.map(el => el.children[0]), ['名称复制 · 图片查资料', '代带', '详情']);
    for (const [i, key] of ['左键', '中键', '右键'].entries()) {
      assert.ok(icons[i].innerHTML.includes('aria-label="鼠标' + key + '"'));
      assert.equal(icons[i].innerHTML.match(/fill="currentColor"/g).length, 1);
    }
    assert.equal(carryGestures(false).children.length, 2);
  } finally {
    if (before === undefined) delete global.document;
    else global.document = before;
  }
});
