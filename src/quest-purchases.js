'use strict';

function purchaseUnitPrice(item, mode) {
  const prices = item?.p?.[mode] ?? (mode === 'pvps' ? item?.p?.regular : null);
  const flea = item?.types?.includes('noFlea') ? null : prices?.last;
  const available = [flea, ...(prices?.buy || []).map(offer => offer?.p)]
    .filter(price => Number.isFinite(price) && price > 0);
  return available.length ? Math.min(...available) : null;
}

function questPurchaseGroups(items, lookup, mode) {
  const groups = new Map();
  for (const row of items) {
    if (!row.objectiveId || row.submitted || row.firOnly) continue;
    for (const option of row.options || [row]) {
      if (row.selected?.length && !option.tracked) continue;
      const item = lookup(option.itemId);
      if (item?.types?.includes('quest') || item?.types?.includes('questItem') || item?.questItem === true) continue;
      const group = groups.get(row.objectiveId) || { objectiveId:row.objectiveId, count: row.questCount - (row.submittedCount || 0), options: [] };
      group.options.push({ itemId: option.itemId, name: option.name, unitPrice: purchaseUnitPrice(item, mode) });
      groups.set(row.objectiveId, group);
    }
  }
  return [...groups.values()];
}

module.exports = { questPurchaseGroups };
