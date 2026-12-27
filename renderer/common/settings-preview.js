import { fieldOf, readLiveValue } from './settings-live.js';
import { mapLabelFontSize, markerFontSize, selfMarkerSize } from './map-view.js';

// 预览只读控件。数字框尚未失焦时也要响应，不能为了看一眼就创建真实浮窗。
export function previewScene(id) {
  if (/^set-(mini($|-)|player-avatar)/.test(id)) return 'radar';
  if (/^set-(auto-zoom|map-opacity|quest-opacity|player-marker-size|marker-.+|label-scale|offfloor)$/.test(id)) return 'map';
  return null;
}

export function markerSample(read) {
  const min = read('marker-min'), max = Math.max(min, read('marker-max'));
  const icon = Math.max(min, Math.min(max, 26 * read('marker-scale')));
  const label = markerFontSize({ markerLabelScale: read('marker-label-scale') }, 'extract_pmc', 1);
  const place = mapLabelFontSize(1, read('label-scale'), false, { min, max });
  return { min, max, icon, label, place, player: 2 * selfMarkerSize(false, 1, read('player-marker-size')) };
}

export function radarSample(read, zoom, fitted, width, height) {
  const size = read('mini-size');
  // 以最大窗口为参照，避免每次自动铺满导致调大小看不出差别。
  const scale = Math.min(width, height) / (fitted ? size : fieldOf('#set-mini-size').max);
  const percent = read('mini-guide-size');
  return { size, scale, percent, photo: Math.round(size * percent / 100),
    zoom: read('mini-' + zoom + '-zoom'), position: read('mini-guide-position') };
}

const hudColumns = [
  ['icon', '', '◈', '▣'], ['', '物品', '显卡', '螺母'], ['slots', '占格', '2', '1'],
  ['cell', '单格价', '90k', '8k'], ['advice', '建议', '自留', '可舍弃'],
  ['unit', '单价', '180k', '8k'], ['total', '总价', '180k', '8k'],
  ['source', '来源', '跳蚤', '商人'], ['needs', '需求', '任务', '—'],
];

