'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { detectHealth, detectHudEffects, canValue, treasureMarks, createHealthCooldown, normalizeMascotSettings,
  MASCOT_SWITCHES } = require('../src/raid-mascots');
const signatures = require('../src/raid-effect-signatures');
const { createBackpackHud } = require('../src/backpack-hud');

// 以独立绘制的折线模拟轮廓。仅生成测试像素，不打包局内截图。
function silhouette(change = {}, scale = 1) {
  const width = 1920 * scale, height = 1080 * scale;
  const pixels = Buffer.alloc(width * height * 4, 84);
  const paths = {
    head: [[65,49],[63,34],[68,26],[76,24],[83,29],[85,37],[79,49],[65,49]],
    chest: [[61,56],[56,66],[52,94],[69,91],[82,95],[92,83],[87,68],[91,57],[78,53],[61,56]],
    stomach: [[54,101],[51,115],[61,119],[70,126],[82,118],[87,112],[85,101],[70,95],[54,101]],
    left: [[51,64],[36,88],[28,105],[28,128],[31,137],[39,136],[35,121],[42,101],[49,90],[53,62]],
    right: [[98,60],[112,87],[117,102],[115,123],[110,136],[102,134],[106,117],[102,99],[96,88],[92,70]],
    legL: [[48,138],[46,162],[46,197],[47,216],[39,232],[52,224],[57,195],[60,171],[68,146]],
    legR: [[72,141],[77,162],[86,186],[92,209],[94,235],[103,233],[102,209],[98,187],[97,160],[93,141]],
  };
  for (const [key, points] of Object.entries(paths)) {
    const color = { hurt: [30, 49, 175], black: [7, 7, 7], normal: [25, 146, 21] }[change[key] || 'normal'];
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1], [a, b] = points[i];
      for (let j = 0; j <= 70; ++j) {
        const col = Math.round((x + (a - x) * j / 70) * scale);
        const row = Math.round((y + (b - y) * j / 70) * scale);
        const pos = (row * width + col) * 4;
        pixels.set(color, pos);
        if (scale >= 1) pixels.set(color, pos + 4);
      }
    }
  }
  return { pixels, width, height };
}

test('人体轮廓按高度缩放，区分单臂、双臂损毁和其余部位', () => {
  for (const scale of [.75, 1, 1.5]) {
    assert.deepEqual(detectHealth(silhouette({}, scale)), []);
    assert.deepEqual(detectHealth(silhouette({ left: 'black', right: 'black' }, scale)), [{ art: 'arms', label: '双臂损毁', y:Math.round(102 * scale) }]);
    assert.deepEqual(detectHealth(silhouette({ left: 'hurt' }, scale)).map(v => v.art), ['arm-l']);
    assert.deepEqual(detectHealth(silhouette({ right: 'hurt', legL: 'hurt', legR: 'hurt' }, scale)).map(v => v.art), ['arm-r', 'legs']);
    const torso = detectHealth(silhouette({ chest: 'hurt', head: 'hurt', stomach: 'hurt' }, scale));
    assert.deepEqual(torso.map(v => v.art), ['stomach', 'chest-hurt', 'head']);
  }
});

test('黄光、纯黑背景、装备页标签与无效图不报身体异常', () => {
  const img = silhouette();
  for (const bg of [[22, 130, 164, 255], [0, 0, 0, 255], [24, 155, 22, 255]]) {
    img.pixels.fill(Buffer.from(bg));
    assert.deepEqual(detectHealth(img), []);
  }
  img.pixels.fill(80);
  img.pixels.fill(Buffer.from([20, 65, 175, 255]), 12 * img.width * 4, 58 * img.width * 4);
  assert.deepEqual(detectHealth(img), []);
  assert.deepEqual(detectHealth({ width: 800, height: 600, pixels: Buffer.alloc(12) }), []);
});

