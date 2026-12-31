'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectBackpackRegions, analyzeBackpackImage, valueBackpackRows, bestBackpackPrice } = require('../src/backpack-value');
const { DEFAULT_BACKPACK_VALUE_THRESHOLD } = require('../src/backpack-value-contract');
const { detectStashSlots } = require('../src/stash-shot-roi');

const plainItem = {
  id: 'x', name: '拾取物品', icon: 'x-icon.webp', w: 2, h: 1,
  p: { regular: { last: 30000 }, pve: { last: 11000, avg: 6000, sell: [{ t: 'a', p: 9000 }, { t: 'b', p: 12000 }] } },
};
const emptyNeeds = () => ({ rows: [], more: { tasks: 0, hideout: 0 } });
const rowOf = (options = {}, details = {}) => valueBackpackRows({
  occurrences: [{ source: 'backpack', box: { cols: 1, rows: 2 }, item: plainItem, count: 1, ...details }],
  mode: 'pve', getNeeds: emptyNeeds, ...options,
}).rows[0];

function gameFrame() {
  const width = 2560, height = 1440;
  const pixels = Buffer.alloc(width * height * 4);
  const pixel = (x, y, color = [84, 81, 73]) => {
    const index = (width * y + x) * 4;
    [pixels[index], pixels[index + 1], pixels[index + 2]] = color;
  };
  const h = (x, y, length) => { for (let pos = x; pos < x + length; pos++) pixel(pos, y); };
  const v = (x, y, length) => { for (let pos = y; pos < y + length; pos++) pixel(x, pos); };
  const rect = (x, y, w, height) => { h(x, y, w); h(x, y + height, w); v(x, y, height); v(x + w - 2, y, height); };
  const pockets = (x, y) => [0, 93, 187, 280].forEach(offset => rect(x + offset, y, 87, 84));
  const loot = () => {
    h(1686, 1264, 840);
    v(1855, 105, 170);
    v(1939, 105, 170);
    h(1939, 189, 86);
    v(2024, 156, 204);
  };
  const label = (x, y) => { for (let col = x + 52; col < x + 72; col++) pixel(col, y + 8, [222, 222, 222]); };
  return { image: { width, height, pixels }, h, v, rect, label, pockets, loot, pixel };
}

test('胸挂上下独立口袋有窄缝，上一格底边不能吞掉下一瓶水', () => {
  const { image, rect, pockets, label } = gameFrame();
  pockets(875, 386);
  rect(1242, 61, 86, 84);
  rect(1242, 152, 86, 168);
  label(1242, 152);
  const rig = detectBackpackRegions(image, { inRaid:true }).regions.filter(r => r.source === 'rig');
  assert.deepEqual(rig.flatMap(r => detectStashSlots(image, r)).map(s => [s.x,s.y,s.cols,s.rows]), [[1242,152,1,2]]);
});

test('五排胸挂独立格在第一条满格底边结束，防撕布的灰蓝斜纹不拆格', () => {
  const { image, pockets, rect, pixel } = gameFrame();
  pockets(875, 662);
  const singles = [139, 232, 326, 419, 512];
  for (const y of singles) rect(1055, y, 87, 86);
  rect(1242, 148, 87, 170);
  rect(1242, 326, 87, 169);
  rect(1242, 512, 87, 86);
  for (let x = 1248; x < 1320; x++) pixel(x, 407 + x % 7);
  const rig = detectBackpackRegions(image, { inRaid:true }).regions.filter(r => r.source === 'rig');
  const slots = rig.flatMap(r => detectStashSlots(image,r));
  assert.deepEqual(slots.filter(s => s.x === 1055).map(s => s.y), singles);
  assert.deepEqual(slots.filter(s => s.x === 1242).map(s => [s.y,s.rows]), [[148,2],[326,2],[512,1]]);
});

test('右侧箱子的独立四边在局内才启用，提示挡住底栏时仍可读，空位与邻格高亮不触发 OCR', async () => {
  const { image, pockets, rect, label, pixel, h } = gameFrame();
  pockets(875,662);
  const rail = (x,y) => pixel(x,y,[96,93,88]);
  for (let x = 1686; x <= 2543; x++) rail(x,104);
  for (let x = 1686; x <= 2360; x++) rail(x,527);
  for (let y = 104; y <= 527; y++) rail(1686,y);
  const right = () => detectBackpackRegions(image, {inRaid:true}).regions.filter(r => r.source === 'right');
  assert.deepEqual(right(), []);
  for (let y = 104; y <= 527; y++) rail(2360,y);
  assert.deepEqual(right().map(r => [r.container,r.cols,r.rows]), [['container',8,5]]);
  h(1686,1264,840);
  assert.equal(detectBackpackRegions(image).status,'stash');
  rect(1687,105,86,168);
  rect(1771,189,86,84);
  rect(1771,105,86,84);
  label(1687,105);
  label(1771,189);
  for (let x = 1794; x < 1852; x++) pixel(x,107,[218,201,166]);
  const items = [{ ...plainItem, name:'火药', w:1, h:2 },{ ...plainItem, id:'tape', name:'管道胶带', w:1, h:1 }];
  const { rows } = await analyzeBackpackImage({ ...image, detection:{ status:'inventory', regions:right() },
    economyItems:items, getNeeds:emptyNeeds, ocrBox:({ x,y }) => {
      if (x < 1771) return x < 1700 ? '' : '火药';
      assert.ok(y >= 189, '空位误读');
      return '管道胶带';
    } });
  assert.deepEqual(rows.map(r => [r.source, r.itemId]), [['right','x'],['right','tape']]);
});

