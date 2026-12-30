const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('资料库五组导航使用唯一页签，角色状态、技能、特质相邻，切页同步高亮和无障碍标记', () => {
  const source = fs.readFileSync('renderer/library.js', 'utf8');
  const state = { tab: 'items' };
  const nav = {
    dataset: {}, addEventListener(type, fn) { this[type] = fn; },
    set innerHTML(html) {
      this.html = html;
      this.buttons = [...html.matchAll(/data-tab="([^"]+)"/g)].map(([, id]) => {
        const button = { 'data-tab': id, getAttribute: key => button[key],
          setAttribute(key, value) { this[key] = value; }, removeAttribute(key) { delete this[key]; },
          classList: { toggle(key, active) { button[key] = active; } } };
        return button;
      });
    },
    querySelectorAll() { return this.buttons; },
  };
  const paint = require('node:vm').runInNewContext(
    source.slice(source.indexOf('const TABS ='), source.indexOf('const DUMPS =')) +
    source.slice(source.indexOf('function paintTabs()'), source.indexOf('function paintMode()')) + 'paintTabs',
    { state, $: () => nav, escapeHtml: String, switchTab: id => { state.tab = id; } });
  paint();
  const groups = [...nav.html.matchAll(/role="group" aria-labelledby="([^"]+)"><span [^>]*id="\1">([^<]+)<\/span>(.*?)<\/div><\/div>/g)];
  assert.deepEqual(groups.map(g => g[2]), ['物品装备', '基地', '制作交易', '角色', '地图资料']);
  const character = groups.find(g => g[2] === '角色');
  assert.deepEqual([...character[3].matchAll(/data-tab="([^"]+)"/g)].map(m => m[1]), ['player-status', 'skills', 'traits']);
  assert.equal(nav.buttons.length, 17);
  assert.equal(new Set(nav.buttons.map(b => b['data-tab'])).size, 17);
  for (const button of nav.buttons) {
    nav.click({ target: { closest: () => button }, detail: 0 });
    paint();
    assert.deepEqual(nav.buttons.filter(b => b.active), [button]);
    assert.deepEqual(nav.buttons.filter(b => b['aria-current'] === 'page'), [button]);
  }
});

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

test('设施和详情挤占高度时列表仍能滚动，账本分栏和金额格随资料库字号调整', () => {
  const css = fs.readFileSync('renderer/library.css', 'utf8');
  assert.match(css, /\.library-facilities \.facility-tile button\s*\{[^}]*flex: 1 0 auto/);
  assert.match(css, /\.tab\s*\{[^}]*font-size:\s*min\(1rem, 2\.5vw\)/);
  assert.match(css, /\.library-title-strip\s*\{[^}]*font-size:\s*min\(1rem, 16px\)/);
  assert.match(css, /\.lib-detail\s*\{[^}]*max-height:\s*clamp\(45%, 11rem, 72%\)/);
  assert.match(css, /\.lib-list\s*\{[^}]*min-height:\s*0/);
  assert.match(css, /\.list-host\s*\{[^}]*overflow:\s*auto[^}]*container-type:\s*inline-size/);
  assert.match(css, /\.list-summary \+ \.table-wrap\s*\{[^}]*min-height:[^}]*rem/);
  assert.match(css, /@container\s*\(width [^{}]*rem[^{}]*\{\s*\.ledger\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(css, /\.ledger-slots\s*\{[^}]*grid-template-columns:[^}]*rem/);
});
