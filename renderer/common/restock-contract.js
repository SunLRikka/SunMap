// 模式、商人 ID 与角色状态共用。时间为 Unix 毫秒，缺少未来补货时间时 nextAt 为 null。
// api.saveTraderRestocks(mode, patch, volume) 只提交本次修改，旧版调用可省略 sound 和 volume。
// 读取与保存均返回 { mode, fetchedAt, volume, traders: { [traderId]: { enabled, leadMinutes, nextAt, sound } } }。
// api.onTraderRestocks(callback) 收到同一结构，返回取消订阅函数。倒计时只在本地走秒。
(function (publish) {
  const SOUNDS = Object.freeze({
    shop:'收银铃', prapor:'弹匣扣合', therapist:'监护仪', fence:'电台杂讯', skier:'硬币落袋',
    peacekeeper:'电报短讯', mechanic:'棘轮扳手', ragman:'拉链', jaeger:'林间鸟哨', ref:'开赛哨',
  });
  const api = { DEFAULT_LEAD: 5, MAX_LEAD: 120, DEFAULT_VOLUME: 70, SOUNDS,
    validSound: key => typeof key === 'string' &&
      (['default', 'custom', 'mute'].includes(key) || Object.hasOwn(SOUNDS, key)),
    validVolume: n => Number.isInteger(n) && n >= 0 && n <= 100 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapRestock = api;
})();