test('单列胸挂重试保留右侧型号末位，堆叠读数对齐独立格边框', async () => {
  const { image, pockets, rect, label } = gameFrame();
  pockets(875,662);
  for (const y of [232,326]) { rect(1428,y,87,86); label(1428,y); }
  const detection = detectBackpackRegions(image, {inRaid:true,includeEquipment:false});
  const items = [{...plainItem,name:'F-1',w:1}, {...plainItem,id:'ammo',name:'M856A1',w:1,types:['ammo']}];
  const {rows} = await analyzeBackpackImage({...image, detection, economyItems:items, getNeeds:emptyNeeds,
    ocrBox:({y,w,h}) => {
      if (y < 326) return w >= 86 ? 'F-1' : 'F-';
      if (y < 350) return 'M856A1';
      return y + h === 410 ? '23' : '';
    }});
  assert.deepEqual(rows.map(r=>[r.itemId,r.count]), [['x',1],['ammo',23]]);
});

test('吃喝保留原始估价和识别标志供忽略策略切换，药品不受影响，任务、自留与待核对优先', () => {
  const item = { ...plainItem, types:['provisions'], propsType:'ItemPropertiesFoodDrink' };
  assert.equal(rowOf({}, { item }).food, true);
  assert.equal(rowOf({}, { item }).advice, 'low');
  assert.equal(rowOf({ threshold:0 }, { item }).advice, 'value');
  assert.equal(rowOf({ protect:()=>true }, { item }).advice, 'keep');
  assert.equal(rowOf({ mode:'pvps' }, { item }).advice, 'value');
  assert.equal(rowOf({}, { item:{ ...item, propsType:'ItemPropertiesMedKit' } }).advice, 'low');
});

test('ROI separates ordinary view, stash, own sections, and positively identified right loot', () => {
  const { image, pockets, rect, h, loot } = gameFrame();
  assert.deepEqual(detectBackpackRegions(image), { status: 'none', regions: [] });
  pockets(875, 645);
  rect(1055, 230, 86, 168);
  rect(1051, 875, 170, 84);
  assert.deepEqual(detectBackpackRegions(image).regions.filter(r => r.source !== 'equipment').map(r => r.source), ['rig', 'pockets', 'pockets', 'pockets', 'pockets', 'backpack']);
  h(1686, 1264, 840);
  assert.deepEqual(detectBackpackRegions(image), { status: 'stash', regions: [] });
  loot();
  pockets(1686, 570);
  rect(1862, 800, 170, 84);
  const det = detectBackpackRegions(image);
  assert.equal(det.status, 'inventory');
  assert.deepEqual(det.regions.filter(r => r.source === 'right').map(r => r.container), ['pockets', 'pockets', 'pockets', 'pockets', 'backpack']);
});

test('手动游戏截图计算纯背包、容器和尸体界面的估值并保留 FIR 需求', async () => {
  const path = require('node:path');
  const { dispatchShot, windowSnapshot } = require('../src/shot-pipeline');
  const { createRaidScreenshotJob } = require('../src/raid-screenshot-job');
  const item = { ...plainItem, w: 1, h: 1 };
  const requirement = { kind: 'task', fir: true, count: 1, text: '需要带出' };
  for (const layout of ['inventory', 'container', 'corpse']) {
    const { image, h, rect, pockets, loot, label } = gameFrame();
    pockets(875, 645);
    rect(1055, 230, 86, 168);
    rect(1051, 875, 86, 84);
    label(1051, 875);
    if (layout !== 'inventory') {
      h(1686, 1264, 840);
      rect(1862, 810, 170, 84);
      label(1862, 810);
    }
    if (layout === 'corpse') {
      loot();
      pockets(1686, 570);
    }
    const events = [];
    let provisional;
    const name = `${layout}.png`;
    const job = createRaidScreenshotJob({
      read: file => { events.push(file); return image.pixels; },
      eligible: context => context.isInRaid,
      async analyze(pixels, context) {
        const detection = detectBackpackRegions({ ...image, pixels }, { inRaid: context.isInRaid });
        assert.equal(detection.status, 'inventory', layout);
        const payload = await analyzeBackpackImage({ ...image, detection, economyItems: { items: [item] },
          getNeeds: () => ({ rows: [requirement] }),
          onProvisional: result => { provisional = result; },
          ocrBox: async box => box.x < 1686 ? item.name : '' });
        return { payload, context };
      },
      publish: result => events.push(result.payload), onNoItems: () => events.push('notice'),
    });
    const snapshot = await windowSnapshot(key => key === 'foreground');
    await dispatchShot({ ...snapshot, isInRaid: true, isAutoScreenshot: false, hasPosition: true }, {
      backpack: context => job.consume('screens', name, { ...context, healthOnly: false }),
    }, () => events.push('remove'));
    const [file, result, removal] = events;
    assert.equal(file, path.join('screens', name));
    assert.equal(result?.status, 'inventory', layout);
    assert.equal(removal, 'remove');
    assert.equal(events.length, 3);
    const own = result.rows.find(row => row.source === 'backpack');
    assert.equal(own?.itemId, item.id, layout);
    assert.equal(own.bounds.x, 1051);
    const first = provisional?.rows.find(row => row.source === 'backpack');
    assert.deepEqual(first?.requirements, [requirement]);
    assert.equal(first.advice, 'keep');
    assert.equal(own.fir, 'absent');
    assert.ok(['equipment', 'rig', 'pockets'].every(source => result.regions.some(region => region.source === source)));
    if (layout === 'container') assert.equal(result.regions.some(region => region.source === 'right'), false);
    if (layout === 'corpse') assert.ok(result.regions.some(region => region.source === 'right'));
  }
});

