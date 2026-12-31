'use strict';

// node tools/build-key-economy.js [SPT_Data/database] [--check]
const fs = require('node:fs');
const path = require('node:path');
const { load } = require('../src/quests-data');
const { meanDraws } = require('./build-market-supply');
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
  return {tasks,noLimit,containers,pools};
}

if (require.main === module) {
  const db = path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--')) || path.join(root,'../SPT/SPT_Runtime/SPT_Data/database'));
  const table = buildKeyEconomy(db);
  const file = path.join(root,'src/key-economy-data.json');
  const body = JSON.stringify(table,null,2)+'\n';
  if (process.argv.includes('--check')) {
    if (body !== fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')) throw new Error('需要更新钥匙用途');
  } else fs.writeFileSync(file,body);
  console.log(JSON.stringify(Object.fromEntries(Object.entries(table).map(([k,v])=>[k,Object.keys(v).length]))));
}

module.exports = { buildKeyEconomy,taskKeys,targetContainer };
