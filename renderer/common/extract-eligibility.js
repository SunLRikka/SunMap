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

  // 1.4 公告只列出受影响的地图与规则类型，未给出逐点名单。不得按坐标猜测。
  const restrictedMaps = new Set(['ground-zero', 'interchange', 'customs', 'woods',
    'shoreline', 'lighthouse', 'streets-of-tarkov']);
  function seasonCheck(map, mode) {
    return mode === 'pvps' && restrictedMaps.has(map?.key);
  }

  function seasonVehicle(mode, name) {
    return mode === 'pvps' && /载具|黑车|V-Ex\b/i.test(name || '');
  }

  function seasonExitHint(map, mode, name) {
    if (mode !== 'pvps') return '';
    if (seasonVehicle(mode, name)) return '赛季载具撤离用欧元支付，不增加 Fence 声望。请核对本局车辆和费用。';
    return seasonCheck(map, mode)
      ? '本图部分出口受联合国（UNTAR）敌对关系、开放时间、单人、技能或装备限制。请按本局列表核对该出口。'
      : '';
  }

  // 只有装备能独立满足的条件才接受偏好。原始地图和渲染标记都走同一判断。
  function allowsExitPreference(e) {
    return !e.isRandomExtract && e.chance == null && !e.conditions && !e.transferItem &&
      !e.switches?.length && e.extractType !== 'vehicle' && !isCooperativeExtract(e);
  }

  function preferredExits(points, preferences) {
    // 本局白字可能被识别为「有条件」。偏好只改变选点顺序，不能把它标成已开放。
    const preferred = [], stable = [];
    for (const e of points) {
      if (e.available === false || (e.seasonCheck && e.status == null)) continue;
      if (e.status != null && e.status !== 'available' && e.status !== 'conditional') continue;
      if (e.exitPreference && preferences?.[e.exitPreference] === true && allowsExitPreference(e)) {
        preferred.push(e);
      } else if (!conditionalExit(e)) stable.push(e);
    }
    return preferred.length ? preferred : stable;
  }

  // HUD 变绿只说明当前可用，不能消除车辆、开关、纸条等固有条件。
  function conditionalExit(e) {
    return Boolean(e.exitPreference || e.conditional || e.status === 'conditional' || e.condition || e.conditionShort ||
      e.conditions || e.chance || e.isRandomExtract || isCooperativeExtract(e) || e.transferItem || e.switches?.length ||
      /载具|黑车|信号弹|合作|装甲列车|旧加油站|老加油站/.test(e.name || e.label));
  }

  const api = { seasonVehicle, seasonCheck, seasonExitHint, factionKind, isCooperativeExtract, recommendExtract, raidExtractAllowed, forceRaidExtract, allowsExitPreference, preferredExits, conditionalExit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapExtractEligibility = api;
})();
