let loading;
export function readDiscardLimits() {
  // 仅在提出需求或查看代带物品时加载。资料缺失时绝不能当作不限量。
  return loading ||= fetch('app://data/discard-limits.json').then(r => r.json()).catch(() => {
    loading = null;
    return null;
  });
}

export async function fillDiscardHint(node, itemId, { fir, count, compact = false } = {}) {
  const hint = discardHint(fir ? null : await readDiscardLimits(), itemId, fir, count);
  if (!node.isConnected) return;
  node.textContent = compact ? hint.short : hint.detail;
  node.title = hint.detail;
}

export function discardHint(snapshot, itemId, fir, count) {
  // 金勾要求的是局内找到，队友带进来时的丢弃限额不能证明交任务有效。
  if (fir) return { short:'金勾', detail:'须在战局中找到。队友带入的物品无法提供金勾。' };
  const n = snapshot?.limits?.[itemId];
  if (n === 'blocked') return { short:'不可丢弃', detail:'无法丢弃此物品。' };
  if (n === 0) return { short:'丢弃会销毁', detail:'带入后丢弃会销毁，需在局内寻找。' };
  if (n === -1) return { short:'不限丢弃数量', detail:'未设丢弃数量上限。' };
  if (Number.isSafeInteger(n) && n > 0) {
    const short = '每人每局可丢 ' + n + ' 件';
    return { short, detail:'带入后' + short + '，超出部分会销毁。' + (count > n ? '可分人或分局完成。' : '') };
  }
  return { short:'丢弃限制未知', detail:'未收录丢弃限制，请在游戏内核对。' };
}
