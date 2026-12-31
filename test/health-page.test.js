'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { healthReactions, createHealthCycle, PARTS } = require('../src/health-page');
const { readHealthPage } = require('../src/health-page-reader');
const { readDigits } = require('../src/health-digits');

const hp = (id, current, max = PARTS[id]?.[1]) => ({ id, current, max });
const reaction = item => healthReactions([item])[0];

test('七个部位、三档上限和吃喝差分都能到达，插画文件完整且不重复', () => {
  const art = new Set();
  function check(item, expected) {
    assert.equal(item.art, 'page-' + expected);
    const bytes = fs.readFileSync(path.join(__dirname, '../renderer/mascots', item.art + '.png'));
    assert.equal(bytes.readUInt32BE(16), 224);
    assert.equal(bytes.readUInt32BE(20), 224);
    assert.equal(bytes[25], 6);
    art.add(require('node:crypto').createHash('sha256').update(bytes).digest('hex'));
  }
  for (const [id, [name, normal, part]] of Object.entries(PARTS)) {
    const black = reaction(hp(id, 0));
    check(black, part);
    assert.ok(black.label.includes(name + '损毁'));
    assert.equal(reaction(hp(id, normal)), undefined);
    assert.equal(reaction(hp(id, 2)).art, black.art);
  }
  check(reaction(hp('rightArm', 28)), 'heart');
  check(reaction({ id: 'stomach', state: 'red' }), 'shock');
  for (const [max, tier] of [[46, 'low'], [45, 'mid'], [27, 'high']]) {
    const full = reaction(hp('leftArm', max, max));
    check(full, 'limit-' + tier);
    assert.ok(full.label.includes(`${max}/60`));
    check(reaction(hp('leftArm', max - 1, max)), 'repair-' + tier);
    check(reaction(hp('leftArm', 1, max)), 'damage-' + tier);
  }
  for (const [id, prefix, normal] of [['water', 'water', 'drink'], ['energy', 'food', 'eat']]) {
    check(reaction(hp(id, 31, 100)), normal);
    for (const [current, state] of [[30, 'low'], [10, 'mid'], [0, 'empty']]) {
      check(reaction(hp(id, current, 100)), prefix + '-' + state);
    }
  }
  const combined = healthReactions([{ ...hp('water', 95, 100), x: 280, y: 900 }, { ...hp('energy', 110, 110), x: 480, y: 900 }]);
  assert.equal(combined.length, 1);
  assert.equal(combined[0].x, 380);
  assert.equal(combined[0].span, 200);
  check(combined[0], 'full');
  assert.equal(art.size, 27);
});

test('全显保留普通吃喝，单项轮换只提示异常，同档按剩余比例排序', () => {
  const readings = [hp('leftArm', 27, 27), hp('energy', 0, 110), hp('water', 100, 100), hp('rightLeg', 0),
    hp('stomach', 6), hp('head', 7), hp('chest', 1)];
  const urgent = ['chest', 'head', 'energy', 'rightLeg', 'stomach', 'leftArm'];
  assert.deepEqual(healthReactions(readings).map(a => a.id), [...urgent, 'water']);
  assert.deepEqual(healthReactions(readings, false).map(a => a.id), urgent);
  const full = [hp('leftArm', 0), hp('water', 100), hp('energy', 110, 110)];
  assert.deepEqual(healthReactions(full).map(a => a.id), ['leftArm', 'supplies']);
  assert.deepEqual(healthReactions(full, false).map(a => a.id), ['leftArm']);
  assert.equal(reaction(hp('energy', 11, 110)).art, 'page-food-mid');
  assert.equal(reaction(hp('water', 23)).art, 'page-water-low');
  assert.equal(reaction(hp('rightArm', 61, 61)), undefined);
  assert.equal(reaction(hp('chest', 75, 75)), undefined);
  assert.deepEqual(healthReactions([hp('water', -1), hp('energy', 201), hp('unknown', 1), hp('leftLeg', 1, 0)]), []);
  assert.equal(reaction({ id: 'rightLeg', state: 'black' }).label, '右腿损毁');
});

