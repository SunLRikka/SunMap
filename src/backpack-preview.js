'use strict';

const { valueBackpackRows } = require('./backpack-value');
const { visibleInventory } = require('./backpack-hud');

// 保持场景可重复，不读取玩家的背包或改动库存。物品、图标和当前模式报价来自同一份离线索引。
const SALEWA = '544fb45d4bdc2dee738b4568';
const CASES = [
  [SALEWA, 1],                            // 短缺，战局中找到并交付三个 Salewa
  ['5448fee04bdc2dbc018b4567', 1],        // 600 毫升瓶装水
  ['5751a25924597722c463c472', 1],        // 军用绷带
  ['57347ca924597744596b4e71', 1],        // 显示卡
  ['57347c5b245977448d35f6e1', null],     // 螺栓数量未确认，示范缺失数量不能计总价
];

function backpackPreview(items, mode, manual, options = {}) {
  const occurrences = CASES.flatMap(([id, count]) => {
    const item = items.get(id);
    return item ? [{ item, count, source: 'backpack', box: { cols: item.w, rows: item.h }, fir: 'confirmed' }] : [];
  });
  const policy = options.policy || {};
  const payload = valueBackpackRows({ policy, occurrences, mode, threshold: options.threshold,
    pricing: { manual, stable:options.stable, strategy: options.strategy, preferManual: options.preferManual,
      status: options.status, traders: options.traders },
    protectFirNeeds: options.protectFir,
    getNeeds: id => ({ rows: id === SALEWA ? [{ kind: 'task', fir: true, count: 3, text: '短缺' }] : [] }),
  });
  return { ...visibleInventory(payload, { ...policy, backpackFilters: options.filters }), mode };
}

module.exports = { backpackPreview, previewIds:CASES.map(([id])=>id) };
