'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const art = import('../renderer/common/stash-art.js');
const item = { grid: 'case-grid.webp', icon: 'case-icon.webp' };

// 只看 WebP 文件头即可确认格子原图的分辨率，无需启动 Electron。
function webpSize(file, dir = 'item-icons') {
  const b = fs.readFileSync(path.join(__dirname, '../data', dir, file));
  return webpDimensions(b);
}

function webpDimensions(b) {
  switch (b.toString('ascii', 12, 16)) {
    case 'VP8L': return [(b.readUInt16LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >>> 14) & 0x3fff) + 1];
    case 'VP8X': return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
    case 'VP8 ': return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    default: assert.fail('物品图片缺少 WebP 文件头');
  }
}

test('4×4 幸运 Scav 垃圾箱优先使用足够覆盖默认格子的本地原图', async () => {
  const { stashArtHtml } = await art;
  const box = require('../data/economy-dump.json').items.find(i => i.nameEn === 'Lucky Scav Junk box');
  const grid = webpSize(box.grid), icon = webpSize(box.icon);
  assert.ok(grid.every((side, i) => side >= 4 * 58 && side > icon[i]));
  assert.ok(webpSize(box.id + '.webp', 'item-art').every((side, i) => side >= grid[i]));
  for (const data of [box, { id: box.id }]) {
    const html = stashArtHtml(data, { w: 4, h: 4 });
    assert.ok(html.includes('data-stash-id="' + box.id + '"'));
    assert.ok(html.includes('src="app://data/item-art/' + box.id + '.webp"'));
    assert.ok(html.includes('data-icon="app://data/item-icons/' + box.grid + '"'));
    assert.match(html, /<img class="thumb" alt="" loading="lazy" decoding="async"/);
  }
});

test('格子拒绝外部地址、路径穿越和 HTML 注入，只有小图或没有图片时可直接显示', async () => {
  const { stashArtHtml } = await art;
  for (const bad of ['https://outside.invalid/item.webp', '../file.webp', 'x" onerror="oops.webp']) {
    const html = stashArtHtml({ id: bad, grid: bad, icon: item.icon }, {});
    assert.equal(html.includes(bad), false);
    assert.match(html, /src="app:\/\/data\/item-icons\/case-icon.webp"/);
    assert.match(stashArtHtml({ id: bad, grid: bad, icon: bad }), /src="app:\/\/renderer\/common\/item-placeholder.svg"/);
  }
});

async function mount(slot, complete = false, naturalWidth = 0, naturalHeight = 0, source = item) {
  const { stashArtHtml, wireStashArt } = await art;
  const html = stashArtHtml(source, slot);
  const attr = name => html.match(new RegExp(' ' + name + '="([^"]+)"'))?.[1];
  const img = Object.assign(new EventTarget(), {
    src: attr('src'), naturalWidth, naturalHeight, complete,
    getAttribute(name) { return this[name]; },
    dataset: { axis: attr('data-axis'), icon: attr('data-icon'), last:attr('data-last'), print:attr('data-print') },
    classList: { toggle(name, enabled) { this[name] = enabled; } },
  });
  const host = { querySelectorAll: () => [img] };
  wireStashArt(host);
  wireStashArt(host);
  return img;
}

test('独立仓库窗口处理已缓存与异步失败，格子图 → 小图 → 占位图，每次只切换一次', async () => {
  for (const cached of [false, true]) {
    const img = await mount({ w: 1, h: 2 }, cached);
    if (!cached) img.dispatchEvent(new Event('error'));
    assert.equal(img.src, 'app://data/item-icons/case-icon.webp');
    img.dispatchEvent(new Event('error'));
    assert.equal(img.src, 'app://renderer/common/item-placeholder.svg');
    img.dispatchEvent(new Event('error'));
    assert.equal(img.src, 'app://renderer/common/item-placeholder.svg');
  }
});

test('按真实图片方向适配横竖格子，方形图片或方格不转', async () => {
  for (const [w, h, iw, ih, rotated] of [
    [2, 5, 316, 127, true], [5, 2, 127, 316, true], [2, 5, 127, 316, false],
    [1, 2, 64, 64, false], [2, 2, 127, 64, false],
  ]) {
    const cached = await mount({ w, h }, true, iw, ih);
    assert.equal(cached.classList.rotated, rotated);
    const img = await mount({ w, h });
    Object.assign(img, { naturalWidth: iw, naturalHeight: ih });
    img.dispatchEvent(new Event('load'));
    assert.equal(img.classList.rotated, rotated);
  }
});

