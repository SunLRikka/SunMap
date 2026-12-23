// 主进程预警与两张地图共用出口条件，避免各自判断车辆、随机点和阵营。
(function () {
  'use strict';
  /** 归一化阵营：只有 scav 算 scav，其它一律 pmc（含空值，和渲染层的默认一致） */
  function factionKind(e) {
    const f = String(e?.faction || e?.group?.replace(/^extract_/, '') || '').toLowerCase();
    if (f === 'shared' || f === 'pmc/scav' || f === 'pmcscav') return 'shared';
    if (f === 'scav') return 'scav';
    return 'pmc';
  }

  function isCooperativeExtract(extract) {
    const text = [extract.name, extract.nameEn, extract.faction, extract.condition, extract.conditionShort,
      extract.conditions].join(' ');
    return Boolean(extract.cooperative || /合作|co[\s_-]*op(?:erative)?\b/i.test(text));
  }

  function recommendExtract(extract, mode, showPveCoopExtracts = false) {
    return mode !== 'pve' || showPveCoopExtracts === true || !isCooperativeExtract(extract);
  }

  function raidExtractAllowed(extract, { mode, showPveCoopExtracts, raidRole, showScavExtracts } = {}) {
    if (!recommendExtract(extract, mode, showPveCoopExtracts)) return false;
    const faction = factionKind(extract);
    if (raidRole === 'scav') return faction !== 'pmc';
    // 未识别阵营时规划器还需按下拉框或 OCR 选择。两张地图绘制时始终传入图例的明确值。
    return faction !== 'scav' || (showScavExtracts ?? !raidRole);
  }

  function forceRaidExtract(extract, raidRole, status) {
    return raidRole === 'scav' && factionKind(extract) !== 'pmc' && status != null && status !== 'absent';
  }

  function preferredExits(points) {
    const eligible = points.filter(e => e.available !== false && (!e.status || ['available', 'conditional'].includes(e.status)));
    const stable = eligible.filter(e => !conditionalExit(e));
    return stable.length ? stable : eligible;
  }

  // HUD 变绿只说明当前可用，不能消除车辆、开关、纸条等固有条件。
  function conditionalExit(e) {
    return Boolean(e.conditional || e.status === 'conditional' || e.condition || e.conditionShort ||
      e.conditions || e.chance || e.isRandomExtract || isCooperativeExtract(e) || e.transferItem || e.switches?.length ||
      /载具|黑车|信号弹|合作|装甲列车|旧加油站|老加油站/.test(e.name || e.label));
  }

  const api = { factionKind, isCooperativeExtract, recommendExtract, raidExtractAllowed, forceRaidExtract, preferredExits, conditionalExit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapExtractEligibility = api;
})();
