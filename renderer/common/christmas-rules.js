'use strict';

// 2026 年任务奖励按产物匹配。枪械已换算为市场配方使用的默认预设。
// 英文 Wiki Cheer Up (2026) 374197、Holiday Beyond the Means 373914、Illegal Logging 373897。
(function () {
  const rewards = {
    "base": [
      "689b880fff8b4adc420f5b56",
      "67586b7e49c2fa592e0d8ed9",
      "655c67ab0d37ca5135388f4b",
      "5c093db286f7740a1b2617e3",
      "5d403f9186f7743cac3f229b",
      "6937ed118715e9fd1b0f286d",
      "675ea3d6312c0a5c4e04e317"
    ],
    "ids": {
      "圣诞晚餐": "6b23950e626dbe7e720e00a7",
      "振奋精神": "6b23954a94fc85aa490af7d4",
      "奢靡假期": "6b2396a07833ef20140f9f64",
      "非法伐木": "6b239795eceaeca68203fa4d"
    },
    "common": [
      "590c657e86f77412b013051d",
      "5ed51652f6c34d2cc26336a1",
      "637b620db7afa97bfc3d7009",
      "5c0e534186f7747fa1419867",
      "5c0e531d86f7747fa23f4d42",
      "68d6662644990caf770b8a2e",
      "66b6295178bbc0200425f995",
      "68d6788b2704678f29096b85",
      "68d502e016a16a91e200bbbc",
      "68d6bd436be0692f9d08b6eb",
      "6a8c4c7999baf8bd5802f7fe"
    ],
    "season": [
      "544fb45d4bdc2dee738b4568",
      "66507eabf5ddb0818b085b68",
      "5ed515f6915ec335206e4152",
      "5c10c8fd86f7743d7d706df3",
      "637b612fb7afa97bfc3d7005",
      "656fb0bd7c2d57afe200c0dc",
      "58414a16245977599247970a",
      "63986a38608a960125446db5"
    ],
    "later": {
      "6b21671305d1d1631b035372": "奢靡假期",
      "6b216760fabd74b6d50ea808": "非法伐木"
    },
    "ambiguous": "674da107c512807d1a0e7436"
  };
  function christmasTreeStationId(market, mode) {
    if (!['pve','regular','pvps'].includes(mode) || !/^(2026-12|2027-01)-/.test(market?.fetchedAt)) return null;
    return market.hideout?.modules?.find(m => m.normalizedName === 'christmas-tree')?.id || null;
  }

  function christmasGate(recipe, mode = recipe.mode || 'regular') {
    const item = recipe.reward?.[0]?.item;
    const task = Array.isArray(recipe.taskUnlock) && recipe.taskUnlock.length === 1 ? recipe.taskUnlock[0] : recipe.taskUnlock;
    // 赛季数据把常驻奖励也标为同一任务，不能凭这个 ID 把两组都放行。
    const explicit = Array.isArray(task) ? task.length > 0 : !!task;
    if (explicit && task !== rewards.ids.振奋精神) return { taskUnlock: task };
    if (item === rewards.ambiguous) return { ambiguousTask: rewards.ids.振奋精神, hint: '「振奋精神」解锁背包，请在游戏中核对材料' };
    const names = mode === 'pvps' ? rewards.season : rewards.common;
    const name = rewards.later[item] || (names.includes(item) && '振奋精神');
    if (name) return { taskUnlock: rewards.ids[name], name };
    if (rewards.base.includes(item)) return { taskUnlock: explicit ? task : null };
    if (rewards.common.includes(item) || rewards.season.includes(item)) {
      return { hint: mode === 'pvps' ? '常驻及 PvE 配方，赛季可用性待核实' : '赛季配方，当前模式待核实' };
    }
    return { hint: '活动配方，解锁条件待核实' };
  }

  const rules = { christmasTreeStationId, christmasGate, holidayIds:rewards.ids };
  if (typeof module !== 'undefined' && module.exports) module.exports = rules;
  else globalThis.SunMapChristmas = rules;
})();