test('轮换按部位而非下标，跳过恢复项，新增或再恶化的紧急状态重新优先', () => {
  const cycle = createHealthCycle();
  let fileCreatedAt = 100;
  const select = (...list) => cycle.next(healthReactions(list), { fileCreatedAt: fileCreatedAt += 1000 })?.id;
  const arm = hp('leftArm', 0), leg = hp('leftLeg', 0), water = hp('water', 9), food = hp('energy', 0);
  assert.equal(select(arm, leg, water), 'leftArm');
  assert.equal(select(leg, water), 'leftLeg');
  assert.equal(select(leg, water, food), 'energy');
  assert.equal(select(leg, water, food), 'water');
  assert.equal(select(leg, water, food), 'energy');
  assert.equal(select(hp('energy', 19), arm, water), 'leftArm');
  assert.equal(select(food, arm, water), 'energy');
  assert.equal(select(), undefined);
  assert.equal(select(food, water), 'energy');
});

test('间隔达到 15 秒、时间回退、切战局、地图或模式都重新开始', () => {
  const items = healthReactions([hp('leftLeg', 0), hp('rightArm', 0)]);
  for (const changed of [{ fileCreatedAt: 16000 }, { fileCreatedAt: 900 }, { session: 'new' },
    { map: 'new' }, { mode: 'new' }, { startedAt: 1 }]) {
    const cycle = createHealthCycle();
    assert.equal(cycle.next(items, { fileCreatedAt: 1000 }), items[0]);
    assert.equal(cycle.next(items, { fileCreatedAt: 2000, ...changed }), items[0]);
  }
  const cycle = createHealthCycle();
  cycle.next(items, { fileCreatedAt: 1000 });
  assert.equal(cycle.next(items, { fileCreatedAt: 15999 }), items[1]);
});

// 独立手绘的 7×10 点阵，避免用游戏字体、解包图或用户截图作为测试依赖。
const font = {
  0: [62, 65, 67, 69, 73, 73, 81, 97, 65, 62],
  1: [8, 24, 40, 8, 8, 8, 8, 8, 8, 62],
  3: [127, 2, 4, 8, 30, 1, 1, 1, 1, 126],
  5: [127, 64, 64, 64, 126, 1, 1, 1, 1, 126],
  6: [63, 64, 64, 64, 126, 65, 65, 65, 65, 62],
  8: [62, 65, 65, 65, 62, 65, 65, 65, 65, 62],
  '/': [1, 2, 2, 4, 8, 8, 16, 32, 32, 64],
};
function drawText(text) {
  return Array.from({ length: 10 }, (_, row) => [...text].flatMap(c =>
    Array.from({ length: c === '1' ? 6 : 8 }, (_, i) => font[c][row] & ((c === '1' ? 32 : 64) >> i) ? 255 : 0)).slice(0, -1));
}
const positions = { head: [457, 224], chest: [328, 322], rightArm: [162, 402], leftArm: [494, 402],
  rightLeg: [207, 564], leftLeg: [447, 564], stomach: [328, 402] };
function fakePage(parts) {
  const width = 1920, height = 1080, pixels = Buffer.alloc(width * height * 4);
  for (const [id, { text, fill = 1, cross = false, shift = 0 }] of Object.entries(parts)) {
    const [cx, cy] = positions[id];
    const plot = (x, y, color) => pixels.writeUInt32LE(color, ((cy + shift + y) * width + cx + x) * 4);
    for (let y = -4; y <= 4; y++) for (let x = -61; x < -61 + 122 * fill; x++) plot(x, y, 0xff009900);
    if (cross) for (let y = -3; y <= 3; y++) {
      plot(55 + y, y, 0xff990000);
      plot(55 - y, y, 0xff990000);
    }
    if (text) drawText(text).forEach((row, y) => row.forEach((v, x) =>
      plot(x - Math.floor(row.length / 2), y - 5, v ? 0xffffffff : 0xff000000)));
  }
  return { width, height, pixels };
}
const healthy = { head: { text: '35/35' }, chest: { text: '85/85' }, rightArm: { text: '60/60' }, leftArm: { text: '60/60' } };

