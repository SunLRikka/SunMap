// SPT 5.0.1 globals.config.RagFair.maxActiveOfferCount。声誉下限、普通报价位、蓝边报价位。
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
  const [lower, normal, special] = tiers[i];
  const next = tiers[i + 1];
  // 100 到 150 声誉的报价数不变。下一档只提示实际多出报价位的门槛。
  return { lower, normal, special, next:next?.[0] ?? null, nextNormal:next?.[1] ?? null,
    nextSpecial:next?.[2] ?? null, left:next ? +(next[0] - value).toFixed(3) : 0 };
}

export function standingHint(value, edition) {
  const tier = fleaStandingTier(value);
  const blue = edition === '蓝边' || edition === '黑边+蓝边';
  const known = blue || edition === '白边' || edition === '黑边';
  const slots = (a,b) => (blue ? b : a) + ' 个' + (!known && a !== b ? '（蓝边或黑边+蓝边 '+b+' 个）' : '');
  const [limit,a,b] = tiers.at(-1);
  const maximum = '声誉 '+limit+' 时最多同时报价 '+slots(a,b)+'。';
  if (!tier) return '可通过跳蚤市场截图或手动录入声誉。'+maximum;
  const current = '同时报价 ' + slots(tier.normal, tier.special) + '。';
  if (tier.next == null) return current + '已达到最高档。';
  return current + '还差 ' + tier.left + ' 声誉，到 ' + tier.next + ' 可同时报价 ' +
    slots(tier.nextNormal,tier.nextSpecial) + '。'+maximum+'成功卖出物品可提高声誉。';
}

export function standingProgressHtml(value, edition) {
  const tier = fleaStandingTier(value);
  const ratio = !tier ? 0 : tier.next == null ? 1 : (value-tier.lower)/(tier.next-tier.lower);
  const label = !tier ? '未录入' : tier.next == null ? '已达到最高档' : value + ' / ' + tier.next;
  return '<span class="standing-progress"><progress max="1" value="'+ratio+'" aria-label="跳蚤声誉 '+label+'"></progress>'+
    '<b>'+label+'</b></span>'+standingHint(value,edition);
}

export function ledgerStandingHtml(status,edition) {
  const value = status?.fleaStanding;
  const prev = status?.previousFleaStanding;
  const change = Number.isFinite(prev) && Number.isFinite(value) && value !== prev
    ? '（上次 ' + prev + '）' : '';
  return '<div class="flea-standing"><b class="flea-label">跳蚤声誉 ' + (Number.isFinite(value) ? value : '未录入') + change +
    '</b><button type="button" data-ledger="standing">识别声誉</button><span>' + standingProgressHtml(value,edition) + '</span></div>';
}