test('a region cropped through its last item is not scanned, and the detector skips closed game view', async () => {
  const { image, h, v } = gameFrame();
  h(100, 100, 85); v(100, 100, 84); v(184, 100, 84);
  assert.deepEqual(detectStashSlots(image, { x: 100, y: 100, cols: 1, rows: 1, cell: 84, strictEdges: true }), []);
  const result = await analyzeBackpackImage({ ...image, ocrBox: () => assert.fail('OCR must not be called') });
  assert.equal(result.status, 'none');
  assert.deepEqual(result.rows, []);
});

test('装备页滚到底只剩四个口袋底框时仍识别完整背包，排除残格、特殊栏和安全箱', () => {
  const { image, rect, h, v } = gameFrame();
  for (const x of [875, 968, 1062, 1155]) {
    h(x, 135, 87); v(x, 65, 70); v(x + 85, 65, 70);
  }
  rect(1051, 1015, 171, 168);
  assert.equal(detectBackpackRegions(image, { inRaid: true }).status, 'none');
  rect(1051, 280, 423, 675);
  const found = detectBackpackRegions(image, { inRaid: true });
  assert.equal(found.status, 'inventory');
  assert.deepEqual(found.regions.filter(r => r.source === 'backpack').map(r => [r.cols, r.rows]), [[5, 8]]);
  assert.ok(!found.regions.some(r => r.source === 'pockets' || r.container?.startsWith('special')));
  h(960, 135, 10);
  assert.equal(detectBackpackRegions(image).status, 'none');
});

test('空口袋只有外框时仍能识别本局背包', () => {
  const { image, rect } = gameFrame();
  for (const x of [875, 968, 1062]) rect(x, 470, 87, 84);
  rect(1155, 470, 88, 86);
  rect(1055, 230, 86, 168);
  const detection = detectBackpackRegions(image);
  assert.equal(detection.status, 'inventory');
  assert.equal(detection.regions.filter(region => region.source === 'pockets').length, 4);
});

test('quote uses current mode, rotates dimensions, counts stacks and applies a per-slot threshold', () => {
  assert.equal(bestBackpackPrice(plainItem, 'regular').unitPrice, 30000);
  assert.equal(bestBackpackPrice(plainItem, 'pve').traderId, 'b');
  assert.equal(bestBackpackPrice(plainItem, 'pvps').unitPrice, null);
  const result = rowOf();
  assert.deepEqual([result.width, result.height, result.totalPrice, result.perSlot, result.advice, result.iconUrl],
    [1, 2, 12000, 6000, 'low', 'app://data/item-icons/x-icon.webp']);
  assert.equal(rowOf({ threshold: 6000 }).advice, 'value');
  assert.equal(rowOf({ threshold: 0 }).advice, 'value');
  assert.equal(rowOf({ mode: 'pvps' }).advice, 'value');
  assert.equal(rowOf({}, { count: 2 }).perSlot, 12000);
  assert.equal(rowOf({}, { count: null }).advice, 'review');
  assert.equal(rowOf({}, { item: { ...plainItem, p: { pve: { base: 100, sell: [{ p: 50 }] } } } }).advice, 'value');
  assert.equal(rowOf({}, { item: { ...plainItem, types: ['noFlea'] } }).priceSource, 'trader');
  assert.equal(valueBackpackRows({ threshold: -1 }).threshold, DEFAULT_BACKPACK_VALUE_THRESHOLD);
});

test('M855 只有回收价时可估值，跳蚤缺价和全无报价都不计入识别待确认或建议丢弃', () => {
  const ammo = { id:'ammo', name:'5.56x45毫米 M855', types:['ammo','noFlea'], minFlea:25,
    p:{pve:{last:null,avg:null,offers:28,sell:[{t:'dealer',p:79}],buy:[{t:'vendor',p:357}]}} };
  const bullet = {source:'pockets', box:{cols:1,rows:1}, item:ammo, count:59};
  const { rows, totals } = valueBackpackRows({ mode:'pve', threshold:40000, getNeeds:emptyNeeds,
    occurrences:[bullet, {...bullet,item:{...ammo,p:{}}}, {...bullet,item:null}, {...bullet,count:null}] });
  assert.deepEqual(rows.map(r=>[r.advice,r.perSlot]), [['value',4661],['value',null],['review',null],['review',null]]);
  assert.equal(rows[0].priceSource,'trader');
  assert.deepEqual(rows[0].reasons,['跳蚤暂无报价，按商人回收价估算']);
  assert.deepEqual(rows[1].reasons,['当前模式无报价']);
  assert.deepEqual(rows[2].reasons,['物品未识别']);
  assert.ok(rows[3].reasons.includes('数量未确认'));
  assert.deepEqual(totals,{knownValue:4661,pricedRows:1,unresolvedRows:2,keepRows:0,lowRows:0});
  assert.equal(rowOf({pricing:{strategy:'trader'}},bullet).advice,'low');
  assert.equal(rowOf({getNeeds:()=>({rows:[],customKeep:true})},bullet).advice,'keep');
});