test('要求可信斜线、合法上限和足够的同排版血条，拒绝杂图和无效帧', () => {
  assert.equal(readDigits(drawText('666'), 'hp'), null);
  assert.equal(readDigits(drawText('35/35'), 'hp').max, 35);
  assert.equal(readDigits(drawText('/115'), 'max').max, 115);
  assert.equal(readDigits(drawText('110'), 'max'), null);
  assert.equal(readDigits(drawText('/60'), 'max'), null);
  assert.equal(readHealthPage(fakePage({ ...healthy, chest: { text: '35/35' } })), null);
  assert.equal(readHealthPage({ width: 1920, height: 1080, pixels: Buffer.alloc(4) }), null);
  assert.equal(readHealthPage(fakePage({})), null);
  assert.equal(readHealthPage(fakePage({ ...healthy, leftArm: { text: '60/60', shift: 18 } })), null);
  assert.equal(readHealthPage(fakePage({ ...healthy, leftArm: { text: '60/60', fill: .1 } })), null);
  assert.equal(readHealthPage(fakePage({ ...healthy, leftArm: { text: '60/60', fill: 0 } })), null);
});

test('补给数字成对读取，两种布局都按固定槽位圈选，个位数不向右挤到上限', () => {
  for (const [waterEnd, energyEnd, cy] of [[330, 519, 900], [399, 548, 906]]) {
    const frame = fakePage(healthy);
    function drawSupply(end, value) {
      drawText(value).forEach((row, y) => row.forEach((v, x) => {
        if (!v) return;
        const start = (cy - 10 + 2 * y) * frame.width + end + 2 * (x - row.length);
        for (const offset of [0, 1, frame.width, frame.width + 1]) {
          frame.pixels.writeUInt32LE(value === '0' ? 0xffed4935 : 0xff69c6f2, 4 * (start + offset));
        }
      }));
    }
    drawSupply(waterEnd, '30');
    assert.equal(readHealthPage(frame).length, 4);
    drawSupply(energyEnd, '0');
    for (const [end, limit] of [[waterEnd, '/100'], [energyEnd, '/110']]) {
      drawText(limit).forEach((row, y) => row.forEach((v, x) => {
        if (v) frame.pixels.writeUInt32LE(0xff979f9f, 4 * ((cy + y) * frame.width + end + 3 + x));
      }));
    }
    const supplies = readHealthPage(frame).slice(4);
    assert.deepEqual(supplies.map(s => [s.id, s.current, s.max, s.y]),
      [['water', 30, 100, cy], ['energy', 0, 110, cy]]);
    assert.ok(Math.abs(supplies[0].x + 26 - waterEnd) <= 1);
    assert.equal(supplies[1].x - supplies[0].x, energyEnd - waterEnd);
    assert.deepEqual(healthReactions(supplies).map(a => a.art), ['page-food-empty', 'page-water-low']);
  }
});

test('从原始 BGRA 读出手术上限和受伤坐标，数字缺失的空槽只凭叉号报损毁', () => {
  const frame = fakePage({ ...healthy, leftArm: { text: '30/30' }, rightLeg: { cross: true, fill: 0 },
    stomach: { text: '6/60', fill: .1 }, leftLeg: { fill: 0 } });
  const readings = readHealthPage(frame);
  assert.ok(readings);
  assert.deepEqual(healthReactions(readings).map(a => [a.id, a.art]), [
    ['rightLeg', 'page-shock'], ['stomach', 'page-damage-low'], ['leftArm', 'page-limit-mid'],
  ]);
  const stomach = readings.find(r => r.id === 'stomach');
  assert.ok(Math.abs(stomach.x - 328) < 2 && Math.abs(stomach.y - 402) < 2);
  const broken = { cross: true, fill: 0 };
  assert.equal(readHealthPage(fakePage({ head: healthy.head, chest: healthy.chest, rightArm: broken, leftArm: broken })).length, 4);
});

