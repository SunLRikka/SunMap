// 日志只在本机处理，金额按原币种记，时间统一为 Unix 毫秒。仅战局回顾和资料库按需取数。
// window.api.fieldNotes({mode:'pve'|'regular'|'pvps',section:'raids'|'sales',refresh?:boolean}) => Promise<{
//   mode, sales: [{id, itemId, qty, amount, currency:'RUB'|'USD'|'EUR', at, expiresAt:number|null, season:1|2|null}],
//   raids: [{id, mapId, role:'pmc'|'scav'|null, start, end, shots:[{x,y,z,yaw,at}], network:{rtt,lose,sent,received,timeouts}|null}],
//   profile: {samples, games, speed, slow, fast}|null, available:boolean, partial:boolean
// }>。id 为本地去重用摘要。mapId 使用地图 detail.id，yaw 为角度。仅已结束战局。无日志返回空数组。
// 设置键与开关默认值是同一来源。没有开关会打开自动截图或发起上传。
(function () {
  const defaults = Object.freeze({
    raidShotRouting: true, raidReview: true, squadPreview: true,
    fleaLedger: true, personalEta: true, raidNetwork: true, legacyPassPoints: true,
    priceReasons: true, libraryWideDetail: true, libraryWeekChart: true,
    materialPopup: true, hideoutCombineRub: true, hideoutTopThree: true,
    libraryLegacyRecipes: false,
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = defaults;
  else globalThis.SunMapFieldDefaults = defaults;
})();
