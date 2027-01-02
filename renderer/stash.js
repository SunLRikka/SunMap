import { setupItemPresentation } from './common/item-presentation.js';
import { bindReferenceViewer } from './common/phase6-map-ui.js';
setupItemPresentation(bindReferenceViewer().open);
import { itemCategories } from './common/item-categories.js';
import { createStashView } from './common/library-stash.js';
import { mascotActive, syncTraderCostume } from './common/mascot-portraits.js';
import './common/library-filters.js';
import { fleaSearchTerm } from './common/flea-search.js';

const { api } = window;
const handbook = fetch('app://data/economy-dump.json').then(response=>response.json())
  .then(data=>itemCategories(data)).catch(()=>null);
let companion = false, jumpZoom = false;
function applyStashSettings(config) {
  if (!config) return;
  companion = mascotActive(config);
  jumpZoom = config.stashJumpZoom === true;
  syncTraderCostume(config, document);
}
const filterStore = api.getState().then(state => {
  applyStashSettings(state.config);
  return state.config?.libraryFilters;
}).catch(() => ({}))
  .then(raw => globalThis.SunMapLibraryFilters.createLibraryFilterStore(raw, patch => api.setConfig(patch)));
const host = document.querySelector('#stash');
const search = document.querySelector('#q');
const message = document.querySelector('#message');
const fullscreen = document.querySelector('#fullscreen');
// 列表图标、名称和卡片空白区各自有动作，按实际命中的元素显示提示。
const hint = document.createElement('div');
hint.className = 'stash-hint';
hint.setAttribute('role', 'tooltip');
const hideHint = () => hint.remove();
document.addEventListener('pointerover', event => {
  if (event.target.closest('[data-item-copy],[data-item-detail]')) return hideHint();
  const art = event.target.closest('.stash-card .stash-art');
  const owner = event.target.closest('[data-hint]');
  if (!owner || !owner.dataset.hint) return hideHint();
  hint.textContent = art ? '打开物品资料 · ' + owner.querySelector('[data-name]').textContent : owner.dataset.hint;
  (owner.closest('dialog') || document.body).append(hint);
  hint.style.left = Math.max(8,Math.min(event.clientX + 14,innerWidth - hint.offsetWidth - 8)) + 'px';
  hint.style.top = (event.clientY + 20 + hint.offsetHeight <= innerHeight - 8 ?
    event.clientY + 20 : Math.max(8,event.clientY - hint.offsetHeight - 12)) + 'px';
});
for (const type of ['pointerout','pointerdown','keydown','scroll']) document.addEventListener(type,hideHint,true);
window.addEventListener('blur', hideHint);
let snapshot, next, timer, version = 0;
function notify(text) {
  message.textContent = text;
  message.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => { message.hidden = true; }, 3200);
}
const report = error => notify(error.message || '操作失败，请重试');
const draw = createStashView({
  host, notify, companion: () => companion, jumpZoom: () => jumpZoom,
  setQuery: value => { search.value = value; },
  link: request => api.libraryLinkStash(request).catch(report),
  keep: request => api.keepStashItem(request).catch(err => { report(err); return false; }),
  async copy(row, full) {
    const term = full ? row.name : fleaSearchTerm(row);
    try { await navigator.clipboard.writeText(term); notify('已复制 · ' + term); }
    catch { notify('复制失败 · ' + term); }
  },
  detail: (id, tab = 'items', mode) => api.openLibrary({ tab, id, mode }).catch(report),
  task: id => api.openLibraryMapDetail({kind:'task',id}).catch(report),
  gotoDoor: (row, door) => api.gotoMap({ id:door.mapId, x:door.x, z:door.z,
    group:'lock', keyId:row.id, keyName:row.name }).catch(report),
});
function render(refresh = false) {
  if (!snapshot) return;
  if (next) search.value = next.q || '';
  draw(snapshot, search.value, next?.id, { refresh: refresh && !next });
  next = null;
}
async function refresh() {
  const token = ++version;
  try {
    const [result, forMode, tree] = await Promise.all([api.libraryCollectionState(true), filterStore, handbook]);
    if (token !== version) return;
    snapshot = { ...result, tree, ...forMode(result.mode) };
    const mode = document.querySelector('#mode');
    const label = result.mode === 'regular' ? 'PVP' : result.mode.toUpperCase();
    if (label !== mode.textContent) mode.textContent = label;
    render(true);
  } catch (error) {
    if (token !== version) return;
    if (!snapshot) host.textContent = '库存读取失败，请重新打开仓库。';
    report(error);
  }
}
// 同一批核对会逐件通知，等整批写完再重画一次。
let pending;
function schedule() {
  clearTimeout(pending);
  pending = setTimeout(refresh, 65);
}
// 日志也能切换角色，不能只监听手动改设置。
let lastMode;
api.onState(({ gameMode, config }) => {
  applyStashSettings(config);
  if (gameMode && gameMode !== lastMode && gameMode !== snapshot?.mode) schedule();
  lastMode = gameMode;
});
api.onQuestInventoryChanged(schedule);
api.onLibraryCollectionChanged(schedule);
api.onPricesUpdated(schedule);
api.onStashGoto(target => { next = target; refresh(); });
search.oninput = () => render();
document.querySelector('#shot').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  api.openCollectionShot('stash').catch(report);
};
fullscreen.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(report);
document.onfullscreenchange = () => { fullscreen.textContent = document.fullscreenElement ? '退出全屏' : '全屏 F11'; };
document.addEventListener('keydown', event => {
  if (event.key === 'F11') { event.preventDefault(); fullscreen.click(); }
  if (event.ctrlKey && event.key.toLowerCase() === 'f') { event.preventDefault(); search.select(); search.focus(); }
  if (event.key === 'Escape' && !document.querySelector('dialog[open]') && !(event.target === search && search.value)) {
    host.querySelector('[data-close-case]')?.click();
  }
});
refresh();
