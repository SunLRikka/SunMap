const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('深浅预览与资料库共享完整配色，价格颜色不自引用', () => {
  const css = fs.readFileSync('renderer/common/library-appearance.css', 'utf8');
  const colors = theme => [...css.split('[data-library-theme="' + theme + '"]')[1].split('}')[0]
    .matchAll(/(--[a-z0-9-]+):\s*#[0-9a-f]{6};/g)].map(match => match[1]).sort();
  assert.deepEqual(colors('wiki'), colors('dark'));
  assert.ok(colors('dark').includes('--green'));
  for (const page of ['library', 'map']) {
    assert.match(fs.readFileSync('renderer/' + page + '.html', 'utf8'), /common\/library-appearance\.css/);
  }
});

test('设置输入即时更新预览与已打开的资料库，资料库也能反向切换主题', async () => {
  const { bindAppearance } = await import('../renderer/common/library-appearance.js');
  const root = () => ({ dataset: {}, style: {
    setProperty(k, v) { this[k] = v; }, getPropertyValue(k) { return this[k]; },
  } });
  const card = root(), library = root(), theme = new EventTarget(), menu = new EventTarget(), size = new EventTarget();
  const config = {};
  const save = patch => { Object.assign(config, patch); settings(config); opened(config); };
  const settings = bindAppearance(card, theme, size, save);
  const opened = bindAppearance(library, menu, null, save);
  save({ libraryTheme: 'unknown', libraryFontSize: 41 });
  assert.equal(theme.value, 'dark');
  assert.equal(size.value, 14);
  theme.value = 'wiki';
  theme.dispatchEvent(new Event('change'));
  Object.assign(size, { validity: { valid: true }, valueAsNumber: 20 });
  size.dispatchEvent(new Event('input'));
  assert.deepEqual(config, { libraryTheme: 'wiki', libraryFontSize: 20 });
  for (const node of [card, library]) {
    assert.equal(node.dataset.libraryTheme, 'wiki');
    assert.equal(node.style['--library-font-size'], '20px');
  }
  menu.value = 'dark';
  menu.dispatchEvent(new Event('change'));
  assert.equal(theme.value, 'dark');
});

test('字号只在外观区，资料库排版按根字号缩放', () => {
  const html = fs.readFileSync('renderer/map.html', 'utf8');
  assert.equal(html.match(/id="set-library-font-size"/g).length, 1);
  assert.match(html.split('data-settings-panel="appearance"')[1].split('data-settings-panel=')[0], /set-library-font-size/);
  const css = fs.readFileSync('renderer/library.css', 'utf8');
  assert.match(css, /:root\s*{\s*font-size: var\(--library-font-size/);
  assert.doesNotMatch(css, /font-size:\s*\d+px/);
});
