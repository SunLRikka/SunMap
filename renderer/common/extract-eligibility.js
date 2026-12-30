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

  // 即使识别到地图上的出口，赛季仍需核对本局是否可用。
  const restrictedMaps = new Set(['ground-zero', 'interchange', 'customs', 'woods',
    'shoreline', 'lighthouse', 'streets-of-tarkov']);
  function seasonCheck(map, mode) {
    return mode === 'pvps' && restrictedMaps.has(map?.key);
  }

  function seasonVehicle(mode, name) {
    return mode === 'pvps' && /载具|黑车|V-Ex\b/i.test(name || '');
  }

  // 先按模式收窄阵营，再合并同一扇门。赛季 PMC 关闭时，可能还有同名的 Scav 出口。
  function extractsForMode(extracts, mode) {
    const bit = mode === 'pvps' ? 4 : mode === 'pve' ? 2 : 1;
    return (extracts || []).flatMap(e => {
      const masks = e?.wikiDetails?.modeMasks;
      if (!masks) return [e];
      const faction = factionKind(e);
      const available = (faction === 'shared' ? ['pmc', 'scav'] : [faction])
        .filter(side => (masks[side] ?? 7) & bit);
      if (!available.length) return [];
      return [available.length === 1 && faction !== available[0] ? { ...e, faction: available[0] } : e];
    });
  }

  function extractName(e, mode, raidRole) {
    const guide = e?.wikiDetails;
    const side = raidRole || (factionKind(e) === 'scav' ? 'scav' : 'pmc');
    return (mode === 'pvps' && guide?.seasonNames?.[side]) || guide?.sideNames?.[side] || e?.name;
  }

  // 共享出口不能把 PMC 的装备或开放时间套给 Scav。
  function withSeasonRules(e, mode, raidRole) {
    if (!e) return e;
    const name = extractName(e, mode, raidRole);
    const role = factionKind(e) === 'shared' ? raidRole || 'pmc' : factionKind(e);
    const marker = e.wikiDetails?.sideIds?.[role];
    if (name !== e.name || marker) {
      const wikiDetails = e.wikiDetails && { ...e.wikiDetails, name };
      if (marker && wikiDetails.wikiZh) {
        wikiDetails.id = marker;
        wikiDetails.wikiZh = wikiDetails.wikiZh.split('?')[0] + '?marker=' + marker;
      }
      e = { ...e, name, wikiDetails };
    }
    if (mode !== 'pvps') return e;
    const guide = e.wikiDetails;
    const rules = guide?.season;
    const side = factionKind(e) === 'shared' ? raidRole || 'shared' : factionKind(e);
    const rule = side === 'shared'
      ? [rules?.pmc && 'PMC ' + rules.pmc, rules?.scav && 'Scav ' + rules.scav].filter(Boolean).join(' / ')
      : rules?.[side];
    const car = seasonVehicle(mode, e.name);
    const id = guide?.seasonIds?.[side === 'shared' ? 'pmc' : side];
    if (!rule && !car && !id) return e;
    // 常规黑车的攻略和上交物品仍写着卢布，赛季卡片只显示当季费用。
    const wikiDetails = id && guide?.wikiZh ? { ...guide, id, name,
      wikiZh: guide.wikiZh.split('?')[0] + '?mode=season&marker=' + id } : guide;
    return { ...e, seasonRule: rule, exitPreference: undefined,
      conditionShort: rule || (car ? '欧元' : e.conditionShort), wikiDetails,
      ...(car && { condition: null, wikiDetails: { ...wikiDetails, description: '', items: [] } }) };
  }

  function seasonExitHint(map, mode, name, rule) {
    if (mode !== 'pvps') return '';
    if (seasonVehicle(mode, name)) return '赛季载具撤离' + (rule ? '需支付 ' + rule : '用欧元支付') + '，不增加 Fence 声望。请核对本局车辆和费用。';
    if (rule) return rule + '。请以本局撤离列表为准。';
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

  const api = { seasonVehicle, seasonCheck, seasonExitHint, extractsForMode, extractName, withSeasonRules, factionKind, isCooperativeExtract, recommendExtract, raidExtractAllowed, forceRaidExtract, allowsExitPreference, preferredExits, conditionalExit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.SunMapExtractEligibility = api;
})();
