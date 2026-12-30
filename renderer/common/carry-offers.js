import { profileIcon } from './profile-icons.js';
import * as levels from './trader-level.js';
import { carryArt } from './item-art.js';

const { formatTraderLevel } = globalThis.AquaTraderLevel || levels.default;
const rub = price => price.toLocaleString('zh-CN') + ' ₽';
function line(kind, text) {
  const node = document.createElement('div');
  node.className = 'supply-' + kind;
  if (text) node.textContent = text;
  return node;
}

function status(ready, label) {
  const el = line('status');
  el.dataset.status = ready == null ? 'unknown' : ready ? 'open' : 'locked';
  if (ready != null) el.innerHTML = profileIcon(ready ? 'unlocked' : 'locked');
  el.append(label || (ready == null ? '待核对' : ready ? '已解锁' : '未解锁'));
  return el;
}

function market(entry, quote) {
  const row = line('market', '跳蚤市场');
  if (entry.blocked) row.append(status(false, '不可交易'));
  else if (entry.season) row.append(status(null, '全局任务后用欧元交易'));
  else if (entry.levelUnknown || !entry.buy) row.append(status(null, entry.buy ? entry.buy + ' 级可买 · 等级未录' : '等级待核对'));
  else if (entry.protected) row.append(status(false, entry.buy + ' 级可买'));
  else row.append(status(true, quote ? rub(quote.price) : '已解锁 · 暂无报价'));
  return row;
}

function offerCard(offer, actions, button) {
  const card = line('offer');
  const head = line('head');
  if (offer.slug) head.append(actions.portrait(offer));
  head.append(line('name',offer.name));
  const tier = formatTraderLevel(offer.level);
  if (tier) {
    const badge = line('tier');
    badge.innerHTML = profileIcon('loyalty');
    badge.append(tier);
    badge.title = '所需信任度 ' + tier;
    badge.setAttribute('aria-label', badge.title);
    head.append(badge);
  }
  head.append(line('kind', offer.kind === 'buy' ? '直购' : offer.reward > 1 ? '兑换 ×' + offer.reward : '兑换'));
  head.append(status(offer.known ? offer.ready : null));
  card.append(head);
  for (const task of offer.tasks) {
    const open = button((task.done ? '已完成' : '需完成') + '「' + task.name + '」', '查看解锁任务 · ' + task.name, () => actions.task(task.id));
    open.className = 'supply-task';
    card.append(open);
  }
  if (offer.kind === 'buy') card.append(line('cost', '单价 ' + rub(offer.price)));
  if (offer.unknownBatch) card.append(line('note','兑换比例待核对，以游戏为准'));
  if (!offer.materials) return card;
  const list = line('materials');
  for (const item of offer.materials) {
    const row = line('material');
    const name = button(item.short || item.name, '资料库 · ' + item.name, () => actions.item(item.id));
    name.prepend(carryArt(item.id,item.name));
    row.append(name, line('amount', '×' + item.count));
    const have = line('have', item.lacking ? '缺 ' + item.lacking : '已齐');
    have.title = '仓库可用 ' + item.available;
    if (!item.lacking) have.classList.add('enough');
    const source = line('purchase');
    if (item.lacking) {
      source.textContent = item.source ? item.source.name + '补购' : '需收集';
      if (item.source) source.title = item.source.label + ' · 单价 ' + rub(item.source.price);
    }
    row.append(have, source);
    list.append(row);
  }
  card.append(list);
  if (offer.cost) {
    const partial = offer.materials.some(m => m.lacking && !m.source);
    card.append(line('cost', (partial ? '已知补购约 ' : '补购约 ') + rub(offer.cost)));
  }
  if (offer.scaled) card.append(line('note','按比例折算，批次以游戏为准'));
  return card;
}

export function renderCarryOffers(report, entries, required, actions, button) {
  report.replaceChildren();
  for (const e of entries) {
    if (entries.length > 1) report.append(line('option',e.name));
    if (e.total > 0) {
      report.append(line('stock','仓库 ' + e.total + (e.reserved ? ' · 预留 ' + e.reserved : '') +
        ' · 可拿 ' + e.available + (e.available < required ? ' · 还缺 ' + (required - e.available) : '')));
      if (e.fir && e.total > e.fir && e.available) report.append(line('note','先拿不带勾的，保留带勾物品'));
    }
    report.append(market(e, e.sources?.find(s => s.kind === 'flea')));
    for (const source of e.sources || []) {
      if (source.kind !== 'flea') report.append(offerCard(source, actions, button));
    }
    if (!e.sources) for (const offer of e.offers || []) report.append(line('note',offer));
  }
}
