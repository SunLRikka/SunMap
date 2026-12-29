import { queryTokens, matchText } from './item-search.js';

// 剧情有独立的选择和进度。不能把章节 ID 当成已接商人任务向房间广播。
export function storyQuestRows(lines, visibleSteps, isDone, ui, mapId, searchAll, tier) {
  if (ui.inactiveOnly || (!searchAll && (ui.trader || ui.peerCheckedOnly || ui.squadOnly || tier))) return [];
  const tokens = queryTokens(ui.query);
  const rows = [];
  for (const sl of lines || []) {
    const steps = visibleSteps(sl);
    const completed = steps.map(s => isDone(sl, s));
    const done = completed.filter(Boolean).length;
    if (!searchAll && (ui.showDone || ui.showIgnored || ui.showFailed
      ? !ui.showDone || done !== steps.length : done === steps.length)) continue;
    const matches = [];
    for (const [index, step] of steps.entries()) {
      const maps = step.maps || [];
      if (!searchAll && ui.mapOnly !== false && mapId && !maps.some(m => m.mapId === mapId)) continue;
      if (!searchAll && ui.locationOnly !== false && !maps.length) continue;
      if (tokens.length && !matchText(['剧情', sl.name, step.title, ...maps.map(m => m.mapName),
        ...(step.items || []).map(i => i.name)].join(' '), tokens)) continue;
      matches.push(index);
    }
    const next = matches.find(i => !completed[i]);
    // 局部步骤全完成时，不再提示前往已去过的点位。搜索仍能找回历史步骤。
    if (next == null && !tokens.length && !ui.showDone) continue;
    const index = next ?? matches[0];
    if (index != null) rows.push({ sl, steps, step: steps[index], index, done });
  }
  return rows;
}
