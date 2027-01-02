import { QUEST_KINDS } from './quest-locations.js';

// 队友改名、进入其他地图或重排后仍按房间成员 ID 找回折叠状态。
const KEY = 'sunmap.quest-legend.v1';
const foldKey = (owner, kind) => JSON.stringify([owner,kind]);
export function questFolds(storage) {
  let saved;
  try { saved = JSON.parse(storage.getItem(KEY)); } catch {}
  const closed = new Set(Array.isArray(saved) ? saved : []);
  return {
    isClosed: (owner,kind) => closed.has(foldKey(owner,kind)),
    toggle(owner,kind) {
      const key = foldKey(owner,kind);
      if (closed.has(key)) closed.delete(key);
      else closed.add(key);
      try { storage.setItem(KEY, JSON.stringify([...closed].slice(-256))); } catch {}
      return !closed.has(key);
    },
  };
}

export function questBranches(items) {
  const people = new Map();
  for (const row of items) {
    if (!people.has(row.ownerId)) people.set(row.ownerId,{ id:row.ownerId, name:row.ownerName, categories:new Map() });
    const person = people.get(row.ownerId);
    if (!person.categories.has(row.kind)) person.categories.set(row.kind,[]);
    person.categories.get(row.kind).push(row);
  }
  const own = people.get(null);
  if (own) people.delete(null);
  return [...(own ? [own] : []), ...people.values()];
}

export function questRowParents(host, items, folds, nested = false) {
  const branches = questBranches(items);
  // 只选一名队友时也要显示队号和姓名，否则会被误认成本人任务。
  const showOwners = !nested && (branches.length > 1 || !!branches[0]?.id);
  const parents = new Map();
  function section(parent, owner, kind, label, count) {
    const node = document.createElement('details');
    node.className = kind ? 'legend-quest-kind' : 'legend-quest-player';
    if (kind) node.dataset.kind = kind;
    else node.dataset.owner = owner || 'self';
    node.open = !folds.isClosed(owner,kind);
    const head = document.createElement('summary');
    head.textContent = label;
    const total = document.createElement('span');
    total.className = 'legend-count';
    total.textContent = count;
    head.append(total);
    head.onclick = event => {
      event.preventDefault();
      node.open = folds.toggle(owner,kind);
    };
    node.append(head);
    parent.append(node);
    return node;
  }
  for (const person of branches) {
    const rows = [...person.categories.values()].map(entries => entries.at(-1));
    const badge = rows[0]?.initial;
    const name = (badge ? badge + ' · ' : '') + person.name;
    const parent = showOwners ? section(host,person.id,null,name,rows.reduce((n,r) => n + r.count,0)) : host;
    for (const [kind,entries] of person.categories) {
      const category = section(parent,person.id,kind,QUEST_KINDS[kind] + '任务',entries.at(-1).count);
      for (const item of entries) parents.set(item.id,category);
    }
  }
  return parents;
}