test('keeps real needs, task-only items, and possible FIR; needs failures and ambiguous identity require review', () => {
  const getNeeds = () => ({ rows: [{ kind: 'task', fir: true }, { kind: 'hideout' }], inventory: { remaining: 1 } });
  assert.deepEqual(rowOf({ getNeeds }).reasons, ['任务缺口', '需要战局中获取（√未确认）', '藏身处缺口']);
  assert.equal(rowOf({ getNeeds }).advice, 'keep');
  assert.deepEqual(rowOf({ getNeeds }, { fir: 'confirmed' }).reasons, ['任务缺口', '藏身处缺口']);
  assert.equal(rowOf({ getNeeds: () => ({ ...getNeeds(), inventory: { remaining: 0, firRemaining: 0 } }) }).advice, 'low');
  assert.equal(rowOf({ getNeeds: () => ({ rows: [], inventoryUnavailable: true }) }).advice, 'review');
  assert.equal(rowOf({ getNeeds: () => { throw Error('missing'); } }).advice, 'review');
  assert.equal(rowOf({ getNeeds: undefined }).advice, 'review');
  assert.equal(rowOf({ getNeeds: undefined, protect: () => false }).advice, 'low');
  assert.deepEqual(rowOf({ protect: ({ itemId, fir }) => [itemId, fir] }).reasons, ['x', 'unknown']);
  assert.equal(rowOf({}, { item: { ...plainItem, questItem: true, p: null } }).advice, 'keep');
  assert.equal(rowOf({}, { item: null, reason: '物品重名' }).advice, 'review');
});

test('analyze scopes OCR to labelled grid cells, supports ammunition quantities and exposes ambiguous/unknown rows', async () => {
  const { image, rect, pockets, label } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  label(875, 645);
  label(968, 645);
  label(1062, 645);
  label(1051, 875);
  const detection = detectBackpackRegions(image);
  const ammo = { ...plainItem, id: 'ammo', name: '子弹', w: 1, h: 1, types: ['ammo'] };
  const a = { ...plainItem, id: 'a', name: '重名', w: 1, h: 1 };
  const b = { ...a, id: 'b' };
  const result = await analyzeBackpackImage({ ...image, detection,
    economyItems: { items: [ammo, a, b, plainItem], keys: [plainItem] }, mode: 'pve', getNeeds: emptyNeeds,
    ocrBox: box => {
      if (box.y > 700 && box.y < 730) return '12';
      if (box.y > 800) return [{ text: '拾取物品' }];
      if (box.x < 920) return '子弹';
      if (box.x < 1000) return '重名';
      return '异常标签';
    } });
  assert.deepEqual(result.rows.map(({ itemId, count, advice, source }) => [itemId, count, advice, source]), [
    ['ammo', 12, 'value', 'pockets'], [null, null, 'review', 'pockets'],
    [null, null, 'review', 'pockets'], ['x', 1, 'low', 'backpack'],
  ]);
  assert.deepEqual(result.rows.slice(1, 3).map(row => row.reasons), [['物品重名'], ['物品未识别']]);
  assert.deepEqual(result.totals, { knownValue: 156000, pricedRows: 2, unresolvedRows: 2, keepRows: 0, lowRows: 1 });
});

// Project grid art into a different size, with a slight tint and HUD marks.
function projectCard(pixel, box, item, pad = 0) {
  const { width, height, pixels } = require('../src/stash-shot-icons').loadStashItemIcon(item, 'grid');
  for (let y = pad; y < box.h - pad; y++) for (let x = pad; x < box.w - pad; x++) {
    const col = Math.floor((x - pad) * width / (box.w - 2 * pad));
    const row = Math.floor((y - pad) * height / (box.h - 2 * pad));
    const i = (row * width + col) * 4;
    const mark = (y === 8 && x > box.w * .65) || (y > box.h * .82 && x > box.w * .76);
    pixel(box.x + x, box.y + y, mark ? [222, 222, 222] : [pixels[i] * .9, pixels[i + 1] * .9 + 3, pixels[i + 2] * .9]);
  }
}

test('背包短标签结合占格、特殊槽、口袋热键和本地图标，模糊图标不猜', async () => {
  const { image, pixel, label } = gameFrame();
  const { byText } = require('../src/econ-index').buildEconIndex(require('../data/economy-dump.json'));
  const regions = ['pockets','special2','backpack','backpack','backpack','backpack'].map((source,i) => ({
    source:i === 1 ? 'equipment' : source, cell:84, x:100 + 100 * i, y:100, cols:1, rows:i > 2 ? 2 : 1, w:84, h:i > 2 ? 168 : 84,
    ...(i === 1 ? { equipmentTypes:['specialSlot'], container:source } : {}),
  }));
  for (const r of regions) label(r.x,r.y);
  projectCard(pixel, regions[3], byText.get('碱')[0]);
  const { rows } = await analyzeBackpackImage({ ...image, byText, mode:'pve', getNeeds:emptyNeeds,
    detection:{status:'inventory', regions, slots:regions.map(r => [r])},
    ocrBox:({x,h}) => [x >= 130 ? '军用绷带' : '带\n8', h > 30 ? '绿色信号\n26×75' : '绿色信号',
      'H202', '刷', '刷', '绿色信号 26×75'][Math.floor(x/100)-1] });
  assert.match(rows[0].name, /军用绷带/);
  assert.match(rows[1].name, /RSP-30/);
  assert.match(rows[2].name, /双氧水/);
  assert.equal(rows[3].itemId, byText.get('碱')[0].id);
  assert.deepEqual(rows.slice(4).map(row=>row.advice), ['review','review']);
});

test('单格 OCR 误读乘号不会放大非堆叠物品价值，弹药和货币仍按实际数量估值', async () => {
  const { image, label } = gameFrame();
  const { byText } = require('../src/econ-index').buildEconIndex(require('../data/economy-dump.json'));
  byText.set('子弹', [{ ...plainItem, id:'ammo', name:'子弹', w:1, h:1, types:['ammo'] }]);
  const regions = [100,200,300].map(x => ({source:'backpack', x,y:100, cell:84, cols:1,rows:1,w:84,h:84}));
  for (const r of regions) label(r.x,r.y);
  const {rows} = await analyzeBackpackImage({ ...image, byText, mode:'pve', getNeeds:emptyNeeds,
    detection:{status:'inventory', regions, slots:regions.map(r=>[r])},
    ocrBox:({x}) => ['军用绷带×999999', '子弹×35', '卢布×999999'][Math.floor(x/100)-1] });
  assert.deepEqual(rows.map(row => row.count), [1,35,999999]);
  assert.ok(rows[0].unitPrice > 0);
  assert.equal(rows[0].totalPrice, rows[0].unitPrice);
});