export function bindSettingsPreview(dialog, getAvatar) {
  const $ = sel => dialog.querySelector(sel);
  const read = key => {
    const sel = '#set-' + key;
    return readLiveValue(fieldOf(sel), $(sel));
  };
  const panel = $('#display-preview'), canvas = $('#sp-canvas');
  const info = $('.sp-info'), radar = $('.sp-radar'), guide = $('#mini-guide');
  let page, scene = 'map', zoom = 'default', fitted = false;
  const pressed = (el, active) => el.setAttribute('aria-pressed', String(active));

  const rows = [1, 2, 3].map(i => {
    const row = $('#hud-preview table').insertRow();
    return hudColumns.map(col => {
      const cell = row.insertCell();
      cell.textContent = col[i];
      return cell;
    });
  });
  function paintHud() {
    const scale = read('backpack-scale');
    $('.sp-hud table').style.zoom = scale;
    hudColumns.forEach(([key], i) => {
      const hidden = key && !read('backpack-' + key);
      for (const row of rows) row[i].hidden = !!hidden;
    });
    $('#hud-preview figcaption').textContent = '估值示例 · ' + Math.round(100 * scale) + '%';
  }

  function paintHealth() {
    const mode = read('health-position');
    const visible = read('mini-radar') && read('mini');
    const screen = $('.sp-screen');
    screen.dataset.position = mode === 'radar' && !visible ? 'top' : mode;
    const mini = $('.sp-small-radar');
    mini.hidden = !visible;
    mini.style.borderRadius = read('mini-shape') === 'circle' ? '50%' : '4px';
    screen.style.setProperty('--radar-size', (100 * read('mini-size') / 1920) + '%');
    $('#health-preview figcaption').textContent = mode === 'radar' && !visible
      ? '雷达未显示时，健康提示在左上角' : '健康提示示例 · ' + $('#set-health-position').selectedOptions[0].text;
  }

  function paintMap() {
    const m = markerSample(read);
    const sample = $('.sp-map');
    const tile = sample.querySelector('.sp-tile');
    tile.style.opacity = read('map-opacity');
    tile.style.transform = read('auto-zoom') ? 'scale(1.5)' : '';
    $('.sp-zone').style.opacity = read('quest-opacity');
    $('.sp-place').style.fontSize = m.place + 'px';
    $('.sp-exit').style.fontSize = m.label + 'px';
    $('.sp-exit img').style.width = m.icon + 'px';
    const lock = $('.sp-lock');
    lock.hidden = read('offfloor') === 'hide';
    lock.style.opacity = read('offfloor') === 'ghost' ? '.4' : '1';
    lock.style.width = m.min + 'px';
    sample.querySelector('.sp-player').style.width = m.player + 'px';
    const capped = m.icon < 26 * read('marker-scale') ? '（已达上限）' : '';
    info.textContent = '标记 ' + read('marker-scale') + '× · ' + Math.round(m.icon) + ' px' + capped +
      ' · 范围 ' + m.min + '–' + m.max + ' px · 个人标 ' + Math.round(m.player) + ' px';
  }

  function paintRadar() {
    const r = radarSample(read, zoom, fitted, canvas.clientWidth, canvas.clientHeight);
    radar.style.width = r.size + 'px';
    radar.style.transform = 'scale(' + r.scale + ')';
    radar.style.setProperty('--radar-unit', r.size / 100 + 'px');
    radar.style.opacity = read('mini-opacity');
    $('.sp-disc').style.borderRadius = read('mini-shape') === 'circle' ? '50%' : '8px';
    radar.querySelector('.sp-tile').style.backgroundSize = 100 * r.zoom + '%';
    const avatar = $('.sp-avatar');
    avatar.hidden = read('mini-player-style') !== 'avatar';
    radar.querySelector('.sp-player').hidden = !avatar.hidden;
    if (!avatar.hidden) {
      const src = getAvatar();
      avatar.src = /^data:image\/webp;base64,[\w+/=]+$/.test(src) ? src : './guide.png';
    }
    guide.hidden = !read('mini-spawn-guide');
    guide.dataset.position = r.position;
    guide.style.setProperty('--guide-width', r.percent + '%');
    for (const btn of guide.querySelectorAll('[data-command]')) btn.hidden = !read('mini-' + btn.dataset.command);
    $('#mini-guide-controls').hidden = !guide.querySelector('button:not([hidden])');
    const picture = guide.hidden ? '攻略图已关闭' : '图宽 ' + r.percent + '%（' + r.photo + ' px）· ' +
      $('#set-mini-guide-position').selectedOptions[0].text + ' · ' + read('mini-spawn-radius') + ' m 内';
    info.textContent = r.size + ' × ' + r.size + ' px · ' + r.zoom + '× · ' + picture;
    for (const btn of panel.querySelectorAll('[data-zoom]')) pressed(btn, btn.dataset.zoom === zoom);
    pressed($('.sp-fit'), fitted);
  }

  function paint(nextPage) {
    if (nextPage) page = nextPage;
    if (page === 'general') return paintHealth();
    if (page === 'value') return paintHud();
    if (page !== 'map') return;
    for (const btn of panel.querySelectorAll('[data-scene]')) pressed(btn, btn.dataset.scene === scene);
    radar.hidden = scene !== 'radar';
    $('.sp-map').hidden = !radar.hidden;
    $('.sp-options').hidden = radar.hidden;
    if (canvas.hidden) return;
    if (radar.hidden) paintMap();
    else paintRadar();
  }

  panel.addEventListener('click', ({ target }) => {
    if (target.dataset.scene) scene = target.dataset.scene;
    else if (target.dataset.zoom) zoom = target.dataset.zoom;
    else if (target.matches('.sp-fit')) fitted = !fitted;
    else if (target.matches('.sp-toggle')) {
      canvas.hidden = !canvas.hidden;
      target.setAttribute('aria-expanded', String(!canvas.hidden));
      target.textContent = canvas.hidden ? '展开' : '收起';
    } else return;
    paint();
  });
  function follow({ target }) {
    if (!target.id?.startsWith('set-')) return;
    if (page === 'map') {
      const next = previewScene(target.id);
      if (!next) return;
      scene = next;
      if (target.id === 'set-mini-indoor-zoom') zoom = 'indoor';
      if (target.id === 'set-mini-default-zoom') zoom = 'default';
      if (target.id === 'set-mini-size') fitted = false;
    } else if (!/^set-(backpack-|health-position)/.test(target.id)) return;
    paint();
  }
  for (const event of ['focusin', 'input', 'change']) dialog.addEventListener(event, follow);
  dialog.refreshPreview = paint;
  const header = $('.settings-header');
  const resize = new ResizeObserver(() => {
    if (!dialog.open) return;
    dialog.style.setProperty('--preview-top', header.offsetHeight + 10 + 'px');
    if (page === 'map' && scene === 'radar' && !canvas.hidden) paintRadar();
  });
  resize.observe(header);
  resize.observe(canvas);
}