function healthGrid(dpr = 1.5) {
  let render, shown;
  const element = () => ({ style: {}, children: [], append(...children) { this.children.push(...children); },
    replaceChildren(fragment) { shown = fragment.children; } });
  const document = { getElementById: element, createDocumentFragment: element, createElement: element };
  const window = { devicePixelRatio: dpr, innerWidth: 1600, innerHeight: 1000,
    api: { onBackpackValue(fn) { render = fn; } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../renderer/backpack-value-grid.js'), 'utf8'), { document, window });
  return { window, draw(payload) { render(payload); return shown; } };
}

test('跟随模式在多种缩放和窗口偏移下避开人体、血条和补给，左右腿各在对应一侧', () => {
  const bars = [['head',457,224],['chest',328,322],['stomach',328,402],['rightArm',162,402],
    ['leftArm',494,402],['rightLeg',207,564],['leftLeg',447,564],['water',304,900],['energy',493,900]];
  const apart = (a,b) => a.x+a.w<=b.x || b.x+b.w<=a.x || a.y+a.h<=b.y || b.y+b.h<=a.y;
  for (const [height,dpr] of [[720,1],[1080,1.25],[1440,1.5],[2160,2]]) {
    const unit = height / 1080, offset = {x:320,y:120};
    const { draw } = healthGrid(dpr);
    const payload = { status:'health', imageSize:{width:1920*unit,height},gridLayout:{offset},
      display:{mascotHealth:true,mascotHealthFollow:true} };
    const drawCards = alerts => draw({...payload,alerts}).map(({className,style},i) => {
      assert.equal(className,'health-toasts follow');
      assert.equal(Number(style.scale),unit/dpr);
      return {id:alerts[i].id,x:(parseFloat(style.left)*dpr-offset.x)/unit,
        y:(parseFloat(style.top)*dpr-offset.y)/unit,w:parseFloat(style.width),h:56};
    });
    const check = (cards,blocks) => {
      for (const [i,c] of cards.entries()) {
        assert.ok(c.x>=0 && c.y>=0 && c.x+c.w<=1920 && c.y+c.h<=1080);
        assert.ok([...cards.slice(i+1),...blocks].every(b => apart(c,b)),JSON.stringify(c));
      }
    };
    const alerts = healthReactions(bars.map(([id,x,y])=>({...hp(id,0),x:x*unit,y:y*unit})));
    const cards = drawCards(alerts);
    assert.equal(cards.length,9);
    check(cards,[{x:200,y:140,w:255,h:625},...bars.map(([,x,y])=>({x:x-80,y:y-40,w:160,h:80}))]);
    const left = cards.find(c=>c.id==='leftLeg'), right = cards.find(c=>c.id==='rightLeg');
    assert.ok(left.x>510 && left.y>510 && right.x<120 && right.y>565);
    const hud = [102,187,113,75,37,...Array.from({length:8},(_,i)=>19+i*23)];
    const effects = drawCards(hud.map(y=>({art:'legs',label:'双腿损毁',y:y*unit})));
    assert.equal(effects.length,13);
    check(effects,[{x:0,y:0,w:178,h:250}]);
    assert.ok(Math.abs(effects[1].y+28-187)<1);
  }
});

test('负重提示独立于格内叉号，跟随时避让数值和图标，无可靠位置时回到固定锚点', () => {
  const { draw } = healthGrid(1.5);
  const { loadAnchor, loadReminder } = require('../src/backpack-load');
  const payload = { status:'inventory', imageSize:{width:1920,height:1080},
    display:{mascotHealth:true,mascotHealthFollow:true,backpackGridEnabled:false},
    gridLayout:{offset:{x:60,y:30},client:{x:60,y:30,width:1920,height:1080},healthAnchor:{left:60,top:44}},
    loadAnchor:loadAnchor(1080),load:{kg:50,maxKg:77} };
  payload.loadAlert = loadReminder(payload);
  const [card] = draw(payload);
  assert.equal(card.className,'health-toasts follow');
  assert.ok(parseFloat(card.style.top)*1.5-30>payload.loadAnchor.y+payload.loadAnchor.h);
  assert.equal(card.children[0].children[1].textContent,payload.loadAlert.label);
  assert.equal(draw({...payload,loadAnchor:null})[0].style.left,'60px');
  assert.equal(draw({...payload,display:{mascotHealth:true}})[0].style.top,'44px');
  assert.equal(draw({...payload,loadAlert:null}).length,0);
  const severe = loadReminder({...payload,load:{kg:80,maxKg:77}});
  assert.equal(draw({...payload,loadAlert:severe})[0].children[0].children[0].src,'./mascots/overload.png');
  assert.equal(draw({...payload,loadAlert:loadReminder({...payload,load:{kg:30,maxKg:77}})}).length,0);
  assert.equal(draw({...payload,display:{mascotHealth:false}}).length,0);
});

test('150% DPI 窗口内三张状态卡按左下角锚点布局，健康页共用同一布局', () => {
  const { window, draw } = healthGrid();
  let shown;
  const render = payload => { shown = draw(payload); };
  const alerts = [{ art: 'heavy', label: '大量出血' }, { art: 'fracture', label: '骨折' }, reaction(hp('head', 0))];
  const payload = { status: 'health', imageSize: { width: 1920, height: 1080 },
    gridLayout: { offset: { x: 320, y: 120 }, client: { x: 150, y: 120, width: 1920, height: 1080 } },
    alerts, display: { mascotHealth: true } };
  const { healthAnchor } = require('../src/shot-pipeline');
  payload.gridLayout.healthAnchor = healthAnchor('bottom', null, {}, payload.gridLayout.client, window.devicePixelRatio);
  render(payload);
  assert.equal(shown.length, 1);
  const [stack] = shown;
  assert.equal(stack.className, 'health-toasts');
  assert.equal(stack.style.left, '120px');
  assert.equal(stack.style.right, 'auto');
  assert.equal(stack.style.bottom, '224px');
  assert.deepEqual(stack.children.map(card => [card.className, card.children[0].src, card.children[1].textContent]),
    alerts.map(alert => ['health-toast', `./mascots/${alert.art}.png`, alert.label]));
  const radar = { x: 1000, y: 600, width: 250, height: 250 };
  payload.gridLayout.healthAnchor = healthAnchor('radar', radar, { x: 0, y: 0 }, payload.gridLayout.client, window.devicePixelRatio);
  const many = Array.from({ length: 13 }, (_, i) => alerts[i % alerts.length]);
  render({ ...payload, alerts: many });
  const [group] = shown;
  assert.equal(group.children.length, 13);
  assert.equal(group.style.gridTemplateColumns, 'repeat(3, 240px)');
  assert.equal(parseFloat(group.style.left) + parseFloat(group.style.width), radar.x - 12);
  render({ ...payload, alerts: [{ label: '仅文字' }, { art: '../外部', label: '无效图' }, { art: 'missing', label: '缺图' }] });
  assert.deepEqual(shown[0].children.map(card => card.children.at(-1).textContent), ['仅文字', '无效图', '缺图']);
  assert.deepEqual(shown[0].children.map(card => card.children.length), [1, 1, 2]);
  const missing = shown[0].children[2].children[0];
  missing.remove = () => shown[0].children[2].children.shift();
  missing.onerror();
  assert.equal(shown[0].children[2].children[0].textContent, '缺图');
  render({ ...payload, display: { mascotHealth: false } });
  assert.equal(shown.length, 0);
});