test('同简称 M856A1 两格散装各读取一次数量，包装按件估值，耐久数字不冒充堆叠', async () => {
  const { image, pockets, rect, pixel, label } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  const detection = detectBackpackRegions(image);
  const regions = detection.regions.filter(r => r.source === 'pockets');
  const boxes = regions.map(region => detectStashSlots(image, region)[0]);
  const items = require('../data/economy-dump.json').items.filter(item => item.short === 'M856A1');
  const loose = items.find(item => item.types.includes('ammo'));
  const packs = items.filter(item => item !== loose);
  assert.equal(packs.length, 2);
  const expected = [loose, loose, ...packs];
  const counts = [80, 37, 1, 1];
  const reads = [];
  const analyze = (counter, loadItemIcon) => analyzeBackpackImage({ ...image, detection: { ...detection, regions },
    economyItems: items.slice().reverse(), getNeeds: emptyNeeds, loadItemIcon, ocrBox: crop => {
      if (crop.y < 690) return 'M856A1';
      const index = boxes.findIndex(b => crop.x >= b.x && crop.x < b.x + b.w);
      reads.push(index);
      return counter ?? String(counts[index]);
    } });
  // Second cell: no usable art; the unambiguous numeric counter is sufficient.
  expected.forEach((item, i) => i === 1 ? label(boxes[i].x, boxes[i].y) : projectCard(pixel, boxes[i], item, 2));
  const result = await analyze();
  const totals = expected.map((item, i) => bestBackpackPrice(item, 'regular').unitPrice * counts[i]);
  assert.deepEqual(result.rows.map(r => [r.itemId, r.count, r.totalPrice]), expected.map((item, i) => [item.id, counts[i], totals[i]]));
  assert.deepEqual(reads, [0, 1]);
  assert.equal(result.totals.knownValue, totals.reduce((a, b) => a + b));
  const invalid = await analyze('3/3', () => null);
  assert.equal(invalid.totals.unresolvedRows, boxes.length);
  assert.equal(invalid.totals.knownValue, 0);
});

test('头部按方形装备卡分辨浪人面罩全部四种配色，模糊或缺图不猜原版', async () => {
  const { image, pockets, rect, pixel } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  const detection = detectBackpackRegions(image);
  const head = detection.regions.find(r => r.container === 'headwear');
  const items = require('../data/economy-dump.json').items.filter(item => item.short === '浪人面罩').reverse();
  assert.deepEqual(items.map(i => i.name).sort(), ['', '（实验室安保）', '（永恒之绿）', '（野兽）'].map(s => `DevTac 浪人面罩${s}`).sort());
  const scan = async loadItemIcon => (await analyzeBackpackImage({ ...image, detection: { ...detection, regions: [head] },
    economyItems: items, getNeeds: emptyNeeds, ocrBox: () => '浪人面罩', loadItemIcon })).rows[0];
  for (const item of items) {
    projectCard(pixel, head, item, 4);
    const row = await scan();
    assert.equal(row.itemId, item.id, item.name);
    assert.equal(row.totalPrice, bestBackpackPrice(item, 'regular').unitPrice);
    assert.equal(row.perSlot, row.totalPrice / 4);
  }
  assert.equal((await scan(() => null)).advice, 'review');
  for (let y = 16; y < head.h; y++) for (let x = 0; x < head.w; x++) pixel(head.x + x, head.y + y);
  assert.deepEqual((await scan()).reasons, ['面罩配色待确认']);
});

test('背包估值只在当前模式比较有效跳蚤和玩家卖给商人的报价', () => {
  const price = (record, item = {}) => bestBackpackPrice({
    ...plainItem, ...item, p: { regular: plainItem.p.regular, pve: record },
  }, 'pve');
  const sell = [{ t: 'a', p: 9000 }, { t: 'b', p: 12000 }, { p: Infinity }, { p: 1.5 }, { p: '999999' }];
  const unrelated = { buy: [{ t: 'c', p: 999999 }], base: 999999 };
  const trader = { unitPrice: 12000, priceSource: 'trader', traderId: 'b' };
  assert.deepEqual(price({ ...unrelated, sell, last: 11000, avg: 19000, offers: 5 }), { ...trader, priceComplete: true });
  assert.deepEqual(price({ ...unrelated, sell, last: 16000, avg: 50000, offers: 5 }), {
    unitPrice: 16000, priceSource: 'flea', traderId: null, priceComplete: true,
  });
  assert.equal(price({ sell, last: 0, avg: 13000 }).unitPrice, 13000);
  assert.deepEqual(price({ ...unrelated, sell, last: 16000, avg: 19000, offers: 0 }), { ...trader, priceComplete: false });
  for (const item of [{ types: ['noFlea'] }, { fleaAllowed: false }]) {
    assert.deepEqual(price({ sell, last: 16000, avg: 19000, offers: 5 }, item), { ...trader, priceComplete: true });
  }
  for (const record of [unrelated, undefined, { ...unrelated, last: -1, avg: '999999', sell: [{ p: 0 }] }]) {
    assert.deepEqual(price(record), { unitPrice: null, priceSource: null, traderId: null, priceComplete: false });
  }
  assert.equal(price(unrelated, { nameEn: 'Roubles' }).unitPrice, null);
});