test('健康状态使用连续的纵向槽位，跳过未知图标与横向背景', () => {
  const frame = silhouette();
  const draw = (x, y, art) => {
    const [, , rgb, pattern] = signatures.find(signature => signature[0] === art) || [];
    const base = rgb ? rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 : 0;
    for (let dy = 0; dy < 20; dy++) {
      for (let dx = 0; dx < 20; dx++) {
        const level = pattern?.[Math.floor(dy / 5) * 4 + Math.floor(dx / 5)] ?? 0;
        const bgr = (rgb ?? [8, 8, 8]).map(channel => Math.round(Math.max(0, Math.min(255, channel + level - base)))).reverse();
        frame.pixels.set(bgr, ((y + dy) * frame.width + x + dx) * 4);
      }
    }
  };
  draw(171, 9, 'pain');
  assert.deepEqual(detectHealth(frame), []);
  draw(148, 9);
  draw(148, 32, 'relief');
  draw(148, 78, 'pain');
  const effects = detectHealth(frame);
  assert.equal(effects.length, 1);
  const [effect] = effects;
  assert.deepEqual([effect.art,effect.label], ['relief','止痛生效']);
  assert.ok(Math.abs(effect.y - 42) <= 2);
  for (const [slot, art] of ['pain', 'boost', 'debuff', 'thirsty', 'tremor'].entries()) draw(148, 55 + slot * 23, art);
  const cropped = detectHudEffects({ getSize: () => frame, crop({x,y,width,height}) {
    assert.equal(x + y, 0);
    assert.ok(width <= 200 && height <= 250);
    return { toBitmap: () => Buffer.concat(Array.from({length:height}, (_, i) =>
      frame.pixels.subarray(i * frame.width * 4, (i * frame.width + width) * 4))) };
  } });
  assert.deepEqual(cropped, detectHealth(frame));
  assert.deepEqual(cropped.slice(-2).map(a => a.label), ['脱水', '颤栗']);
});

test('23 个状态各自对应有效的局部特征和透明头像', () => {
  assert.equal(new Set(signatures.map(s => s[0])).size, 23);
  for (const [art, label, rgb, pattern] of signatures) {
    assert.ok(label && rgb.length === 3 && pattern.length === 16);
    assert.ok([...rgb, ...pattern].every(v => Number.isFinite(v) && v >= 0 && v <= 255));
    const img = fs.readFileSync(path.resolve(__dirname, '../renderer/mascots', art + '.png'));
    assert.deepEqual([img.readUInt32BE(16), img.readUInt32BE(20), img[25]], [224, 224, 6]);
  }
});

const display = { mascotBossUnlocked: true, mascotTreasure: true, backpackIgnoreInsured: true, backpackValueThreshold: 10000,
  backpackGridEnabled: false, backpackHudEnabled: false };
const row = { itemId: 'valuable', perSlot: 30000, advice: 'value', bounds: { x: 200, y: 120, w: 80, h: 80 } };
const bag = { status: 'inventory', phase: 'final', rows: [row], imageSize: { width: 1920, height: 1080 }, display };

test('宝物按单格三倍计算，排除低可信、缺价、已忽略保险、越界和临时估值', () => {
  assert.deepEqual(treasureMarks(bag, display), [{ art: 'coin', left: 199.5, top: 39, size: 81, below: false }]);
  for (const attrs of [{ perSlot: 29999 }, { insured: true }, { perSlot: null }, { itemId: '' }, { advice: 'low' },
    { advice: 'keep', needsReview: true }, { bounds: { ...row.bounds, x: 1919 } }]) {
    assert.deepEqual(treasureMarks({ ...bag, rows: [{ ...row, ...attrs }] }, display), []);
  }
  assert.deepEqual(treasureMarks({ ...bag, phase: 'provisional' }, display), []);
  assert.deepEqual(treasureMarks(bag, { ...display, backpackValueThreshold: 0 }), []);
  assert.deepEqual(treasureMarks(bag, { ...display, mascotTreasure: false }), []);
  assert.equal(canValue(display), true);
  assert.equal(canValue({ ...display, mascotBossUnlocked: false }), false);
  assert.equal(canValue({ ...display, ocrEnabled: false }), false);
  assert.equal(canValue({ ...display, backpackValueEnabled: false }), false);
  assert.equal(canValue({ ...display, mascotTreasure: false, mascotHealth: true }), false);
  const peersOnly = { ...display, mascotTreasure:false, backpackShowPeerNeeds:true };
  assert.equal(canValue(peersOnly),false);
  assert.equal(canValue(peersOnly,true),true);
  assert.equal(canValue({...peersOnly,ocrEnabled:false},true),false);
  assert.equal(canValue({...peersOnly,backpackValueEnabled:false},true),false);
});

