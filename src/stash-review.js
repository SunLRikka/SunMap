'use strict';

// 主进程保留识别时的完整快照。未拍到的物品也参与乐观锁检查，避免抹掉核对期间的手动记账。
function replacementRows(snapshot, current, catalog, selected) {
  if (Object.keys(current).some(id => !Object.hasOwn(snapshot, id))) throw new Error('库存已变化，请重新识别');
  const rows = new Map();
  for (const { itemId, total, fir } of selected) {
    if (!catalog.has(itemId)) throw new Error('未知仓库物品');
    if (rows.has(itemId)) throw new Error('Invalid inventory row: 重复的仓库物品');
    if (![total, fir].every(n => Number.isSafeInteger(n) && n >= 0) || fir > total) throw new Error('仓库数量无效');
    rows.set(itemId, { itemId, total, fir, expected: snapshot[itemId] || { total: 0, fir: 0 } });
  }
  for (const [itemId, expected] of Object.entries(snapshot)) {
    if (!rows.has(itemId)) rows.set(itemId, { itemId, total: 0, fir: 0, expected });
  }
  return [...rows.values()];
}
module.exports = { replacementRows };
