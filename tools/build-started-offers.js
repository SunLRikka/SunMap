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

if (require.main === module) {
  const db = process.argv[2] || path.resolve(__dirname,'../../SPT/SPT_Runtime/SPT_Data/database');
  const table = startedOffers(JSON.parse(fs.readFileSync(path.join(db,'templates/quests.json'),'utf8')));
  if (!Object.keys(table).length) throw Error('无可核实的接取解锁报价');
  const file = path.resolve(__dirname,'../renderer/common/player-state.js');
  const source = fs.readFileSync(file,'utf8');
  const body = '  const STARTED_OFFERS = ' + JSON.stringify(table,null,2).replaceAll('\n','\n  ') + ';';
  const target = source.replace(/  const STARTED_OFFERS = [\s\S]*?;/,body);
  if (!target.includes(body)) throw Error('无法更新接取解锁报价');
  fs.writeFileSync(file,target);
}
module.exports = { startedOffers };
