'use strict';
const fs = require('node:fs');
const path = require('node:path');

// 同一任务可能在接取和完成时各解锁不同商品，不能只看任务 ID。
function startedOffers(quests) {
  const rows = {};
  for (const [id, q] of Object.entries(quests)) {
    for (const reward of q.rewards?.Started || []) {
      if (reward.type !== 'AssortmentUnlock') continue;
      const item = reward.items?.find(i => i._id === reward.target)?._tpl;
      if (item && reward.traderId) (rows[id] ||= []).push([item,reward.traderId,reward.loyaltyLevel]);
    }
  }
  return rows;
}

// 接取邮件只说明来源。库存仍以玩家实际收纳的物品为准。
function startedKeys(quests, keys) {
  const catalog = new Set(keys.map(key => key.id));
  const table = {};
  for (const [taskId, q] of Object.entries(quests)) {
    for (const reward of q.rewards?.Started || []) {
      if (reward.type !== 'Item' || !reward.isDeliverByMail || reward.availableInGameEditions?.length) continue;
      const id = reward.items?.find(item => item._id === reward.target)?._tpl;
      if (!catalog.has(id) || !(reward.value > 0)) continue;
      const modes = reward.gameMode?.map(mode => mode === 'pvp-season' ? 'pvps' : mode) || [];
      (table[id] ||= []).push({taskId, count:reward.value, modes});
    }
  }
  return table;
}

if (require.main === module) {
  const db = process.argv[2] || path.resolve(__dirname,'../../SPT/SPT_Runtime/SPT_Data/database');
  const quests = JSON.parse(fs.readFileSync(path.join(db,'templates/quests.json'),'utf8'));
  const table = startedOffers(quests);
  const keys = startedKeys(quests, require('../data/economy-dump.json').keys);
  if (!Object.keys(keys).length) throw Error('无可核实的接取发放钥匙');
  if (!Object.keys(table).length) throw Error('无可核实的接取解锁报价');
  const file = path.resolve(__dirname,'../renderer/common/player-state.js');
  const source = fs.readFileSync(file,'utf8');
  const body = '  const STARTED_OFFERS = ' + JSON.stringify(table,null,2).replaceAll('\n','\n  ') + ';';
  const target = source.replace(/  const STARTED_OFFERS = [\s\S]*?;/,body);
  if (!target.includes(body)) throw Error('无法更新接取解锁报价');
  fs.writeFileSync(file,target);
  fs.writeFileSync(path.resolve(__dirname,'../data/started-keys.json'), JSON.stringify(keys,null,2) + '\n');
}
module.exports = { startedOffers, startedKeys };
