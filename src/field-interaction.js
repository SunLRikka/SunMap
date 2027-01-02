'use strict';

// 只描述画面上的交互提示，不能据此确认已经拾取，也不能把 HUD 中的任务文字当作刷点。
function classifyInteraction(text) {
  const words = String(text || '').replace(/\s+/g,'');
  const labels = [];
  if (/搜索|搜刮|搜寻|SEARCH|LOOT/i.test(words)) labels.push('可搜刮容器或目标');
  if (/拿取|拾取|捡起|带走|捡拾|收取|TAKE|PICKUP/i.test(words)) labels.push('可拾取物品');
  if (/开启|打开|关[闭门]|开门|使用|安装|互动|翻越|解锁|开锁|切换|放置|OPEN|UNLOCK|INTERACT|USE\b/i.test(words)) labels.push('可互动项');
  return labels.length ? labels.join(' · ') : '未读到明确交互提示';
}
module.exports = { classifyInteraction };
