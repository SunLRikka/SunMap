import { inspectionStats, statPairs, appendStats } from './inspection-stats.js';
import { appendWikiButtons } from './wiki-links.js';
import { containerInfo, loadContainerLayouts, showContainerLayout } from './container-space.js';
import { itemArt, isItemArtId } from './item-art.js';
import { setupItemThumbnails } from './item-thumbnails.js';
import { wireLightboxImage } from './phase6-map-ui.js';

import { itemDescriptions } from './item-descriptions.js';
export { itemDescriptions };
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

export function showItemFootprint(item) {
  if (!item || document.querySelector('.footprint[open]') || ![item.w,item.h].every(n=>Number.isInteger(n)&&n>0&&n<=64)) return;
  const dlg=node('dialog'), header=node('header'), close=node('button','×'), grid=node('div'), img=node('img');
  dlg.className='container-layout footprint';
  dlg.setAttribute('aria-label',item.name+' 外部占格');
  close.type='button';
  close.setAttribute('aria-label','关闭');
  close.onclick=()=>dlg.close();
  header.append(node('strong',item.name),close);
  grid.className='footprint-grid';
  grid.style.setProperty('--cols',item.w);
  grid.style.setProperty('--rows',item.h);
  const {sources}=inspectionData(item);
  const next=()=>{ if(!sources.length) img.onerror=null; img.src=sources.shift()||'app://renderer/common/item-placeholder.svg'; };
  img.onerror=next;
  img.alt=item.name;
  img.draggable=false;
  next();
  grid.append(img,node('small',item.short||item.name));
  dlg.append(header,grid,node('footer','外部占格　'+item.w+' × '+item.h+'　共 '+(item.w*item.h)+' 格'));
  dlg.onclose=()=>dlg.remove();
  document.body.append(dlg);
  dlg.showModal();
}

export async function fillLibraryStats(host,item) {
  if (!host) return;
  const [stats,descriptions]=await Promise.all([inspectionStats(item.id),itemDescriptions()]);
  if(!host.isConnected || host.dataset.inspectionStats!==item.id) return;
  const rows=statPairs(stats);
  if(stats.category) rows.unshift(['分类',stats.category]);
  appendStats(host,rows);
  const text=descriptions[item.id] || item.description;
  if(text) {
    const d=node('details');
    d.className='inspect-description';
    d.append(node('summary','物品说明'),node('p',text));
    host.after(d);
  }
}

async function inspect(id, openImage) {
  if (!isItemArtId(id)) return;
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
  const [item,detail,layouts,stats] = await Promise.all([window.api.inspectItem(id).catch(() => null),
    itemDescriptions(),loadContainerLayouts(),inspectionStats(id)]);
  if (!dialog.open) return;
  if (!item) { title.textContent = '暂无物品资料'; return; }
  const { category, description, size, weight, flea, sources } = inspectionData(item, detail[id]);
  const stage = node('div'), image = node('img');
  stage.className = 'inspect-stage';
  stage.append(image);
  image.draggable = false;
  image.dataset.artId = id;
  image.alt = item.name;
  const next = () => {
    if (!sources.length) image.onerror = null;
    image.src = sources.shift() || 'app://renderer/common/item-placeholder.svg';
  };
  image.onerror = next;
  next();
  if (openImage) wireLightboxImage(image,openImage,item.name);
  const info = node('div'), footer = node('footer');
  info.className='inspection-stats';
  title.textContent = item.name;
  title.title = item.name;
  stage.append(node('small',stats.category||category));
  if (weight) stage.append(node('b',item.weight.toFixed(3)+' kg'));
  const rows=statPairs(stats);
  if(size) {
    const button=node('button',size);
    button.type='button';
    button.className='footprint-button';
    button.setAttribute('aria-haspopup','dialog');
    button.onclick=()=>showItemFootprint(item);
    rows.push(['外部占格',button]);
  }
  const container = containerInfo(item, layouts);
  if (container) {
    const space = node('button', container.capacity + ' 格');
    space.type = 'button';
    space.className = 'space-button';
    space.dataset.sunTip = '查看内部排版';
    space.setAttribute('aria-haspopup','dialog');
    space.onclick = () => showContainerLayout(item, container);
    rows.push(['提供空间',space]);
  }
  rows.push(['跳蚤市场',flea,item.minFlea>15||item.blocked?'restricted':'']);
  appendStats(info,rows);
  dialog.style.setProperty('--stat-rows',Math.ceil(rows.length/2));
  appendWikiButtons(footer, {type:item.types?.includes('keys')?'key':'item',id,en:item.wiki}, url => window.api.openExternal(url));
  body.append(stage,footer,info,node('p',description));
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
    if (!el.closest?.('.stash-slot')) el.title = text;
    // 不逐格读取 scrollWidth，避免大仓库重绘时反复触发布局。
    el.classList.toggle('long-caption', text.length >= 9);
  }
}

export function setupItemPresentation(openImage) {
  const selector = '[data-item-label]';
  const root = document.querySelector('#qcarry-body') || document.querySelector('#stash') || document.querySelector('#list-host');
  let captions = {};
  function apply(el) {
    applyItemCaption(el, captions[el.dataset.itemLabel]);
  }
  setupItemThumbnails(labels => {
    captions = labels;
    document.querySelectorAll(selector).forEach(apply);
  });
  // 仅监听物品区域的新增节点。全图 MutationObserver 会把地图拖动和任务列表重绘也卷进来。
  if (root) {
    new MutationObserver(records => {
      for (const record of records) for (const child of record.addedNodes) {
        if (child.nodeType !== 1) continue;
        if (child.matches(selector)) apply(child);
        child.querySelectorAll(selector).forEach(apply);
      }
    }).observe(root,{ subtree:true,childList:true });
  }
  document.addEventListener('click', event => {
    const id = event.target.closest('[data-inspect-item]')?.dataset.inspectItem;
    if (id) inspect(id,openImage);
  });
}