test('项目 S2 横幅上的卷筒实际为竖向，横放才转；其他同尺寸图片沿用通常方向', async () => {
  const docs = require('../data/economy-dump.json').items;
  const project = docs.find(i=>i.short==='项目 S2');
  const technical = docs.find(i=>i.short==='技术 S2');
  const portrait = await mount({w:1,h:2},true,258,512,project);
  assert.equal(portrait.classList['stash-roll'],false);
  assert.equal(portrait.classList.rotated,false);
  // 只有高清图失败并回退至旧横幅后才需要按卷筒方向裁切。
  function failToBanner(image) {
    image.dispatchEvent(new Event('error'));
    image.naturalWidth = 512;
    image.naturalHeight = 350;
    image.dispatchEvent(new Event('load'));
    return image;
  }
  failToBanner(portrait);
  assert.equal(portrait.classList['stash-roll'],true);
  assert.equal(portrait.classList.rotated,false);
  assert.equal(failToBanner(await mount({w:2,h:1},true,258,512,project)).classList.rotated,true);
  assert.equal((await mount({w:1,h:2},true,512,350,technical)).classList['stash-roll'],false);
  assert.equal((await mount({w:1,h:2},true,64,127,project)).classList['stash-roll'],false);
  assert.equal((await mount(undefined,true,512,350,project)).classList['stash-roll'],false);
});

test('长语言角标缩小并保留完整悬停文字，切回短名恢复字号', async () => {
  const {applyItemCaption} = await import('../renderer/common/item-presentation.js');
  const el = {classList:{contains:()=>false,toggle(name,enabled){this[name]=enabled;}}};
  for (const label of ['Technical S2','Ибупрофен','技术 S2']) {
    applyItemCaption(el,label);
    assert.equal(el.textContent,label);
    assert.equal(el.title,label);
    assert.equal(el.classList['long-caption'],label!=='技术 S2');
  }
});

test('无字原图清单和资源一致，摄像头的 SPEC 及颜色来自游戏物品信息', async () => {
  const { backgrounds, specialSlots, artAliases } = await import('../renderer/common/item-art-data.js');
  const { validWebp } = require('../tools/fetch-item-icons');
  const dir = path.resolve(__dirname,'../data/item-art');
  assert.deepEqual(Object.keys(backgrounds).filter(id=>!artAliases[id]).map(id => id+'.webp').sort(),fs.readdirSync(dir).sort());
  for (const id of Object.keys(backgrounds)) {
    assert.match(id,/^(?:[a-f0-9]{24}|customdogtags12345678910)$/);
    const b = fs.readFileSync(path.join(dir,(artAliases[id]||id)+'.webp'));
    assert.ok(validWebp(b));
    assert.ok(b.toString('ascii',12,16) === 'VP8L' ? b[24] & 16 : b[20] & 16, id+' 缺少透明通道');
    assert.ok(Math.max(...webpDimensions(b)) >= 512, id+' 检视图长边不足 512 像素');
    if (id === '6a91b5142f7e57600b0a4ccc') assert.deepEqual(webpDimensions(b), [1024,1024]);
  }
  const items = require('../data/economy-dump.json').items;
  assert.deepEqual(specialSlots,new Set(items.filter(i=>i.types.includes('specialSlot')).map(i=>i.id)));
  for (const name of ['ComTac 2','6B47','Gzhel-K','物流办公室','摄像头','布洛芬']) {
    const it = items.find(i=>i.short===name);
    assert.equal(backgrounds[it.id],it.bg,name);
    const grid = webpSize(it.grid);
    assert.ok(webpSize(it.id+'.webp','item-art').every((side, i) => side >= grid[i]), name);
    if (name==='摄像头') {
      const html=(await art).stashArtHtml(it,it);
      assert.match(html,/data-special="1"/);
      assert.match(html,/data-item-bg="orange"/);
    }
  }
});

test('有英文的旧图不叠字，加载失败后按原图、格子图、图标顺序回退', async () => {
  const items = require('../data/economy-dump.json').items;
  const {itemArt} = await import('../renderer/common/item-art.js');
  const cam = items.find(i=>i.short==='摄像头');
  const img = await mount(cam,false,0,0,cam);
  assert.ok(img.src.includes('/item-art/'));
  img.dispatchEvent(new Event('error'));
  assert.ok(img.src.endsWith(cam.icon));
  assert.equal(img.dataset.hasPrint,undefined);
  img.dispatchEvent(new Event('error'));
  assert.ok(img.src.endsWith(cam.grid));
  assert.equal(img.dataset.hasPrint,'');
  const old = itemArt('unknown',{w:2,h:1},item.grid,item.icon);
  assert.deepEqual(old.sources,[item.grid,item.icon]);
  assert.equal(old.labeled,old.sources[0]);
  assert.equal(itemArt('unknown',{w:1,h:1},item.grid,item.icon).sources[0],item.icon);
  const { applyItemCaption } = await import('../renderer/common/item-presentation.js');
  const frame = {dataset:{}};
  const tile = {classList:{contains:()=>true},querySelector:()=>frame};
  applyItemCaption(tile,'摄像头');
  assert.equal(frame.dataset.gameLabel,'摄像头');
  applyItemCaption(tile,'');
  assert.equal(frame.dataset.gameLabel,undefined);
});
