import * as layout from './route-hud-layout.js';
const routeHudLayout = globalThis.SunMapRouteHudLayout || layout.default?.routeHudLayout;

// 预览按 1080p 等比缩放。拖到边缘后，下一次拖动从卡片实际中心起算，避免鼠标先走一段空程。
export function routeHudPosition(rect, x, y) {
  const percent = (p, start, length) => Math.max(0, Math.min(100, Math.round((p - start) / length * 100)));
  return { routeHudX: percent(x, rect.left, rect.width), routeHudY: percent(y, rect.top, rect.height) };
}

export function bindRouteHudEditor(dialog, read, save) {
  const $ = sel => dialog.querySelector(sel);
  const editor = $('#route-hud-editor'), box = $('.sp-route'), screen = $('.sp-route-screen');
  const card = $('.sp-route-card'), expand = $('[data-hud="expand"]');
  const controls = { routeHudX:$('#set-route-hud-x'), routeHudY:$('#set-route-hud-y'), routeHudScale:$('#set-route-hud-scale') };
  const config = () => ({ routeHudX:read('route-hud-x'), routeHudY:read('route-hud-y'), routeHudScale:read('route-hud-scale') });
  let drag;
  function paint() {
    const cfg = config();
    const { x,y,width,height,scale,percent } = routeHudLayout(cfg);
    card.style.left = x / 1920 * 100 + '%';
    card.style.top = y / 1080 * 100 + '%';
    card.style.transform = 'scale(' + screen.clientWidth / 1920 * scale + ')';
    $('.sp-route-info').textContent = percent + '% · ' + width + ' × ' + height + ' px（1080p） · 拖动移位，滚轮缩放';
  }
  function adjust(values, commit = true) {
    for (const [key, value] of Object.entries(values)) controls[key].value = value;
    paint();
    if (commit) save(values);
  }
  card.onpointerdown = e => {
    if (e.button !== 0 || drag) return;
    const r = card.getBoundingClientRect();
    drag = { id:e.pointerId, dx:r.left + r.width / 2 - e.clientX, dy:r.top + r.height / 2 - e.clientY, initial:config() };
    card.setPointerCapture(e.pointerId);
  };
  card.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    drag.position = routeHudPosition(screen.getBoundingClientRect(), e.clientX + drag.dx, e.clientY + drag.dy);
    adjust(drag.position, false);
  };
  card.onpointerup = e => {
    if (drag?.id !== e.pointerId) return;
    if (drag.position) save(drag.position);
    drag = null;
  };
  card.onlostpointercapture = () => {
    if (drag) adjust(drag.initial, false);
    drag = null;
  };
  card.onkeydown = e => {
    const dir = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0] }[e.key];
    if (!dir || drag) return;
    e.preventDefault();
    const cfg = config();
    adjust(routeHudPosition({ left:0,top:0,width:100,height:100 }, cfg.routeHudX + dir[0], cfg.routeHudY + dir[1]));
  };
  screen.addEventListener('wheel', e => {
    e.preventDefault();
    if (drag || !e.deltaY) return;
    const size = controls.routeHudScale;
    size.value = Number(size.value) - Math.sign(e.deltaY) * 5;
    size.dispatchEvent(new Event('input', { bubbles:true }));
  }, { passive:false });
  $('[data-hud="center"]').onclick = () => adjust({ routeHudX:50, routeHudY:50 });
  $('[data-hud="reset"]').onclick = () => adjust({ routeHudX:50, routeHudY:50, routeHudScale:100 });
  expand.onclick = () => {
    if (editor.open) return editor.close();
    editor.append(box);
    expand.textContent = '完成';
    editor.showModal();
    paint();
  };
  editor.onclose = () => {
    editor.before(box);
    expand.textContent = '放大画布';
    paint();
  };
  dialog.addEventListener('close', () => editor.close());
  $('#edit-route-hud').onclick = () => {
    $('[data-scene="route"]').click();
    expand.click();
  };
  new ResizeObserver(() => { if (screen.clientWidth) paint(); }).observe(screen);
  return paint;
}
