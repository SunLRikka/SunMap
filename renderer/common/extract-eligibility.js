// 主进程预警与两张地图共用出口条件，避免各自判断车辆、随机点和阵营。
(function () {
  'use strict';
  /** 归一化阵营：只有 scav 算 scav，其它一律 pmc（含空值，和渲染层的默认一致） */
  function factionKind(e) {
    const f = String((e && e.faction) || '').toLowerCase();
    if (f === 'shared' || f === 'pmc/scav' || f === 'pmcscav') return 'shared';
    if (f === 'scav') return 'scav';
    return 'pmc';
  }

  function recommendExtract(extract, mode) {
    return mode !== 'pve' || !extract.cooperative;
  }

  // HUD 变绿只说明当前可用，不能消除车辆、开关、纸条等固有条件。
  function conditionalExit(e) {
    return Boolean(e.conditional || e.status === 'conditional' || e.condition || e.conditionShort ||
      e.conditions || e.chance || e.isRandomExtract || e.cooperative || e.transferItem || e.switches?.length ||
      /载具|黑车|信号弹|合作|装甲列车|旧加油站|老加油站/.test(e.name || e.label));
  }

  const api = { factionKind, recommendExtract, conditionalExit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapExtractEligibility = api;
})();
