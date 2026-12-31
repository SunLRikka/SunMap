import * as data from './progress-data.js';
import { appendWikiButtons } from './wiki-links.js';
import { itemArt } from './item-art.js';

const { languages } = globalThis.SunMapProgress || data.default;
const languageKey = 'sunmap.item-language';
const read = async name => {
  const response = await fetch('app://data/item-labels/' + name + '.json');
  if (!response.ok) throw Error('未收录');
  return response.json();
};
let descriptions;
function node(tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  return el;
}

export function inspectionData(item, localized) {
  const isTask = item.storyOnly || item.taskOnly;
  const zh = value => typeof value === 'string' && /[\p{Script=Han}]/u.test(value) && value.trim();
  const description = zh(localized) || zh(item.description) || '暂未收录中文说明。';
  const category = zh(item.categoryName) || (isTask ? '任务物品' : '物品');
  const weight = Number.isFinite(item.weight) ? item.weight.toLocaleString('zh-CN', { maximumFractionDigits:4 }) + ' 千克' : '';
  const size = item.w > 0 && item.h > 0 ? item.w + ' × ' + item.h + ' 格' : '';
  const flea = isTask ? '任务专用' : item.blocked ? '禁止交易' : item.minFlea == null ? '购买等级未收录' :
    (item.minFlea || 15) + ' 级可购买';
  const imagePath = file => /^[\w-]+\.webp$/.test(file) ? 'app://data/item-icons/'+file : '';
  const { sources } = itemArt(item.id, item, imagePath(item.grid), imagePath(item.icon));
  return { category, description, size, weight, flea, sources };
}

async function inspect(id) {
  if (!/^[a-f0-9]{24}$/i.test(id)) return;
  if (document.querySelector('.game-inspect[open]')) return;
  const dialog = node('dialog');
  dialog.className = 'game-inspect';
  dialog.setAttribute('aria-label','原版物品详情');
  dialog.onclose = () => dialog.remove();
  const header = node('div'), close = node('button','×'), title = node('strong','正在读取…');
  header.className = 'inspect-title';
  close.type = 'button';
  close.title = '关闭（Esc）';
  close.setAttribute('aria-label','关闭');
  close.onclick = () => dialog.close();
  header.append(title,close);
  const body = node('div');
  body.className = 'inspect-body';
  dialog.append(header,body);
  document.body.append(dialog);
  dialog.showModal();
  const [item,detail] = await Promise.all([window.api.inspectItem(id).catch(() => null),
    descriptions ||= read('description').catch(() => ({}))]);
  if (!dialog.open) return;
  if (!item) { title.textContent = '暂无物品资料'; return; }
  const { category, description, size, weight, flea, sources } = inspectionData(item, detail[id]);
  const stage = node('div'), image = node('img');
  stage.className = 'inspect-stage';
  stage.append(image);
  image.draggable = false;
  image.alt = item.name;
  const next = () => {
    if (!sources.length) image.onerror = null;
    image.src = sources.shift() || 'app://renderer/common/item-placeholder.svg';
  };
  image.onerror = next;
  next();
  const info = node('dl'), footer = node('footer');
  title.textContent = item.name;
  title.title = item.name;
  for (const [label, value] of [['类别',category],['尺寸',size],['重量',weight],['跳蚤市场',flea]]) {
    if (value) info.append(node('dt',label),node('dd',value));
  }
  appendWikiButtons(footer, {type:item.types?.includes('keys')?'key':'item',id,en:item.wiki}, url => window.api.openExternal(url));
  body.append(stage,info,node('p',description));
  dialog.append(footer);
}

export function applyItemCaption(el, text) {
  if (el.classList.contains('qcarry-chip')) {
    const art = el.querySelector('.carry-art');
    if (!art) return;
    if (text) art.dataset.gameLabel = text;
    else delete art.dataset.gameLabel;
  } else {
    text ||= '';
    if (el.textContent !== text) el.textContent = text;
    el.title = text;
    // 不逐格读取 scrollWidth，避免大仓库重绘时反复触发布局。
    el.classList.toggle('long-caption', text.length >= 9);
  }
}

export function setupItemPresentation() {
  const select = document.querySelector('[data-item-language]');
  if (select) {
    for (const [id,label] of Object.entries(languages)) select.add(new Option(label,id));
    select.add(new Option('仅看原图','original'));
    select.onchange = () => {
      localStorage.setItem(languageKey,select.value);
      update();
    };
  }
  const selector = '[data-item-label]';
  const root = document.querySelector('#qcarry-body') || document.querySelector('#stash') || document.querySelector('#list-host');
  let captions = {}, version = 0;
  function apply(el) {
    applyItemCaption(el, captions[el.dataset.itemLabel]);
  }
  async function update() {
    const requested = localStorage.getItem(languageKey);
    const language = requested === 'original' || Object.hasOwn(languages,requested) ? requested : 'ch';
    if (select) select.value = language;
    const ticket = ++version;
    document.documentElement.classList.toggle('item-no-labels', language === 'original');
    if (language === 'original') {
      captions = {};
      document.querySelectorAll(selector).forEach(apply);
      return;
    }
    const labels = await read(language).catch(() => ({}));
    const fallback = language === 'ch' ? {} : await read('ch').catch(() => ({}));
    if (ticket !== version) return;
    captions = { ...fallback, ...labels };
    document.querySelectorAll(selector).forEach(apply);
  }
  // 仅监听物品区域的新增节点。全图 MutationObserver 会把地图拖动和任务列表重绘也卷进来。
  if (root) {
    new MutationObserver(records => {
      for (const record of records) for (const child of record.addedNodes) {
        if (child.nodeType !== 1) continue;
        if (child.matches(selector)) apply(child);
        child.querySelectorAll(selector).forEach(apply);
      }
    }).observe(root,{ subtree:true,childList:true });
    window.addEventListener('storage',event => { if (event.key === languageKey) update(); });
    update();
  }
  document.addEventListener('click', event => {
    const id = event.target.closest('[data-inspect-item]')?.dataset.inspectItem;
    if (id) inspect(id);
  });
}
