// SPT 5.0.1 globals.config.RagFair.maxActiveOfferCount。声誉下限、常规报价位、特殊版本报价位。
const tiers = [
  [-10000, 1, 1],
  [-10, 2, 3],
  [-2, 3, 4],
  [0.2, 4, 5],
  [7, 5, 6],
  [30, 6, 7],
  [60, 7, 8],
  [150, 8, 9],
  [200, 9, 10],
  [250, 10, 11],
  [500, 11, 12],
  [750, 12, 13],
  [1000, 15, 16],
];

export function fleaStandingTier(value) {
  if (!Number.isFinite(value) || Math.abs(value) > 10000) return null;
  const i = tiers.findLastIndex(([lower]) => lower <= value);
  const [, normal, special] = tiers[i];
  const next = tiers[i + 1];
  // 100 到 150 声誉的报价数不变。下一档只提示实际多出报价位的门槛。
  return { normal, special, next:next?.[0] ?? null, nextNormal:next?.[1] ?? null,
    nextSpecial:next?.[2] ?? null, left:next ? +(next[0] - value).toFixed(3) : 0 };
}

export function standingHint(value) {
  const tier = fleaStandingTier(value);
  if (!tier) return '在跳蚤市场截取顶部声誉和余额，或手动录入后查看报价上限。';
  const slots = (a,b) => a === b ? a + ' 个' : a + ' 个，特殊版本 ' + b + ' 个';
  const current = '同时报价 ' + slots(tier.normal, tier.special) + '。';
  if (tier.next == null) return current + '已达到最高档。';
  return current + '还差 ' + tier.left + ' 声誉，到 ' + tier.next + ' 可同时报价 ' +
    slots(tier.nextNormal,tier.nextSpecial) + '。成功卖出物品可提高声誉。';
}

export function ledgerStandingHtml(status) {
  const value = status?.fleaStanding;
  const prev = status?.previousFleaStanding;
  const change = Number.isFinite(prev) && Number.isFinite(value) && value !== prev
    ? '（上次 ' + prev + '）' : '';
  return '<div class="flea-standing"><b>跳蚤声誉 ' + (Number.isFinite(value) ? value : '未录入') + change +
    '</b><button type="button" data-ledger="standing">识别声誉</button><span>' + standingHint(value) + '</span></div>';
}