test('全新配置及尚未解锁的旧配置关闭全部彩蛋，重启保留已解锁的手动设置', () => {
  const unlocked = Object.fromEntries(MASCOT_SWITCHES.map(key => [key, true]));
  for (const settings of [{}, { ...unlocked, mascotBossUnlocked: 'true' }, { ...unlocked }]) {
    normalizeMascotSettings(settings);
    assert.equal(settings.mascotBossUnlocked, false);
    assert.ok(MASCOT_SWITCHES.every(key => settings[key] === false));
    assert.equal(settings.mascotHealthShowAll, true);
    assert.equal(settings.mascotHealthFollow, false);
    assert.equal(settings.mascotHealthCooldownMinutes, 5);
    assert.equal(settings.mascotHealthStatuses.burden, false);
    assert.equal(settings.mascotHealthStatuses.weary, false);
    assert.equal(settings.mascotHealthStatuses.overload, true);
  }
  const restored = JSON.parse(JSON.stringify({ ...unlocked, mascotBossUnlocked: true, mascotHealthShowAll: false, mascotHealthFollow:true }));
  normalizeMascotSettings(restored);
  assert.ok(MASCOT_SWITCHES.every(key => restored[key] === true));
  assert.equal(restored.mascotHealthShowAll, false);
  assert.equal(restored.mascotHealthFollow, true);
});

test('主窗口关于页第三次连续点击才保存解锁，重置连击后需重新点击', () => {
  const vm = require('node:vm');
  const main = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8');
  const start = main.indexOf('  let mascotTapFrame;');
  const end = main.indexOf('\n  });', start) + '\n  });'.length;
  const settings = {};
  normalizeMascotSettings(settings);
  const frame = { url: 'app://renderer/map.html' };
  const sender = { mainFrame: frame };
  const event = { sender, senderFrame: frame };
  let click, saved;
  vm.runInNewContext(main.slice(start, end), {
    ipcMain: { handle(channel, handler) { assert.equal(channel, 'mascot:avatar-click'); click = handler; } },
    mainWin: { webContents: sender }, settings, MASCOT_SWITCHES, backpackHud: { close() {} },
    saveSettings() { saved = JSON.stringify(settings); }, broadcast() {},
  });
  assert.equal(click(event, true), false);
  assert.equal(click(event, true), false);
  assert.equal(click(event, false), false);
  assert.equal(click(event, true), false);
  assert.equal(click(event, true), false);
  assert.equal(click({ ...event, senderFrame: { url: frame.url } }, true), false);
  assert.equal(saved, undefined);
  assert.equal(click(event, true), true);
  const restored = JSON.parse(saved);
  normalizeMascotSettings(restored);
  assert.equal(restored.mascotBossUnlocked, true);
  assert.ok(MASCOT_SWITCHES.every(key => restored[key] === false));
  for (const key of MASCOT_SWITCHES) settings[key] = true;
  assert.equal(click(event, true), false);
  const paused = JSON.parse(saved);
  normalizeMascotSettings(paused);
  assert.equal(paused.mascotPaused, true);
  assert.ok(MASCOT_SWITCHES.every(key => paused[key] === true));
  assert.equal(canValue({ ...display, ...paused }), false);
  assert.equal(click(event, false), false);
  assert.equal(click(event, true), true);
  assert.equal(JSON.parse(saved).mascotPaused, false);
  assert.ok(MASCOT_SWITCHES.every(key => settings[key] === true));
});

test('状态分别冷却，可关闭单项、等待超时或设为 0', () => {
  let time = 0;
  const cooldown = createHealthCooldown(() => time);
  const selected = {};
  normalizeMascotSettings(selected);
  const burden = { art: 'burden' }, overload = { art: 'overload' }, heavy = { art: 'heavy' };
  const alerts = [burden, overload, overload, heavy];
  assert.deepEqual(cooldown.available(alerts, selected), [overload, heavy]);
  cooldown.record([overload]);
  time = 299_999;
  assert.deepEqual(cooldown.available(alerts, selected), [heavy]);
  selected.mascotHealthStatuses.heavy = false;
  assert.deepEqual(cooldown.available(alerts, selected), []);
  time++;
  assert.deepEqual(cooldown.available(alerts, selected), [overload]);
  cooldown.record([overload]);
  selected.mascotHealthCooldownMinutes = 0;
  assert.deepEqual(cooldown.available(alerts, selected), [overload]);
});

