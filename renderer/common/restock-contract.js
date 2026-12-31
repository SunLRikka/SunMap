// 模式、商人 ID 与角色状态共用。时间为 Unix 毫秒，缺少未来补货时间时 nextAt 为 null。
// api.getTraderRestocks(mode) 和 api.saveTraderRestocks(mode, { [traderId]: { enabled, leadMinutes } })
// 都返回 { mode, fetchedAt, traders: { [traderId]: { enabled, leadMinutes, nextAt } } }。
// api.onTraderRestocks(callback) 收到同一结构，返回取消订阅函数。倒计时只在本地走秒。
(function (publish) {
  const api = { DEFAULT_LEAD: 5, MAX_LEAD: 120 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapRestock = api;
})();
