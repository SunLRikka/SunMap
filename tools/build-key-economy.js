'use strict';

// node tools/build-key-economy.js [SPT_Data/database] [--check]
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('../src/quests-data');
const { meanDraws } = require('./build-market-supply');
const { matchDoor } = require('../src/lock-rooms');
const root = path.resolve(__dirname,'..');
const read = file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const data = name=>read(path.join(root,'data',name+'.json'));

function taskKeys(tasks, locks, ids) {
  const byKey = {};
  for (const task of tasks) {
    const uses = new Map();
    for (const o of task.objectives || []) {
      const groups = o.requiredKeys?.length ? o.requiredKeys :
        o.keyPickup ? [[o.keyPickup.keyId]] : (locks[o.id] || []).map(id=>[id]);
      for (const group of groups) for (const id of group) {
        if (ids.has(id)) uses.set(id,(uses.get(id) ?? true) && (!!o.optional || group.length > 1));
      }
    }
    const modes = task.modes || (/[(（]PVE[)）]/i.test(task.name) ? ['pve'] :
      /[(（]PVP[)）]/i.test(task.name) ? ['regular'] : undefined);
    for (const [id,alternative] of uses) {
      (byKey[id] ||= []).push({taskId:task.id,name:task.name,alternative,modes});
    }
  }
  return byKey;
}

// 不按离门近、同楼层或模板名称包含 key 推断归属。只接受开锁目标本身就是明确容器的钥匙。
// 各店收银机钥匙每次开一台，不能把整家商店的机器数乘进单次收益。
function targetContainer(item,map) {
  if (map === 'woods' && item.nameEn === "Shturman's stash key") return 'shturmans-stash';
  if (map === 'interchange' && /^(?:Goshan|IDEA|OLI) cash register key$/i.test(item.nameEn)) return 'cash-register';
  if (map === 'shoreline' && / safe key$/i.test(item.nameEn)) return 'safe';
  return null;
}

// 保留同图、同模板的完整分母。用物品序号压缩长表，不能只用展示出来的几个例子估价。
function roomPools(db, maps, items, templates) {
  const snapshot = data('lock-rooms');
  const ids = [], indexes = new Map(), tables = {}, rooms = {};
  const names = new Map(items.map(i=>[i.id,i.name]));
  const index = id => {
    if (!indexes.has(id)) { indexes.set(id,ids.length); ids.push(id); }
    return indexes.get(id);
  };
  const pending = new Set(Object.keys(snapshot.maps));
  for (const folder of fs.readdirSync(path.join(db,'locations'))) {
    const dir = path.join(db,'locations',folder);
    if (!fs.existsSync(path.join(dir,'base.json'))) continue;
    const id = read(path.join(dir,'base.json'))._Id;
    if (!pending.delete(id)) continue;
    const pools = read(path.join(dir,'staticLoot.json'));
    const map = maps.get(id);
    for (const door of snapshot.maps[id]?.doors || []) {
      const lock = matchDoor(map,door);
      if (!lock) throw new Error('门坐标有变，请更新房间快照 '+door.key);
      const counts = {};
      for (const [tpl,x,y,z] of door.containers || []) {
        const box = map.lootContainers.find(c=>c.lootContainer.id===tpl && c.position.x===x &&
          c.position.y===y && c.position.z===z);
        if (!box) throw new Error('房间容器有变，请更新房间快照 '+door.key);
        const key = map.key+'-'+tpl;
        counts[key] = (counts[key]||0)+1;
        if (tables[key]) continue;
        const pool = pools[tpl];
        const draws = meanDraws(pool.itemcountDistribution);
        const entries = pool.itemDistribution.filter(i=>i.relativeProbability>0)
          .sort((a,b)=>b.relativeProbability-a.relativeProbability);
        const sum = entries.reduce((s,i)=>s+i.relativeProbability,0);
        if (!(draws>0 && sum>0)) throw new Error('房间容器池为空 '+key);
        const examples = entries.map(i=>names.get(i.tpl)).filter(Boolean).slice(0,3);
        tables[key] = {name:box.lootContainer.name,examples,draws,sum,
          weights:entries.flatMap(i=>[index(i.tpl),i.relativeProbability])};
      }
      if (Object.keys(counts).length) (rooms[door.key] ||= []).push({
        mapId:id,map:map.name,x:door.at[0],z:door.at[2],counts,
      });
    }
  }
  if (pending.size) throw new Error('SPT 房间资料不完整');
  // 通行钥匙可开多扇房门，其中一间的收益不能推广到其他房间。
  for (const [id,list] of Object.entries(rooms)) {
    const locks = [...maps.values()].filter(m=>snapshot.maps[m.id])
      .flatMap(m=>m.locks).filter(l=>l.key?.id===id);
    if (locks.length===1 && list.length===1) list[0].single=true;
  }
  return {rooms,tables,ids,rubles:templates['5449016a4bdc2d6f028b456f']._props.StackMinRandom};
}