test('背包开关与阈值共享保存和恢复规则，保留零、旧版字符串数值和独立显示选项', () => {
  const { normalizeBackpackSettings, DEFAULT_BACKPACK_SETTINGS } = require('../src/backpack-value-contract');
  assert.deepEqual(normalizeBackpackSettings(), DEFAULT_BACKPACK_SETTINGS);
  const initial = normalizeBackpackSettings({ backpackValueThreshold: '12543', backpackValueEnabled: false });
  const saved = normalizeBackpackSettings({ backpackCloseOnTab: false, backpackHudEnabled: false, backpackGridEnabled: true,
    backpackHudShowUnitPrice: false, backpackHudScale: '1.25' }, initial);
  const restored = normalizeBackpackSettings(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(restored, saved);
  assert.equal(restored.backpackValueThreshold, 12543);
  assert.equal(restored.backpackValueEnabled, false);
  assert.equal(restored.backpackHudScale, 1.25);
  for (const bad of ['', '   ', null, false, 'bad', Infinity]) {
    assert.equal(normalizeBackpackSettings({ backpackValueThreshold: bad }, restored).backpackValueThreshold, 12543);
  }
  assert.equal(normalizeBackpackSettings({ backpackValueThreshold: 0 }, restored).backpackValueThreshold, 0);
  assert.deepEqual(restored.excludedEquipment, { dogtag: true });
  assert.equal(restored.backpackIgnoreInsured, false);
  const custom = normalizeBackpackSettings({ excludedEquipment: { dogtag: false, special1: true, special3: true },
    backpackIgnoreInsured: true });
  assert.deepEqual(normalizeBackpackSettings(JSON.parse(JSON.stringify(custom))), custom);
  assert.deepEqual(custom.excludedEquipment, { dogtag: false, special1: true, special3: true });
  assert.equal(restored.protectFirNeeds, true);
  assert.equal(restored.protectNonFirNeeds, true);
  const equipped = normalizeBackpackSettings({ excludedEquipment: { primary: true, holster: true },
    protectFirNeeds: false }, restored);
  const sparsePatch = normalizeBackpackSettings({ excludedEquipment: { primary: false, holster: 'false', rig: true },
    protectFirNeeds: 'true', protectNonFirNeeds: false }, equipped);
  assert.deepEqual(sparsePatch.excludedEquipment, { dogtag: true, holster: true, rig: true });
  assert.equal(sparsePatch.protectFirNeeds, false);
  assert.equal(sparsePatch.protectNonFirNeeds, false);
  assert.deepEqual(normalizeBackpackSettings(JSON.parse(JSON.stringify(sparsePatch))), sparsePatch);
});

test('先交付价格和带数量的任务需求，再根据 √ 释放或保持保护', async () => {
  const { image, rect, pockets, label } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  label(1051, 875);
  const calls = [];
  const final = await analyzeBackpackImage({ ...image, economyItems: [plainItem], mode: 'pve',
    getNeeds: () => ({ rows: [{ kind: 'task', text: '需要带出', count: 2, fir: true },
      { kind: 'hideout', text: '不缺的模块', count: 1, fir: false }], inventory: { remaining: 2, firRemaining: 2 } }),
    ocrBox: () => '拾取物品', onProvisional: payload => calls.push(payload) });
  assert.equal(calls.length, 1);
  const [before] = calls[0].rows;
  const [after] = final.rows;
  assert.equal(calls[0].phase, 'provisional');
  assert.equal(final.phase, 'final');
  assert.equal(before.totalPrice, after.totalPrice);
  assert.deepEqual(before.bounds, after.bounds);
  assert.equal(before.advice, 'keep');
  assert.equal(before.firPending, true);
  assert.deepEqual(before.requirements, [{ kind: 'task', text: '需要带出', count: 2, fir: true }]);
  assert.equal(after.advice, 'low');
  assert.equal(after.fir, 'absent');
  assert.deepEqual(after.requirements, []);
  const confirmed = rowOf({ getNeeds: () => ({ rows: before.requirements }) }, { fir: 'confirmed' });
  assert.equal(confirmed.advice, 'keep');
  assert.deepEqual(confirmed.requirements, before.requirements);
});

test('任务开门钥匙在其它需求已满足时仍自留，包括兼作交付的钥匙', () => {
  for (const usage of [{ category: 'key' }, { opensDoor: true, fir: true }]) {
    const getNeeds = () => ({ rows: [{ kind: 'task', text: '开锁任务', ...usage }],
      inventory: { remaining: 0, firRemaining: 0 } });
    const result = rowOf({ getNeeds }, { fir: 'absent' });
    assert.equal(result.advice, 'keep');
    assert.deepEqual(result.requirements, [{ kind: 'task', text: '开锁任务 · 开门', count: 1, fir: false }]);
    assert.equal(rowOf({ getNeeds, protectNonFirNeeds: false }).advice, 'keep');
    assert.equal(rowOf({ getNeeds, policy: { backpackProtectKeys: false } }).advice, 'low');
  }
});

test('FIR 与非 FIR 缺口独立保护，未知需求仍待核对', () => {
  const task = { kind: 'task', text: '带√任务', count: 2, fir: true };
  const hideout = { kind: 'hideout', text: '普通藏身处', count: 1, fir: false };
  const getNeeds = () => ({ rows: [task, hideout], inventory: { remaining: 3, firRemaining: 2 } });
  const noFir = rowOf({ getNeeds, protectFirNeeds: false }, { fir: 'pending' });
  assert.equal(noFir.advice, 'keep');
  assert.equal(noFir.fir, 'pending');
  assert.equal(noFir.firPending, false);
  assert.deepEqual(noFir.requirements, [hideout]);
  const firOnly = { getNeeds, protectNonFirNeeds: false };
  const pending = rowOf(firOnly, { fir: 'pending' });
  assert.equal(pending.advice, 'keep');
  assert.equal(pending.firPending, true);
  assert.deepEqual(pending.requirements, [task]);
  const noBadge = rowOf(firOnly, { fir: 'absent' });
  assert.equal(noBadge.advice, 'low');
  assert.deepEqual(noBadge.requirements, []);
  assert.equal(rowOf(firOnly, { fir: 'confirmed' }).advice, 'keep');
  const disabled = { protectFirNeeds: false, protectNonFirNeeds: false };
  assert.equal(rowOf({ ...disabled, getNeeds }, { fir: 'confirmed' }).advice, 'low');
  assert.equal(rowOf({ ...disabled, getNeeds: () => null }).advice, 'review');
  assert.equal(rowOf({ ...disabled, getNeeds }, { item: { ...plainItem, nameEn: 'Euros' } }).advice, 'keep');
});

test('弹层画面可选估值装备，医疗耐久尾字与截断短名单独处理', async () => {
  const { image, rect, pockets, label, pixel } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  label(875, 645);
  label(1051, 875);
  for (let x = 404; x < 470; x++) pixel(x, 678, [222, 222, 222]);
  const gun = { ...plainItem, id: 'gun', name: '步枪', short: 'M4A1', w: 5, h: 2, types: ['gun'] };
  const med = { ...plainItem, id: 'med', name: '止血剂', w: 1, h: 1, types: ['meds'] };
  const mag = { ...plainItem, id: 'mag', name: '弹鼓', short: 'PMAG D-60', w: 1, h: 2 };
  const { BACKPACK_EQUIPMENT_SLOTS } = require('../src/backpack-value-contract');
  assert.deepEqual(detectBackpackRegions(image).regions.filter(r => r.source === 'equipment').map(r => r.container).sort(),
    BACKPACK_EQUIPMENT_SLOTS.filter(key => !['rig', 'dogtag'].includes(key)).sort());
  assert.deepEqual(detectBackpackRegions(image, { excludedEquipment: { primary: true, scabbard: true, earpiece: true } })
    .regions.filter(r => r.source === 'equipment').map(r => r.container).sort(),
    BACKPACK_EQUIPMENT_SLOTS.filter(key => !['primary', 'scabbard', 'earpiece', 'rig', 'dogtag'].includes(key)).sort());
  const result = await analyzeBackpackImage({ ...image, includeEquipment: true, economyItems: [gun, med, mag],
    getNeeds: emptyNeeds, ocrBox: box => box.x < 875 ? 'M4A1 Custom' : box.y < 700 ? '止血剂 5' : 'PMAG D-6' });
  assert.deepEqual(result.rows.map(r => [r.itemId, r.count]), [['med', 1], ['mag', 1], ['gun', 1]]);
  assert.deepEqual(result.rows[2].bounds, { x: 87, y: 668, w: 421, h: 167 });
  assert.equal(result.rows[2].container, 'primary');
  assert.equal(result.rows[2].width, 5);
  const excluded = await analyzeBackpackImage({ ...image, includeEquipment: true, excludedEquipment: { primary: true },
    economyItems: [gun, med, mag], getNeeds: emptyNeeds, ocrBox: box => {
      assert.ok(box.x >= 875, 'excluded equipment should never reach OCR');
      return box.y < 700 ? '止血剂 5' : 'PMAG D-6';
    } });
  assert.deepEqual(excluded.rows.map(row => row.itemId), ['med', 'mag']);
});

test('6B45 通用、医疗和突击胸挂使用同名方形图标分别匹配，护甲槽按装备类型匹配', async () => {
  const { inflateSync } = require('node:zlib');
  const templates = require('./backpack-6b45-icons.json');
  const items = require('../data/economy-dump.json').items.filter(item => Object.hasOwn(templates, item.id));
  const { image, pockets, rect, pixel } = gameFrame();
  pockets(875, 645);
  rect(1055, 223, 86, 337);
  const detection = detectBackpackRegions(image);
  const rig = detection.regions.find(r => r.source === 'equipment' && r.container === 'rig');
  const armor = detection.regions.find(r => r.source === 'equipment' && r.container === 'armor');
  assert.deepEqual([rig.x, rig.y, rig.w, rig.h], [874, 221, 172, 172]);
  assert.equal(detectBackpackRegions(image, { excludedEquipment: { rig: true } }).regions
    .some(r => r.source === 'equipment' && r.container === 'rig'), false);

  const paintIcon = (box, template) => {
    const [w, h, base64] = template;
    const icon = inflateSync(Buffer.from(base64, 'base64'));
    for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) {
      const i = (Math.round(y * (h - 1) / (box.h - 1)) * w + Math.round(x * (w - 1) / (box.w - 1))) * 4;
      pixel(box.x + x, box.y + y, icon.subarray(i, i + 3));
    }
    for (let x = 108; x < 156; x++) pixel(box.x + x, box.y + 8, [222, 222, 222]);
  };
  const body = items.find(item => item.types.includes('armor'));
  paintIcon(armor, templates[body.id].icon);
  for (const item of items.filter(item => item.types.includes('rig'))) {
    paintIcon(rig, templates[item.id].icon);
    const result = await analyzeBackpackImage({ ...image, economyItems: items, detection: { ...detection, regions: [armor, rig] },
      getNeeds: emptyNeeds, ocrBox: () => '6B45' });
    assert.deepEqual(result.rows.map(row => [row.container, row.itemId]), [['armor', body.id], ['rig', item.id]]);
    assert.equal(result.rows[1].perSlot, result.rows[1].totalPrice / 12);
  }
});

