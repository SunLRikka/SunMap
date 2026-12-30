import * as rules from './christmas-rules.js';
export const { christmasTreeStationId, christmasGate, holidayIds } = rules.default || globalThis.SunMapChristmas;

export function christmasCraftHint(recipe, mode, context) {
  const { name, hint, taskUnlock } = christmasGate(recipe, mode);
  if (!name) return hint || '';
  const done = context?.doneTaskIds?.has?.(taskUnlock) || context?.doneTaskIds?.includes?.(taskUnlock);
  return (done ? '已完成' : '需完成') + '「' + name + '」';
}
