'use strict';

const data = require('./key-economy-data.json');
const valid = n=>Number.isSafeInteger(n) && n>0;

// 日文 Wiki 的 ICEBREAKER 钥匙表和两次独立开门记录只提供样例，不代表刷新概率。
// https://wikiwiki.jp/eft/鍵
// https://www.reddit.com/r/EscapefromTarkov/comments/1u8xjry/
// https://www.reddit.com/r/EscapefromTarkov/comments/1tsj8dw/
const samples = {
  '69bb3f7df94327bc0f0230c9': {room:'破冰船一层实验室',
    contents:[['5c0530ee86f774697952d952',4],['69bb435ff609db77390b0e25',1]]},
};

function roomContents(id) {
  const {rooms,tables} = data.roomData;
  return (rooms[id] || []).map(({mapId,x,z,counts})=>({
    mapId,x,z,
    containers:Object.entries(counts).map(([key,count])=>{
      const {name,examples} = tables[key];
      return {name,count,examples};
    })
  }));
}

function roomEstimate(rows, id, uses) {
  const {rooms,tables,ids,rubles} = data.roomData;
  const entry = rooms[id]?.[0];
  // 同一把钥匙的各扇门不一定通向同一个房间，不能合计也不能任选最高值。
  if (!entry?.single) return null;
  let value = 0;
  const boxes = [];
  for (const [key,count] of Object.entries(entry.counts)) {
    const {name,draws,sum,weights,examples} = tables[key];
    let weighted = 0;
    for (let i=0; i<weights.length; i+=2) {
      const tpl = ids[weights[i]];
      const unit = tpl === '5449016a4bdc2d6f028b456f' ? rubles : rows.get(tpl)?.sell;
      if (valid(unit)) weighted += unit * weights[i+1];
    }
    value += count * draws * weighted / sum;
    boxes.push({name,count,examples});
  }
  const perUse = Math.floor(value);
  if (!valid(perUse * uses)) return null;
  return {room:entry.map+' · 门后容器',kind:'room',uses,items:[],boxes,perUse,total:perUse * uses,
    source:'SPT 场景门与房间范围、地图容器坐标、SPT 同图同类容器物资池',
    note:'假设所列容器都在场，按抽取权重和商人回收价试算。未计散落物和无报价物品。容器可能缺席、为空或已被搜过。'};
}

function openingLoot(rows, id, uses) {
  if (!valid(uses)) return null;
  const example = samples[id], container = data.containers[id];
  if (!example && !container) return roomEstimate(rows,id,uses);
  const items = [];
  let perUse = 0;
  if (example) {
    for (const [tpl,count] of example.contents) {
      const loot = rows.get(tpl);
      if (!valid(loot?.sell)) return null;
      items.push({id:tpl,name:loot.item.name,count,unit:loot.sell});
      perUse += count * loot.sell;
    }
  } else {
    // 这是同图同类容器的抽取权重，不是完整房间产出。无价物资不能从分母里剔除后再抬高其他物品。
    for (const [tpl,count] of data.pools[container.pool]) {
      const unit = tpl === '5449016a4bdc2d6f028b456f' ? 1 : rows.get(tpl)?.sell;
      if (valid(unit)) perUse += count * unit;
    }
    perUse = Math.floor(perUse);
  }
  if (!valid(perUse * uses)) return null;
  return {room:(example || container).room,uses,items,perUse,total:perUse * uses,
    kind:example ? 'sample' : 'container',
    source:example ? '日文 Wiki、社区开房记录' : 'SPT 同图同类容器物资池',
    note:example ? '按样例成功带出后卖给商人估算，刷新和撤离均无保证。' :
      '每次只算一个容器，按抽取权重和商人回收价估算。卢布按最小堆叠数计，未计无报价物品，实际可能空箱。'};
}

function indexKeyEconomy(rows, keys, mode, rubles) {
  const usesById = new Map((keys || []).map(k=>[k.id,k.uses]));
  for (const row of rows.values()) {
    if (!row.item.types?.includes('keys') && !usesById.has(row.id)) continue;
    const raw = usesById.get(row.id);
    const unlimited = raw === 0 && data.noLimit.includes(row.id);
    const uses = valid(raw) || unlimited ? raw : null;
    const tasks = (data.tasks[row.id] || []).filter(t=>!t.modes?.length || t.modes.includes(mode));
    const loot = rubles ? openingLoot(rows,row.id,uses) : null;
    const price = rubles && valid(row.q?.last) ? row.q.last : null;
    const perUseCost = valid(uses) && price ? Math.ceil(price/uses) : null;
    const netTotal = loot && price ? loot.total-price : null;
    const netPerUse = netTotal == null ? null : Math.floor(netTotal / uses);
    row.key = {uses,unlimited,price,perUseCost,tasks,loot,netTotal,netPerUse};
  }
}

module.exports = {indexKeyEconomy,openingLoot,roomContents};
