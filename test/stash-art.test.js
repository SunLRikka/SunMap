'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const art = import('../renderer/common/stash-art.js');
const item = { grid: 'case-grid.webp', icon: 'case-icon.webp' };

// 只看 WebP 文件头即可确认格子原图的分辨率，无需启动 Electron。
function webpSize(file) {
  const b = fs.readFileSync(path.join(__dirname, '../data/item-icons', file));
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
  for (const data of [box, { id: box.id }]) {
    const html = stashArtHtml(data, { w: 4, h: 4 });
    assert.ok(html.includes('src="app://data/item-icons/' + box.grid + '"'));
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
    dataset: { axis: attr('data-axis'), icon: attr('data-icon') },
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
  const portrait = await mount({w:1,h:2},true,512,350,project);
  assert.equal(portrait.classList['stash-roll'],true);
  assert.equal(portrait.classList.rotated,false);
  assert.equal((await mount({w:2,h:1},true,512,350,project)).classList.rotated,true);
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
