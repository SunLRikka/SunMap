import './display-names.js';
// 地图、Wiki 点位与资料库的名称格式不同。只返回随包交付的固定文件名。
const vectors = new Set(['birdeye', 'big-pipe', 'vengeful-killa']);
const costumes = new Set(['tagilla', 'killa', 'sanitar', 'shturman', 'reshala', 'glukhar',
  'kaban', 'kollontay', 'knight', 'zryachiy', 'shadow-of-tagilla', 'partisan',
  'santa-claus', 'cultist-priest', 'the-wedge', 'rogue', 'raider', 'black-div', 'af', 'povodyr', 'povodyr-follower', ...vectors]);
export function bossKey(name) {
  const key = globalThis.AquaDisplayNames.wikiBossKey(name);
  return costumes.has(key) ? key : undefined;
}
export function bossCostume(name) {
  const costume = bossKey(name);
  // 部分 Wiki 点位是任务名，不能冒充某个 Boss。用任务专用的林瞳阳图标兜底。
  return costume ? `cos_${costume}.${vectors.has(costume) ? 'svg' : 'png'}` : 'cos_task.png';
}