test('优先庆祝单格最值钱的三件，同位置不叠放，顶部物品向下避开', () => {
  const rows = [0, 200, 400, 600, 610].map((x, i) => ({ ...row, perSlot: 30000 + i, bounds: { ...row.bounds, x, y: 0 } }));
  const marks = treasureMarks({ ...bag, rows }, display);
  assert.deepEqual(marks.map(m => m.left), [609.5, 399.5, 199.5]);
  assert.ok(marks.every(m => m.top === 80 && m.below));
  assert.ok(marks.every(m=>m.art==='coin'));
  for (const [fields,art] of [[{perSlot:150000},'ruby'],[{advice:'keep'},'chest'],[{advice:'keep',requirements:[{}]},'checklist']]) {
    assert.equal(treasureMarks({...bag,rows:[{...row,...fields}]},display)[0].art,art);
  }
});

test('局内定位按物品和格子去重，未送达不计入，新局重置', () => {
  const {hud,grids}=hudFixture();
  const shot=(itemId='valuable',x=200,startedAt=1)=>hud.show({context:{valid:true,session:'same',startedAt},
    payload:{...bag,rows:[{...row,itemId,bounds:{...row.bounds,x}}]}});
  shot();
  shot();
  grids.at(-1).webContents.emit('did-finish-load');
  assert.equal(grids.at(-1).payload.treasure.length,1);
  hud.refresh(display);
  assert.equal(grids.at(-1).payload.treasure.length,1);
  const count=grids.length;
  shot('valuable',204);
  assert.equal(grids.length,count);
  shot('other');
  shot('valuable',280);
  shot('valuable',200,2);
  assert.equal(grids.length,count+3);
  hud.close();
});

function hudFixture() {
  const grids = [];
  const hud = createBackpackHud({ eligible: c => c.valid, gridUrl: 'app://renderer/grid.html', channel: 'status',
    createWindow() { assert.fail('不应弹出空白估值表'); },
    createGridWindow() {
      const win = new EventEmitter();
      win.webContents = new EventEmitter();
      win.webContents.send = (channel, payload) => { win.payload = payload; };
      win.setAlwaysOnTop = () => {};
      win.setIgnoreMouseEvents = enabled => assert.ok(enabled);
      win.showInactive = () => { win.visible = true; };
      win.isDestroyed = () => !!win.destroyed;
      win.destroy = () => { win.destroyed = true; win.emit('closed'); };
      win.loadURL = async () => {};
      grids.push(win);
      return win;
    },
  });
  return { grids, hud };
}

test('自动定位只显示当前战局可用的状态，不能覆盖已有窗口或重复扣冷却', () => {
  const { hud, grids } = hudFixture();
  const context = { valid:true, isAutoScreenshot:true, healthOnly:true, isInRaid:true, hasPosition:true, fileCreatedAt:10, gridRevision:0 };
  const alerts = [{art:'thirsty'}, {art:'tremor'}];
  const display = { mascotHealth:true, mascotHealthCooldownMinutes:5, mascotHealthStatuses:{thirsty:false} };
  const payload = { status:'health', alerts, display };
  for (const patch of [{popup:true},{isInRaid:false},{healthOnly:false},{hasPosition:false},{gridRevision:1}]) {
    hud.show({context:{...context,...patch},payload});
  }
  hud.show({context,payload:{...payload,healthTargets:alerts}});
  assert.equal(grids.length,0);
  hud.show({context,payload});
  assert.equal(hud.canShowAutoHealth(context),false);
  grids[0].webContents.emit('did-finish-load');
  assert.deepEqual(grids[0].payload.alerts,[alerts[1]]);
  hud.close({invalidate:false});
  assert.equal(hud.canShowAutoHealth(context,alerts,display),false);
  hud.show({context,payload});
  assert.equal(grids.length,1);
});