test('穿戴背包和特殊格按本地占格估值，排除不影响内容区或其他特殊格', async () => {
  const { image, pockets, rect, pixel } = gameFrame();
  pockets(875, 645);
  rect(1051, 875, 170, 84);
  const detection = detectBackpackRegions(image, { excludedEquipment: { special2: true, dogtag: false } });
  const slots = detection.regions.filter(r => r.source === 'equipment');
  assert.ok(slots.some(r => r.container === 'dogtag'));
  assert.deepEqual(slots.filter(r => r.container.startsWith('special')).map(r => r.container), ['special1', 'special3']);
  const labels = { backpack: 'Trooper 35', special1: 'Surv12', special3: '千扰器', armband: 'Evaslon' };
  const regions = slots.filter(r => labels[r.container]);
  for (const r of regions) for (let j = 10; j < 35; j++) pixel(r.x + r.w - j, r.y + 8, [225, 225, 225]);
  const result = await analyzeBackpackImage({ ...image, detection: { ...detection, regions }, getNeeds: emptyNeeds,
    economyItems: require('../data/economy-dump.json').items,
    ocrBox: box => labels[regions.find(r => box.x >= r.x && box.x < r.x + r.w && Math.abs(box.y - r.y) < 10).container] });
  assert.deepEqual(result.rows.map(r => [r.container, r.width, r.height, !!r.itemId]), [
    ['backpack', 5, 7, true], ['special1', 3, 1, true], ['special3', 1, 1, true], ['armband', 1, 1, true],
  ]);
  for (const row of result.rows) assert.equal(row.perSlot, row.totalPrice / (row.width * row.height));
  const excluded = detectBackpackRegions(image, { excludedEquipment: { backpack: true, special1: true } });
  assert.ok(excluded.regions.some(r => r.source === 'backpack'));
  assert.ok(!excluded.regions.some(r => ['backpack', 'special1', 'dogtag'].includes(r.container)));
});

