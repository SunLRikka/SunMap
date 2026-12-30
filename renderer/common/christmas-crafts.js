// 2026 年 12 月常驻档和 PvE 的圣诞树配方。上游把缺失的任务条件也写成 null。
// 产出物对照游戏截图和奖励清单 https://outputlag.com/guides/tarkov-christmas-event-2026/
const BASE = new Set([
  '689b880fff8b4adc420f5b56', // M53A1
  '67586b7e49c2fa592e0d8ed9', // 沙拉
  '655c67ab0d37ca5135388f4b', // 圣诞老人
  '5c093db286f7740a1b2617e3', // Holodilnick
  '5d403f9186f7743cac3f229b', // 威士忌
  '6937ed118715e9fd1b0f286d', // 橘子
  '675ea3d6312c0a5c4e04e317', // 烟花
]);
const CHEER_UP = new Set([
  '68d6662644990caf770b8a2e', // NL545 GP 默认
  '68d6788b2704678f29096b85', // AK-308 默认
  '68d502e016a16a91e200bbbc', // AS VAL MOD.4 默认
  '68d6bd436be0692f9d08b6eb', // TKPD 默认
  '5ed51652f6c34d2cc26336a1', // M.U.L.E
  '637b620db7afa97bfc3d7009', // 曲马多
  '5c0e534186f7747fa1419867', // eTG-c
  '5c0e531d86f7747fa23f4d42', // SJ6
  '590c657e86f77412b013051d', // Grizzly
  '66b6295178bbc0200425f995', // SD mod.2
  '6a8c4c7999baf8bd5802f7fe', // Sudak-Tudak
]);
const LATER = new Set([
  '6b21671305d1d1631b035372', // FAMAS G2 默认
  '6b216760fabd74b6d50ea808', // G3 默认
]);

export function christmasTreeStationId(market, mode) {
  if (!['pve', 'regular'].includes(mode) || !/^(2026-12|2027-01)-/.test(market.fetchedAt)) return null;
  return market.hideout?.modules?.find(m => m.normalizedName === 'christmas-tree')?.id || null;
}

export function christmasCraftHint(recipe) {
  // 一旦该模式有明确的任务 ID，沿用角色进度判断。不能套用赛季档的任务 ID。
  if (recipe.taskUnlock !== null) return '';
  const item = recipe.reward?.[0]?.item;
  if (BASE.has(item)) return '';
  if (CHEER_UP.has(item)) return '俄商任务 Cheer Up 解锁，请在游戏中核对进度';
  if (LATER.has(item)) return '需完成后续节日任务，请在游戏中核对';
  // Terraframe 有两套材料清单，奖励只确认了背包，无法断定是哪一套。
  if (item === '674da107c512807d1a0e7436') return 'Cheer Up 解锁背包，请在游戏中核对材料';
  return '活动配方，解锁条件待核实';
}