test('独立健康提示到时消失，新截图替换旧计时器，清屏后不恢复旧标记', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const { grids, hud } = hudFixture();
  const payload = { status: 'health', alerts: [{ art: 'arms' }], display: { mascotHealth: true, mascotHealthCooldownMinutes: 0 } };
  hud.show({ context: { valid: true }, payload });
  grids[0].webContents.emit('did-finish-load');
  assert.ok(grids[0].visible);
  t.mock.timers.tick(4500);
  hud.show({ context: { valid: true }, payload });
  grids[1].webContents.emit('did-finish-load');
  t.mock.timers.tick(5499);
  assert.ok(grids[0].destroyed && !grids[1].destroyed);
  t.mock.timers.tick(1);
  assert.ok(grids[1].destroyed);
  hud.show({ context: { valid: true }, payload: bag });
  grids[2].webContents.emit('did-finish-load');
  assert.equal(grids[2].payload.treasure.length, 1);
  hud.clearGrid(); hud.refresh(display);
  assert.ok(grids[2].destroyed);
  hud.show({ context: { valid: false }, payload });
  hud.show({ context: { valid: true, gridRevision: 0 }, payload });
  assert.equal(grids.length, 3);
  hud.close();
});

test('默认一次显示整页已选身体状态，送达后分别冷却，未勾选项不消耗冷却', () => {
  const { grids, hud } = hudFixture();
  const healthTargets = ['head', 'chest', 'stomach', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg', 'water', 'energy']
    .map(id => ({ id, urgency: 5, art: 'page-repair-low' }));
  const shot = enabled => hud.show({ context: { valid: true }, payload: {
    status: 'health', healthTargets, display: { mascotHealth: true, mascotHealthStatuses: { 'page-energy': enabled } },
  } });
  shot(false);
  grids[0].webContents.emit('did-finish-load');
  assert.deepEqual(grids[0].payload.alerts, healthTargets.slice(0, -1));
  shot(false);
  assert.equal(grids.length, 1);
  shot(true);
  grids[1].webContents.emit('did-finish-load');
  assert.deepEqual(grids[1].payload.alerts, [healthTargets.at(-1)]);
  hud.close();
});

test('左上角默认显示全部去重提示，关闭全显后恢复六条上限', () => {
  const { grids, hud } = hudFixture();
  const alerts = ['arms', 'legs', 'head', 'stomach', 'chest-hurt', 'heavy', 'fracture', 'pain'].map(art => ({ art }));
  for (const mascotHealthShowAll of [true, false]) {
    hud.show({ context: { valid: true }, payload: { status: 'health', alerts: [...alerts, alerts[0]],
      display: { mascotHealth: true, mascotHealthShowAll, mascotHealthCooldownMinutes: 0 } } });
    const grid = grids.at(-1);
    grid.webContents.emit('did-finish-load');
    assert.deepEqual(grid.payload.alerts, mascotHealthShowAll ? alerts : alerts.slice(0, 6));
  }
  hud.close();
});

test('关闭全显后健康页仅在送达时轮换，加载取消、设置刷新和超时都不多消耗一次截图', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const { grids, hud } = hudFixture();
  const healthTargets = [{ id: 'chest', urgency: 8 }, { id: 'water', urgency: 7 }, { id: 'leftArm', urgency: 6 }];
  const display = { mascotHealth: true, mascotHealthShowAll: false, mascotHealthCooldownMinutes: 0 };
  function shot(enabled = true) {
    hud.show({ context: { valid: true, fileCreatedAt: Date.now() },
      payload: { status: 'health', healthTargets, display: { ...display, mascotHealth: enabled } } });
    return grids.at(-1);
  }
  function deliver(grid, id) {
    grid.webContents.emit('did-finish-load');
    assert.ok(grid.visible);
    assert.equal(grid.payload.healthTargets, undefined);
    assert.deepEqual(grid.payload.alerts.map(a => a.id), [id]);
  }
  shot(false);
  assert.equal(grids.length, 0);
  const canceled = shot();
  const first = shot();
  canceled.webContents.emit('did-finish-load');
  assert.ok(canceled.destroyed && !canceled.visible);
  deliver(first, 'chest');
  hud.refresh(display);
  assert.equal(first.payload.alerts[0].id, 'chest');
  t.mock.timers.tick(5500);
  assert.ok(first.destroyed);
  deliver(shot(), 'water');
  t.mock.timers.tick(1000);
  deliver(shot(), 'leftArm');
  t.mock.timers.tick(15000);
  deliver(shot(), 'chest');
  hud.show({ context: { valid: true }, payload: { status: 'health', alerts: [{ art: 'arms' }], display } });
  deliver(shot(), 'chest');
  hud.close({ invalidate: false });
  deliver(shot(), 'chest');
  hud.close();
});