test('保险识别区分邻边、完整橙框和空心盾牌；开启后保留报价并取消低价提示', () => {
  const { isInsuredSlot } = require('../src/backpack-value-roi');
  const { image, pixel } = gameFrame();
  const orange = [54, 129, 193];
  const box = { x: 100, y: 100, w: 84, h: 84 };
  const check = () => isInsuredSlot(image, box, 84);
  for (let i = 100; i < 184; i++) pixel(100, i, orange);
  assert.equal(check(), false);
  for (let i = 100; i < 184; i++) { pixel(i, 100, orange); pixel(i, 183, orange); }
  assert.equal(check(), true);
  image.pixels.fill(0);
  for (let y = 0; y < 15; y++) for (let x = -6; x <= 6; x++) {
    if (y < 2 || Math.abs(Math.abs(x) - Math.min(6, 14 - y)) <= 1) pixel(169 + x, 161 + y, orange);
  }
  assert.equal(check(), true);
  assert.equal(rowOf({}, { insured: true }).advice, 'low');
  const kept = rowOf({ backpackIgnoreInsured: true }, { insured: true });
  assert.equal(kept.advice, 'value');
  assert.equal(kept.perSlot, 6000);
  assert.equal(rowOf({ backpackIgnoreInsured: true }).advice, 'low');
});

test('保护策略与低价提醒分别开关，关闭一个策略不影响其他保护与待核对', () => {
  for (const [key, details, needs] of [
    ['TaskItems', { questItem: true }], ['Money', { nameEn: 'Euros' }],
    ['Tasks', {}, { rows: [{ kind:'task' }] }], ['Hideout', {}, { rows: [{ kind:'hideout' }] }],
  ]) {
    const value = policy => rowOf({ policy, getNeeds: () => needs || emptyNeeds() }, { item: { ...plainItem, ...details } });
    assert.equal(value({}).advice, 'keep', key);
    assert.equal(value({ ['backpackProtect' + key]: false }).advice, 'low', key);
  }
  assert.equal(rowOf({ policy: { backpackWarnLow: false } }).advice, 'value');
  assert.equal(rowOf({ policy: { backpackWarnLow: false }, getNeeds: () => null }).advice, 'review');
  const { normalizeBackpackSettings } = require('../src/backpack-value-contract');
  const id = '5448fee04bdc2dbc018b4567';
  const cfg = normalizeBackpackSettings({ backpackFoodExceptions: [id, null, id, 'bad'] });
  assert.deepEqual(normalizeBackpackSettings({ backpackKeepFood: false }, cfg).backpackFoodExceptions, [id]);
  assert.deepEqual(normalizeBackpackSettings({ backpackFoodExceptions: [] }, cfg).backpackFoodExceptions, []);
});

test('截图估值标注已有钥匙，不多留一把，另有上交缺口时照常留', () => {
  const doorStatus = {owned:true,label:'仓库已有'};
  const onlyDoor = {kind:'task', text:'开锁任务', category:'key', doorStatus};
  const getNeeds = () => ({rows:[onlyDoor],inventory:{remaining:0,firRemaining:0}});
  const result = rowOf({getNeeds});
  assert.equal(result.advice,'low');
  assert.equal(result.requirements[0].ownedKey,'仓库已有');
  assert.deepEqual(rowOf({getNeeds,policy:{backpackProtectKeys:false}}).requirements,[]);
  const dual = {...onlyDoor,category:'plain',opensDoor:true,count:2};
  const missing = () => ({rows:[dual],inventory:{remaining:1,firRemaining:0}});
  assert.equal(rowOf({getNeeds:missing}).advice,'keep');
});
