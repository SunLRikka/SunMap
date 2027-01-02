'use strict';

const { hideoutName } = require('./hideout-names');
const { validLevel } = require('./hideout-level-store');
const { taskDemands } = require('./item-demand');
const { implicitCarryIds } = require('../renderer/common/implicit-carry');

// 离线资料仅用于主动查阅，不能重新加入实时成员、F3、路线或任务完成判断。
function squadNeeds(room, history, mode) {
  const online = room?.state.status === 'online' ? room.state.peers : [];
  const facilities = history?.offlineHideouts(room?.cfg, online) || [];
  const quests = history?.offline(room?.cfg, online) || [];
  const members = new Map(online.map(p => [p.id,p]));
  for (const p of [...facilities,...quests]) if (!members.has(p.id)) members.set(p.id,p);
  const all = [...members.values()];
  const peers = all.map(p => {
    const saved = facilities.find(f => f.id === p.id);
    const offline = !online.includes(p);
    const data = offline ? saved : room.peerHideouts.get(p.id);
    const snapshot = data?.mode === mode ? data : null;
    const levels = snapshot?.levels;
    const name = (p.nick || '队友') + (offline ? '（离线）' : '');
    return {id:p.id, name, offline,
      levels:levels && Object.entries(levels).every(([key,n]) => validLevel(key,n)) ? levels : null,
      hideout:snapshot?.rows.map(([itemId,module,level,count,fir,known]) => ({itemId,module,level,count,fir,known})) || null,
      ...(saved && {record:{id:p.id,scope:saved.scope,at:saved.at,mode}}) };
  });
  return {mode, peers};
}

// 队友的任务只给出目标总量，不能抵扣查看者自己的库存。
function peerNeedRows({peer, tasks, checked, hidden, items, itemNames}) {
  const groups = new Map();
  function add(source,itemId,label,count,fir,known) {
    if (!/^[a-f0-9]{24}$/.test(itemId) || !(count > 0)) return;
    const name = items?.get(itemId)?.name || itemNames?.[itemId];
    if (!name) return;
    const key = [source,itemId,!!fir].join(':');
    if (!groups.has(key)) groups.set(key,{source,itemId,name,fir:!!fir,missing:0,labels:new Set(),known:true});
    const row = groups.get(key);
    row.missing += count;
    row.labels.add(label);
    row.known &&= !!known;
  }
  for (const r of peer.hideout || []) add('hideout',r.itemId,hideoutName(r.module)+' Lv'+r.level,r.count,r.fir,r.known);
  const accepted = new Set(checked), completed = new Set(hidden), ids = new Set();
  for (const task of tasks) {
    if (!accepted.has(task.id)) continue;
    for (const o of task.objectives || []) {
      if (o.optional || completed.has(o.id)) continue;
      const explicit = o.itemIds?.length ? o.itemIds : [o.item];
      for (const id of explicit) if (id) ids.add(id);
      if (/带入战局|带进战局|携带|随身/.test(o.text)) continue;
      for (const id of implicitCarryIds(o)) if (!explicit.includes(id)) add('task',id,task.name,o.count || 1,false,false);
    }
  }
  const options = {accepted,completed,done:new Set(),submitted:{}};
  for (const id of ids) for (const row of taskDemands(tasks,id,[],options)) {
    if (['plain','fir'].includes(row.category)) add('task',id,row.name,row.count,row.fir,false);
  }
  return [...groups.values()].map(({labels,...row}) => ({...row,label:[...labels].join('、')}));
}

// 背包只显示本次认出的物品，不把离线快照、整队需求或玩家库存带进浮层。
function backpackPeerHints({room, hideouts, mode, map, mine, ids, tasks, items, itemNames}) {
  const hints = new Map();
  if (room?.status !== 'online' || !ids?.size) return hints;
  const all = room.peers || [];
  const helpers = [mine, ...all.map(p => p.plan?.map === map && p.sharing?.tasks !== false ? p.plan.carried : [])];
  const claimed = new Map();
  for (const records of helpers) for (const record of records || []) {
    if (!record.startsWith('i:help|')) continue;
    const [,target,task,id,,n] = record.split('|');
    if (ids.has(id) && task?.startsWith('request-') && Number.isSafeInteger(+n) && +n > 0) {
      const key = [target,task,id].join('|');
      claimed.set(key,(claimed.get(key) || 0) + Number(n));
    }
  }
  for (const p of all) {
    const data = hideouts?.get(p.id);
    const hideout = data?.mode === mode ? data.rows.filter(([id]) => ids.has(id))
      .map(([itemId,module,level,count,fir,known]) => ({itemId,module,level,count,fir,known})) : [];
    const plan = p.sharing?.tasks !== false && p.plan;
    const checked = p.sharing?.tasks === false ? [] : room.quests?.[p.id];
    const rows = peerNeedRows({peer:{hideout},tasks:checked?.length ? tasks : [],checked,hidden:plan?.hidden,items,itemNames});
    const name = p.nick || '队友';
    const label = all.some(other => other.id !== p.id && (other.nick || '队友') === name) ? name + ' · ' + p.id.slice(-4) : name;
    function add(id,text) {
      if (!hints.has(id)) hints.set(id,[]);
      hints.get(id).push(label + ' · ' + text);
    }
    // 房间协议已校验代带记录。显式请求覆盖同一来源的普通需求，旧版金勾请求不参与。
    const requested = new Set();
    if (map && plan?.map === map) for (const record of plan.carried || []) {
      if (!record.startsWith('i:request|')) continue;
      const [,source,id,token,n,fir] = record.split('|');
      if (fir || !ids.has(id)) continue;
      requested.add(source + '|' + id);
      const left = +n - (claimed.get([p.id,'request-'+token,id].join('|')) || 0);
      if (left > 0) add(id, '本图请求代带 ×' + left);
    }
    for (const row of rows) {
      if (!ids.has(row.itemId) || (!row.fir && requested.has(row.source + '|' + row.itemId))) continue;
      const need = row.known ? '还缺' : row.source === 'task' ? '任务共需' : '升级共需';
      add(row.itemId, row.label + ' · ' + need + ' ×' + row.missing + (row.fir ? ' · 需本人战局中找到 √' : ''));
    }
  }
  return hints;
}

module.exports = {squadNeeds, peerNeedRows, backpackPeerHints};
