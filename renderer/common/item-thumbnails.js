import { localItemImage } from './item-art.js';
import { extraLabels } from './item-art-data.js';
import * as data from './progress-data.js';

const { languages } = globalThis.SunMapProgress || data.default;
const languageKey = 'sunmap.item-language';
export async function readItemLabels(name) {
  const response = await fetch('app://data/item-labels/' + name + '.json');
  if (!response.ok) throw Error('未收录');
  return response.json();
}

// 任务、交换、截图核对等入口既有字符串模板也有复用的 DOM。只处理加载完成的本地物品图，
// 不观察整棵地图的节点变化，也不在长列表每次重绘时同步测量格子尺寸。
export function setupItemThumbnails(onLabels) {
  let captions = null;
  const tried = new WeakMap();
  function caption(frame) {
    const label = captions && (captions[frame.dataset.iconLabel] || frame.querySelector('img')?.dataset.itemShort);
    if (label) frame.dataset.gameLabel = label;
    else delete frame.dataset.gameLabel;
  }
  function loaded(img) {
    if (img.tagName !== 'IMG' || !img.isConnected) return;
    const src = img.getAttribute('src');
    const photo = localItemImage(src, img.dataset.artId);
    if (!photo || img.closest('.stash-slot,.qcarry-chip,.inspect-stage,.shot-viewer')) return;
    let frame = img.parentElement;
    // 主列表和仓库提供自己的回退链。其余入口在获得原图之前保留能显示的旧图。
    if (photo.original && src !== photo.original && tried.get(img) !== src &&
        !frame.matches('.stash-art,.carry-art') && !img.matches('.thumb')) {
      tried.set(img,src);
      img.dataset.artId = photo.id;
      img.src = photo.original;
      return;
    }
    if (!frame.matches('.stash-art,.carry-art,.stash-shot-icon,.item-picture')) {
      frame = document.createElement('span');
      frame.className = 'item-picture';
      img.before(frame);
      frame.append(img);
    }
    if (photo.bg && src === photo.original) frame.dataset.itemBg = photo.bg;
    else if (frame.classList.contains('item-picture')) delete frame.dataset.itemBg;
    if (photo.printed) {
      delete frame.dataset.iconLabel;
      delete frame.dataset.gameLabel;
    } else {
      frame.dataset.iconLabel = photo.id;
      caption(frame);
    }
  }
  document.addEventListener('load',event=>loaded(event.target),true);
  document.addEventListener('error',event=>{
    const img = event.target;
    const fallback = tried.get(img);
    if (!fallback || img.src !== localItemImage(fallback)?.original) return;
    // 先恢复已经成功显示过的本地图片，避免旧入口的错误处理提前移除整张缩略图。
    event.stopImmediatePropagation();
    img.src = fallback;
  },true);
  for (const img of [...document.images]) if (img.complete && img.naturalWidth) loaded(img);
  // 背包浮窗只需监听同源设置变化，不引入检视、Wiki 和大图查看器。
  const select = document.querySelector('[data-item-language]');
  if (select) {
    for (const [id,label] of Object.entries(languages)) select.add(new Option(label,id));
    select.add(new Option('仅看原图','original'));
    select.onchange = () => {
      localStorage.setItem(languageKey,select.value);
      update();
    };
  }
  let version = 0;
  async function update() {
    const requested = localStorage.getItem(languageKey);
    const language = requested === 'original' || Object.hasOwn(languages,requested) ? requested : 'ch';
    if (select) select.value = language;
    const ticket = ++version;
    document.documentElement.classList.toggle('item-no-labels', language === 'original');
    if (language === 'original') captions = null;
    else {
      const labels = await readItemLabels(language).catch(() => ({}));
      const fallback = language === 'ch' ? {} : await readItemLabels('ch').catch(() => ({}));
      if (ticket !== version) return;
      captions = { ...extraLabels, ...fallback, ...labels };
    }
    document.querySelectorAll('[data-icon-label]').forEach(caption);
    onLabels?.(captions || {});
  }
  window.addEventListener('storage',event => { if (event.key === languageKey) update(); });
  update();
}
