import { bindF3Preview } from './f3-preview.js';
import { bindRouteHudEditor } from './settings-route-hud.js';
import './drop-mark.js';
import { drawRings, ringDistances } from './map-tools.js';
import { fieldOf, readLiveValue } from './settings-live.js';
import { mapLabelFontSize, markerFontSize, selfMarkerSize } from './map-view.js';
import { bindNearbyLayout, createNearbySpawnCard } from './nearby-spawn.js';

// 预览只读控件。数字框尚未失焦时也要响应，不能为了看一眼就创建真实浮窗。
export function previewScene(id) {
  if (id.startsWith('set-route-hud-')) return 'route';
  if (/^set-(mini($|-)|player-avatar)/.test(id)) return 'radar';
  if (id.startsWith('set-nearby-') || /^set-range-(rings|step|max)$/.test(id)) return 'map';
  if (/^set-(raid-immersive|carry-(?:raid-)?position|auto-zoom|map-opacity|quest-opacity|player-marker-size|marker-.+|label-scale|offfloor)$/.test(id)) return 'map';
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

const hudColumns = [['icon', ''], ['', '物品'], ['slots', '占格'], ['unit', '单价'], ['total', '总价'],
  ['cell', '单格价'], ['advice', '建议'], ['source', '来源'], ['needs', '需求']];
const advice = { keep: '建议保留', low: '低单格价', review: '待确认', value: '—' };
const prices = { stable: '稳定估值', flea: '跳蚤', trader: '商人', manual: '手动' };
const price = n => Number.isFinite(n) ? '₽' + Math.round(n).toLocaleString('zh-CN') : '—';

export function orderPreviewRows(rows, sort) {
  if (!sort) return rows;
  const [key, direction] = sort.split('-');
  const sign = direction === 'asc' ? 1 : -1;
  const amount = row => key === 'advice'
    ? ({ low: 0, value: 1, keep: 2 })[row.advice] : row[key];
  return [...rows].sort((a, b) => {
    const x = amount(a), y = amount(b);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.isFinite(y) - Number.isFinite(x);
    return (x - y) * sign;
  });
}

export function bindSettingsPreview(dialog, getAvatar, saveRouteHud) {
  const previewF3 = bindF3Preview(dialog);
  const $ = sel => dialog.querySelector(sel);
  for (const key of ['icon', 'position']) {
    const source = $('#set-backpack-drop-' + key);
    $('#set-backpack-need-' + key).replaceChildren(...Array.from(source.options, option => option.cloneNode(true)));
  }
  const read = key => {
    const sel = '#set-' + key;
    return readLiveValue(fieldOf(sel), $(sel));
  };
  const panel = $('#display-preview'), canvas = $('#sp-canvas');
  const paintRoute = bindRouteHudEditor(dialog, read, saveRouteHud);
  const info = $('.sp-info'), radar = $('.sp-radar'), guide = $('#mini-guide');
  let page, scene = 'map', zoom = 'default', fitted = false;
  const pressed = (el, active) => el.setAttribute('aria-pressed', String(active));

  const stage = $('.sp-nearby-stage'), card = stage.querySelector('.nearby-spawn-card');
  const setCard = bindNearbyLayout(card);
  const sample = createNearbySpawnCard(card, { onSnooze() {}, onDisable() {}, onInspect() {} });
  sample.update([{ label: '化学品 - 4 · 在海关找到装有化学品的载具', spawnKey: 'chemical-4',
    imageUrl: $('#mini-guide-image').getAttribute('src'), meters: 12, sameFloor: true }]);
  let showNearby = false, showLayout = false, hudRevision = 0;
  window.api.onPricesUpdated(() => { if (dialog.open && page === 'value') paintHud(); });
  async function paintHud() {
    $('#need-options').hidden = !read('backpack-warn-low-needs');
    for (const kind of ['drop', 'need']) {
      const group = $('#' + kind + '-options');
      const settings = Object.fromEntries([...group.querySelectorAll('[id^="set-backpack-"]')].map(input => {
        const field = fieldOf('#' + input.id);
        return [field.path, readLiveValue(field, input)];
      }));
      const size = window.AquaDropMark.paint(group.querySelector('.drop-mark'), settings, kind === 'need');
      group.querySelector('output').textContent = size + '%';
    }
    const revision = ++hudRevision;
    const scale = read('backpack-scale');
    const table = $('.sp-hud table'), caption = $('#hud-preview figcaption');
    table.style.zoom = scale;
    const filters = Object.fromEntries(Object.keys(advice).map(k => [k, read('backpack-filter-' + k)]));
    const policy = Object.fromEntries([...dialog.querySelectorAll('input[id^="set-backpack-"][type=checkbox]')]
      .map(input => [fieldOf('#' + input.id)?.path, input.checked]).filter(([key]) => key && !key.includes('.')));
    const result = await window.api.backpackPreview({ policy, filters, strategy: read('backpack-strategy'),
      threshold: read('backpack-threshold'), preferManual: read('prefer-manual'),
      protectFir: read('backpack-protect-fir') }).catch(() => false);
    if (hudRevision !== revision) return;
    table.replaceChildren();
    if (!result) {
      caption.textContent = result === null ? '正在加载本地报价…' : '本地报价暂时不可用';
      return;
    }
    const columns = hudColumns.filter(([key]) => !key || read('backpack-' + key));
    const heading = table.insertRow();
    for (const [, text] of columns) heading.insertCell().textContent = text;
    for (const e of orderPreviewRows(result.rows, read('backpack-sort'))) {
      const row = table.insertRow();
      row.dataset.advice = e.advice;
      const values = { '': e.name, slots: e.width + '×' + e.height,
        unit: price(e.unitPrice), total: price(e.totalPrice), cell: price(e.perSlot),
        advice: advice[e.advice],
        source: prices[e.priceSource] || '—', needs: e.requirements?.[0]?.text || '—' };
      for (const [key] of columns) {
        const cell = row.insertCell();
        if (key === 'icon' && e.iconUrl) {
          const img = document.createElement('img');
          img.src = e.iconUrl; img.alt = '';
          cell.append(img);
          if (policy.backpackShowPeerNeeds && e.requirements?.length) {
            cell.classList.add('sp-peer-need');
            cell.dataset.sunTip = '队友需要 · 示例';
          }
        } else cell.textContent = values[key] || '';
      }
    }
    const summary = result.rows.length ? '显示 ' + result.rows.length + ' 项' : '当前筛选无匹配物品';
    caption.textContent = '「短缺」示例 · ' + summary + ' · 总估值 ' +
      price(result.inventoryValue ?? result.totals.knownValue) + ' · ' + Math.round(100 * scale) + '%';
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
    const distances = read('range-rings') ? ringDistances(read('range-step'), read('range-max')) : [];
    const cx = sample.clientWidth / 2, cy = sample.clientHeight / 2;
    const far = distances.at(-1);
    const scale = Math.max(1, Math.min(cx - 24, cy - 6)) / (far || 1);
    drawRings($('.sp-rings'), { x: 0, z: 0 }, distances,
      (x,z) => ({ x: cx + x * scale, y: cy + z * scale }), 'sp-range-rings');
    if (far) info.textContent += ' · 测距环 ' + distances.length + ' 圈，最远 ' + far + ' 米';
    const layout = $('.sp-layout');
    layout.hidden = !showLayout;
    if (showLayout) {
      const raid = showLayout !== 'set-carry-position';
      const immersive = raid && read('raid-immersive');
      const placement = read(raid ? 'carry-raid-position' : 'carry-position');
      layout.classList.toggle('immersive', immersive);
      layout.classList.toggle('top', placement === 'top');
      const chip = layout.querySelector('b');
      chip.hidden = placement === 'hide' || (immersive && placement === 'sidebar');
      chip.textContent = placement === 'corner' ? '本图要带 ▸' : '本图要带 · 钥匙 ×1';
      const labels = { top: '本图要带居中', corner: '本图要带收至左下角', hide: '本图要带自动隐藏',
        sidebar: immersive ? '展开左栏查看清单' : '本图要带在任务栏底部' };
      info.textContent = (raid ? '局内预览 · ' + (immersive ? '两侧收起' : '沿用两侧开合') : '局外预览') + ' · ' + labels[placement];
    }
    stage.hidden = !showNearby || !read('nearby-reminders');
    if (!showNearby) return;
    const w = document.getElementById('map-root').clientWidth || 1280;
    const h = document.getElementById('map-root').clientHeight || 720;
    stage.style.width = w + 'px'; stage.style.height = h + 'px';
    stage.style.transform = 'translate(-50%,-50%) scale(' + Math.min(canvas.clientWidth / w, canvas.clientHeight / h) + ')';
    setCard({ nearbyGuideOpacity: read('nearby-guide-opacity'), nearbyGuideSize: read('nearby-guide-size'), nearbyGuidePosition: read('nearby-guide-position'),
      nearbyGuideX: read('nearby-guide-x'), nearbyGuideY: read('nearby-guide-y') });
    info.textContent = stage.hidden ? '主地图刷点提醒已关闭' : '化学品 - 4 · 卡宽 ' + read('nearby-guide-size') +
      ' px · ' + $('#set-nearby-guide-position').selectedOptions[0].text + ' · 窗口内自动适配';
  }

  function paintRadar() {
    const r = radarSample(read, zoom, fitted, canvas.clientWidth, canvas.clientHeight);
    radar.style.width = r.size + 'px';
    const size = r.size;
    const area = { x: (size - window.screen.availWidth) / 2, y: (size - window.screen.availHeight) / 2,
      width: window.screen.availWidth, height: window.screen.availHeight };
    const rect = globalThis.radarGuideRect({ x: 0, y: 0, width: size, height: size }, area,
      { miniGuideSize: r.percent, miniGuidePosition: r.position, miniGuideX: read('mini-guide-x'), miniGuideY: read('mini-guide-y') });
    const left = Math.min(0, rect.x), top = Math.min(0, rect.y);
    const w = Math.max(size, rect.x + rect.width) - left, h = Math.max(size, rect.y + rect.height) - top;
    const scale = Math.min(r.scale, canvas.clientWidth / w, canvas.clientHeight / h);
    const shift = ' translate(' + ((size - w) / 2 - left) + 'px,' + ((size - h) / 2 - top) + 'px)';
    radar.style.transform = read('mini-spawn-guide') ? 'scale(' + scale + ')' + shift : 'scale(' + r.scale + ')';
    radar.style.setProperty('--radar-unit', r.size / 100 + 'px');
    // 两个窗口各自合成透明度，父级只负责缩放和定位。
    $('.sp-disc').style.opacity = read('mini-opacity');
    guide.style.opacity = globalThis.radarGuideOpacity({ miniGuideOpacity: read('mini-guide-opacity') });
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
    Object.assign(guide.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' });
    for (const btn of guide.querySelectorAll('[data-command]')) btn.hidden = !read('mini-' + btn.dataset.command);
    $('#mini-guide-controls').hidden = !guide.querySelector('button:not([hidden])');
    const picture = guide.hidden ? '攻略图已关闭' : '图宽 ' + r.percent + '%（' + rect.width + ' px）· ' +
      $('#set-mini-guide-position').selectedOptions[0].text + ' · ' + read('mini-spawn-radius') + ' m 内';
    info.textContent = r.size + ' × ' + r.size + ' px · ' + r.zoom + '× · ' + picture;
    for (const btn of panel.querySelectorAll('[data-zoom]')) pressed(btn, btn.dataset.zoom === zoom);
    pressed($('.sp-fit'), fitted);
  }

  function paint(nextPage) {
    if (nextPage) page = nextPage;
    if (nextPage) previewF3(page);
    if (page === 'general') return paintHealth();
    if (page === 'value') return paintHud();
    if (page !== 'map') return;
    for (const btn of panel.querySelectorAll('[data-scene]')) pressed(btn, btn.dataset.scene === scene);
    radar.hidden = scene !== 'radar';
    $('.sp-map').hidden = scene !== 'map';
    $('.sp-options').hidden = radar.hidden;
    panel.classList.toggle('sp-route-active', scene === 'route');
    $('.sp-route').hidden = scene !== 'route' || canvas.hidden;
    if (canvas.hidden) return;
    if (scene === 'route') paintRoute();
    else if (radar.hidden) paintMap();
    else paintRadar();
  }

  panel.addEventListener('click', ({ target }) => {
    if (target.dataset.scene) {
      scene = target.dataset.scene;
      showNearby = showLayout = false;
      if (scene === 'route' && canvas.hidden) {
        canvas.hidden = false;
        const button = $('.sp-toggle');
        button.setAttribute('aria-expanded', 'true');
        button.textContent = '收起';
      }
    }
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
      showNearby = target.id.startsWith('set-nearby-');
      showLayout = ['set-raid-immersive', 'set-carry-position', 'set-carry-raid-position'].includes(target.id) && target.id;
      if (target.id === 'set-mini-indoor-zoom') zoom = 'indoor';
      if (target.id === 'set-mini-default-zoom') zoom = 'default';
      if (target.id === 'set-mini-size') fitted = false;
    } else if (!/^set-(backpack-|prefer-manual|health-position)/.test(target.id)) return;
    paint();
  }
  for (const event of ['focusin', 'input', 'change']) dialog.addEventListener(event, follow);
  dialog.addEventListener('click', ({ target }) => {
    if (page !== 'map') return;
    const card = target.closest('.sec-toggle')?.closest('.settings-card:not(.collapsed)');
    const sample = card?.querySelector('#set-mini, #set-mini-guide-opacity, #set-nearby-guide-opacity, #set-map-opacity, #set-offfloor, #set-range-rings');
    if (sample) follow({ target: sample });
  });
  dialog.refreshPreview = paint;
  const header = $('.settings-header');
  const resize = new ResizeObserver(() => {
    if (!dialog.open) return;
    dialog.style.setProperty('--preview-top', header.offsetHeight + 10 + 'px');
    if (page === 'map' && !canvas.hidden) paint();
  });
  resize.observe(header);
  resize.observe(canvas);
}
