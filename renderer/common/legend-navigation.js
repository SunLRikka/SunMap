// 只引用本图的固定标记。玩家、队友和实时任务有自己的跟踪与完成规则。
export function fixedLegendGroup(id) {
  return typeof id === 'string' && !!id && !['player', 'trail', 'anno'].includes(id) && !/^(?:peer|quest):/.test(id);
}

export function markerKey(marker) {
  return JSON.stringify([marker.group, marker.x, marker.y, marker.z]);
}

export function markerName(marker) {
  return marker.shortLabel || marker.label || '地图标记';
}

// 用实际导航坐标判断到达，移除时仍用校准前的标记键。楼层信息缺失时高度差也要单独限制。
export function markerArrivalBlocker(point, player, floor, automatic = false) {
  if (!Number.isFinite(player?.x) || !Number.isFinite(player?.z)) return '请先截图定位';
  const meters = Math.hypot(point.x - player.x, point.z - player.z);
  const radius = automatic ? 5 : 30;
  if (!Number.isFinite(meters) || meters > radius) return '靠近至 ' + radius + ' 米内再确认到达';
  const from = floor(player), to = floor(point);
  if ((from != null && to != null && from !== to) ||
      (Number.isFinite(player.y) && Number.isFinite(point.y) && Math.abs(player.y - point.y) > 3)) {
    return '图例点与定位高度不符，请确认所在楼层';
  }
  return '';
}

// 位置变动、地图重绘时按原坐标保持选择，不能用重新排序后的序号做导航。
export function bindLegendNavigation($, view, preview, navigate) {
  const button = $('#legend-navigate'), panel = $('#legend-destination');
  const category = $('#legend-category'), point = $('#legend-point');
  const actions = [$('#legend-preview'), $('#legend-direct'), $('#legend-via')];
  let markers = new Map(), detail;
  function showPoints() {
    const old = point.value;
    markers = new Map(view.markersOfGroup(category.value).map(m => [markerKey(m), m]));
    const options = [];
    for (const [key, m] of markers) {
      const distance = view.player ? Math.round(Math.hypot(view.player.x - m.x, view.player.z - m.z)) + ' 米' : '';
      const coords = [m.x, m.y, m.z].filter(Number.isFinite).map(v => v.toFixed(1)).join(', ');
      options.push(new Option([markerName(m), distance, coords].filter(Boolean).join(' · '), key));
    }
    point.replaceChildren(...options);
    if (markers.has(old)) point.value = old;
    point.disabled = !markers.size;
    for (const action of actions) action.disabled = !markers.size;
  }
  function refresh(legend) {
    if (panel.hidden) return;
    const old = detail === view.detail && category.value;
    detail = view.detail;
    const items = legend.flatMap(group => group.items).filter(it => it.count && fixedLegendGroup(it.id));
    category.replaceChildren(...items.map(it => new Option(`${it.label}（${it.count}）`, it.id)));
    if (items.some(it => it.id === old)) category.value = old;
    else if (items.some(it => it.id === 'fieldHoliday')) category.value = 'fieldHoliday';
    showPoints();
  }
  button.onclick = () => {
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) refresh(view.getLegend());
  };
  category.onchange = showPoints;
  actions.forEach((action, index) => {
    action.onclick = () => {
      const m = markers.get(point.value);
      if (!m || detail !== view.detail) return;
      if (index === 0) preview(m);
      else navigate(m, index === 2);
    };
  });
  return refresh;
}
