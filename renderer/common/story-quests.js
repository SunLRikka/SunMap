import { queryTokens, matchText } from './item-search.js';
import { stageMaps, linkStoryLocations } from './story-stage-maps.js';
import { storyGearForStep } from './story-gear.js';

// 默认路线也是一个变体。等三份快照都到齐再挂载，避免第一次定位用未经校准的像素。
export function prepareStorylines(data, branches, fixes) {
  for (const sl of data.storylines || []) {
    const variants = branches?.variants?.[sl.id];
    if (Array.isArray(variants)) sl.variants = variants;
    for (const route of [sl, ...(sl.variants || [])]) {
      for (const step of route.steps || []) {
        const byMarker = fixes?.[step.objId];
        if (!byMarker) continue;
        for (const m of [...(step.maps || []), step.map].filter(Boolean)) {
          const f = byMarker[m.markerId];
          if (f) Object.assign(m, f);
        }
      }
      linkStoryLocations(route.steps || [], fixes?._entrances);
    }
  }
  return data;
}

// 先定当前阶段，再按地图过滤。局外对话和未作出的抉择都不能被后续某个有点位的步骤越过。
export function currentStoryStages(lines, visibleSteps, isDone) {
  const rows = [];
  for (const sl of lines || []) {
    const steps = visibleSteps(sl);
    const index = steps.findIndex(s => !isDone(sl, s));
    if (index >= 0) rows.push({ sl, steps, index, step: steps[index] });
  }
  return rows;
}

export function storyStageId(sl, step) {
  return 'story:' + sl.id + ':' + step.objId;
}

// 原有存档在开启剧情跟踪后自动跟踪所有章节。第一次调整接取时才固化选择，避免吞掉原有图钉。
export function storySelection(story) {
  return story.accepted ?? new Set(story.data.storylines.map(sl => sl.id));
}

export function storyCarryLimit(data) {
  if (!data.taskIds?.some(id => id.startsWith('story:'))) return Infinity;
  const regular = data.taskIds.filter(id => !id.startsWith('story:'));
  if (!data.taskCounts) return regular.length ? 1 : 0;
  return regular.reduce((total, id) => total + (data.taskCounts.get(id) || 0), 0);
}

export function storyCarryForMap(stages, mapId) {
  if (!mapId) return [];
  const result = [];
  for (const { sl, step, steps } of stages) {
    const { keys, items } = storyGearForStep(step, mapId, steps);
    if (keys.length || items.length) result.push({ id: storyStageId(sl, step), name: sl.name, keys, items });
  }
  return result;
}

// 剧情有独立的选择和进度。不能把章节 ID 当成已接商人任务向房间广播。
export function storyQuestRows(lines, visibleSteps, isDone, ui, mapId, searchAll, tier, skipped = new Set(), accepted, paused = new Set()) {
  if (!searchAll && (ui.trader || ui.peerCheckedOnly || ui.squadOnly || tier)) return [];
  const tokens = queryTokens(ui.query);
  const rows = [];
  for (const sl of lines || []) {
    const steps = visibleSteps(sl);
    const completed = steps.map(s => isDone(sl, s));
    const done = completed.filter(Boolean).length;
    const next = completed.indexOf(false);
    const enrolled = accepted?.has(sl.id) ?? done > 0;
    if (!searchAll && (ui.checkedOnly || ui.eitherCheckedOnly) && !enrolled) continue;
    const key = next >= 0 && storyStageId(sl, steps[next]);
    const hidden = next >= 0 && accepted?.has(sl.id) !== false && (skipped.has(key) || paused.has(key));
    if (!searchAll && Boolean(ui.inactiveOnly) !== hidden) continue;
    if (!searchAll && (ui.showDone || ui.showIgnored || ui.showFailed
      ? !ui.showDone || done !== steps.length : done === steps.length)) continue;
    const matches = [];
    for (const [index, step] of steps.entries()) {
      if ((!tokens.length && !ui.showDone || ui.inactiveOnly) && index !== next) continue;
      const maps = stageMaps(step);
      const here = ui.mapOnly !== false && mapId ? maps.filter(m => m.mapId === mapId) : maps;
      if (!searchAll && !ui.inactiveOnly && ui.mapOnly !== false && mapId && !here.length) continue;
      if (!searchAll && !ui.inactiveOnly && ui.locationOnly !== false && !here.some(m => !m.mapOnly)) continue;
      if (tokens.length && !matchText(['剧情', sl.name, step.title, ...maps.map(m => m.mapName),
        ...(step.items || []).map(i => i.name)].join(' '), tokens)) continue;
      matches.push(index);
    }
    const index = matches.includes(next) ? next : matches[0];
    if (index != null) rows.push({ sl, steps, step: steps[index], index, done, enrolled, current: index === next,
      skipped: hidden && index === next, paused: hidden && index === next && paused.has(key) });
  }
  return rows;
}