function buildKeyEconomy(db) {
  const {items,keys} = data('economy-dump');
  const ids = new Set(items.filter(i=>i.types.includes('keys')).map(i=>i.id));
  const tasks = taskKeys(load(path.join(root,'data/quests-dump.json')).tasks,data('task-lock-keys'),ids);
  const maps = new Map(data('maps-dump').maps.map(m=>[m.detail.id,m.detail]));
  const entries = data('key-locations').keys;
  const templates = read(path.join(db,'templates/items.json'));
  const noLimit = keys.filter(k=>k.uses===0 && templates[k.id]?._props?.MaximumNumberOfUsage===0).map(k=>k.id);
  const pools = {}, containers = {};
  for (const item of items) {
    if (!ids.has(item.id)) continue;
    const locs = entries[item.id]?.locations;
    if (locs?.length !== 1 || locs[0].approx || locs[0].src === 'list') continue;
    const map = maps.get(locs[0].mapId);
    const type = map && targetContainer(item,map.key);
    if (!type) continue;
    const types = new Set(map.lootContainers.filter(b=>b.lootContainer.normalizedName===type).map(b=>b.lootContainer.id));
    if (types.size !== 1) throw new Error('未确认容器 ' + item.id);
    const [id] = types;
    const pool = map.key+'-'+id;
    containers[item.id] = {pool,room:locs[0].map+' · '+item.name.replace(/钥匙$/,'')};
    if (pools[pool]) continue;
    const table = read(path.join(db,'locations',map.key,'staticLoot.json'))[id];
    const draws = meanDraws(table.itemcountDistribution);
    const sum = table.itemDistribution.reduce((n,row)=>n+row.relativeProbability,0);
    if (!(sum>0 && draws>0)) throw new Error('物资池为空 '+pool);
    pools[pool] = table.itemDistribution.map(({tpl,relativeProbability})=>{
      const props = templates[tpl]?._props;
      // 卢布以模板最小堆叠数保守折算。其他物品只按一件，忽略附件和弹药堆叠。
      const min = tpl === '5449016a4bdc2d6f028b456f' ? props.StackMinRandom : 1;
      if (!(min>0 && relativeProbability>=0)) throw new Error('容器权重异常 '+tpl);
      return [tpl,Number((draws*relativeProbability/sum*min).toPrecision(8))];
    });
  }
  return {tasks,noLimit,containers,pools,roomData:roomPools(db,maps,items,templates)};
}

if (require.main === module) {
  const db = path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--')) || path.join(root,'../SPT/SPT_Runtime/SPT_Data/database'));
  const table = buildKeyEconomy(db);
  const file = path.join(root,'src/key-economy-data.json');
  const body = JSON.stringify(table,null,2).replace(/"weights": \[([\s\d,\.]+)\]/g,
    (_m,values)=>'"weights": ['+values.replace(/\s/g,'')+']')+'\n';
  if (process.argv.includes('--check')) {
    if (body !== fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')) throw new Error('需要更新钥匙用途');
  } else fs.writeFileSync(file,body);
  console.log(JSON.stringify(Object.fromEntries(Object.entries(table).map(([k,v])=>[k,Object.keys(v).length]))));
}

module.exports = { buildKeyEconomy,taskKeys,targetContainer };
