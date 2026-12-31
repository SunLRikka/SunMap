// CommonJS for the Electron main process and node:test, side-effect module for renderer ESM.
(function (publish) {
  const api = publish();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.AquaPlayerState = api;
})(function () {
  'use strict';
  const TRADER_IDS = Object.freeze({
    prapor: '54cb50c76803fa8b248b4571', therapist: '54cb57776803fa99248b456e',
    fence: '579dc571d53a0658a154fbec', skier: '58330581ace78e27b8b10cee',
    peacekeeper: '5935c25fb3acc3127c3d8cd9', mechanic: '5a7c2eca46aef81a7ca2145d',
    ragman: '5ac3b934156ae10c4430e83c', jaeger: '5c0647fdd443bc2504c2d371',
    ref: '6617beeaa9cfa777ca915b7c',
  });
  function integerInRange(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  }
  function skillXpTarget(level) {
    return integerInRange(level, 0, 51) == null ? null : Math.min(100, (level + 1) * 10);
  }
  const validStanding = value => Number.isFinite(value) && Math.abs(value) <= 10000;
  // 只跟踪与本档上次不同的核对结果。保存其他属性不能重置声誉或凭空增加记录。
  function recordFleaStanding(old, status) {
    const next = normalizePlayerStatus(status);
    if (!validStanding(next.fleaStanding)) return next;
    const prev = old?.fleaStanding === next.fleaStanding ? old.previousFleaStanding : old?.fleaStanding;
    if (validStanding(prev)) next.previousFleaStanding = prev;
    else delete next.previousFleaStanding;
    return next;
  }
  function normalizePlayerStatus(value) {
    const traders = {};
    for (const id of Object.values(TRADER_IDS)) {
      const row = value?.traders?.[id];
      if (!row || typeof row !== 'object') continue;
      const level = integerInRange(row.level, 1, 4);
      const standing = typeof row.standing === 'number' && Number.isFinite(row.standing) && Math.abs(row.standing) <= 100
        ? row.standing : null;
      if (level !== null || standing !== null) traders[id] = { level, standing };
    }
    const status = { pmcLevel: integerInRange(value?.pmcLevel, 1, 100), traders };
    if (validStanding(value?.fleaStanding)) {
      status.fleaStanding = value.fleaStanding;
      if (validStanding(value.previousFleaStanding)) status.previousFleaStanding = value.previousFleaStanding;
    }
    if (integerInRange(value?.pmcXp,0,1e9) != null) status.pmcXp = value.pmcXp;
    for (const [key,row] of Object.entries(value?.skills || {}).slice(0,100)) {
      if (!/^[A-Z][A-Za-z]{1,45}$/.test(key)) continue;
      const level = integerInRange(row?.level,0,51);
      const xp = Number.isFinite(row?.xp) && row.xp >= 0 && row.xp <= 100 ? row.xp : null;
      if (level != null || xp != null) (status.skills ??= {})[key] = { level,xp };
    }
    return status;
  }
  // Blank OCR fields retain the saved value. A blank in the manual editor clears it.
  function mergePlayerStatusReview(status, rows) {
    if (!Array.isArray(rows) || !rows.length || rows.length > 512) {
      throw new Error('识别结果数量无效。');
    }
    const draft = normalizePlayerStatus(status);
    const applied = new Map();
    function apply(key, target, field, value) {
      if (value == null) return;
      if (applied.has(key) && applied.get(key) !== value) throw new Error('所选识别结果有冲突，请修改数值或取消勾选重复项。');
      applied.set(key, value);
      target[field] = value;
    }
    for (const row of rows) {
      if (!row || typeof row !== 'object') throw new Error('识别结果无效。');
      if (row.fleaStanding != null) {
        if (!validStanding(row.fleaStanding)) throw new Error('跳蚤声誉无效。');
        apply('fleaStanding', draft, 'fleaStanding', row.fleaStanding);
      } else if (row.skillId) {
        const id = row.skillId;
        if (!/^[A-Z][A-Za-z]{1,45}$/.test(id) || (row.level != null && integerInRange(row.level,0,51) == null) ||
            (row.xp != null && (!Number.isFinite(row.xp) || row.xp < 0 || row.xp > 100))) throw Error('技能数值无效。');
        const target = (draft.skills ??= {})[id] ??= {level:null,xp:null};
        apply(id+':level',target,'level',row.level);
        apply(id+':xp',target,'xp',row.xp);
      } else if (row.pmcLevel != null || row.pmcXp != null) {
        if (row.pmcXp != null) {
          if (integerInRange(row.pmcXp,0,1e9) == null) throw Error('角色经验无效。');
          apply('pmcXp',draft,'pmcXp',row.pmcXp);
        }
        if (row.pmcLevel == null) continue;
        if (integerInRange(row.pmcLevel, 1, 100) == null) throw new Error('PMC 等级无效。');
        apply('pmc', draft, 'pmcLevel', row.pmcLevel);
      } else if (row.level != null || row.standing != null) {
        if (!Object.values(TRADER_IDS).includes(row.traderId)) throw new Error('请为勾选的结果指定商人。');
        if (row.level != null && integerInRange(row.level, 1, 4) == null) throw new Error('信任度等级无效。');
        if (row.standing != null && (!Number.isFinite(row.standing) || Math.abs(row.standing) > 100)) throw new Error('声望无效。');
        const trader = draft.traders[row.traderId] ??= { level: null, standing: null };
        apply(row.traderId + ':level', trader, 'level', row.level);
        apply(row.traderId + ':standing', trader, 'standing', row.standing);
      }
    }
    return recordFleaStanding(status, draft);
  }
  function hasKnownTaskUnlock(recipe) {
    const isId = id => typeof id === 'string' && id.trim().length > 0;
    const value = recipe?.taskUnlock;
    return value === null || isId(value) || (Array.isArray(value) && value.every(isId));
  }
  // 由 tools/build-started-offers.js 从 SPT 任务接取奖励生成。
  const STARTED_OFFERS = {
    "59ca1a6286f774509a270942": [
      [
        "62e7e7bbe6da9612f743f1e0",
        "54cb50c76803fa8b248b4571",
        3
      ],
      [
        "5656eb674bdc2d35148b457c",
        "54cb50c76803fa8b248b4571",
        3
      ]
    ],
    "5b47926a86f7747ccc057c15": [
      [
        "5b4391a586f7745321235ab2",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "64ee9df4496db64f9b7a4432": [
      [
        "5b4391a586f7745321235ab2",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "61958c366726521dd96828ec": [
      [
        "6357c98711fb55120211f7e1",
        "5935c25fb3acc3127c3d8cd9",
        3
      ],
      [
        "5ede475b549eed7c6d5c18fb",
        "5935c25fb3acc3127c3d8cd9",
        3
      ]
    ],
    "65734c186dc1e402c80dc19e": [
      [
        "60bf74184a63fc79b60c57f6",
        "5ac3b934156ae10c4430e83c",
        2
      ]
    ],
    "5ac346cf86f7741d63233a02": [
      [
        "5ac78a9b86f7741cca0bbd8d",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "6179b5b06e9dd54ac275e409": [
      [
        "62e7e7bbe6da9612f743f1e0",
        "54cb50c76803fa8b248b4571",
        3
      ],
      [
        "5656eb674bdc2d35148b457c",
        "54cb50c76803fa8b248b4571",
        3
      ]
    ],
    "5ac3467986f7741d6224abc2": [
      [
        "5ac78a9b86f7741cca0bbd8d",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "63a5cf262964a7488f5243ce": [
      [
        "5926bb2186f7744b1c6c6e60",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "675c1ff1a757ddd00404f0aa": [
      [
        "657023a9126cc4a57d0e17a6",
        "5a7c2eca46aef81a7ca2145d",
        3
      ]
    ],
    "68e3a3d2ff05916c250a898b": [
      [
        "679b9819a2f2dd4da9023512",
        "5c0647fdd443bc2504c2d371",
        1
      ]
    ],
    "686404d348e7bb4146002cac": [
      [
        "6866665cdf54e1190902df55",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "69bbc4af341ea9456d09f65b": [
      [
        "68e63a53371639e1e4004b6e",
        "5a7c2eca46aef81a7ca2145d",
        1
      ]
    ],
    "6abf93f0e6a93c846b0fe382": [
      [
        "6a9854e0788619fe8502a6b7",
        "54cb57776803fa99248b456e",
        1
      ],
      [
        "6a9854e0788619fe8502a6b7",
        "54cb57776803fa99248b456e",
        1
      ]
    ],
    "6abfb582eac8c75de80bd930": [
      [
        "6a9854955358fa10380b8509",
        "54cb57776803fa99248b456e",
        1
      ],
      [
        "6a9854955358fa10380b8509",
        "54cb57776803fa99248b456e",
        1
      ]
    ],
    "67c08f0268e50a07b10d25a6": [
      [
        "68f213f8ea61d1803707cf7a",
        "54cb50c76803fa8b248b4571",
        1
      ]
    ]
  };
  function unlockOnStart(id, item, trader, level) {
    return STARTED_OFFERS[id]?.some(([sku,vendor,tier]) =>
      sku === item && vendor === (TRADER_IDS[trader] || trader) && tier === level) === true;
  }
  function missingUnlocks(recipe, context) {
    const { playerStatus, hideoutLevels, doneTaskIds } = context || {};
    const missing = [];
    if (recipe.stationId && recipe.level > (hideoutLevels?.[recipe.stationId] ?? 0)) {
      missing.push({ type: 'station', id: recipe.stationId, level: recipe.level });
    }
    if (recipe.traderId && recipe.level > (playerStatus?.traders?.[recipe.traderId]?.level ?? 0)) {
      missing.push({ type: 'trader', id: recipe.traderId, level: recipe.level });
    }
    for (const id of new Set(Array.isArray(recipe.taskUnlock) ? recipe.taskUnlock : [recipe.taskUnlock])) {
      if (typeof id === 'string' && id && !(doneTaskIds instanceof Set ? doneTaskIds.has(id) : Array.isArray(doneTaskIds) && doneTaskIds.includes(id))) {
        // F3 转换提示传入原始兑换配方，只有 reward，不能把接取解锁错判成完成解锁。
        if (unlockOnStart(id,recipe.itemId || recipe.reward?.[0]?.item,recipe.traderId,recipe.level)) {
          if (!context?.checkedTaskIds?.includes(id)) missing.push({ type:'task', id, onStart:true });
        } else missing.push({ type: 'task', id });
      }
    }
    return missing;
  }

  const crownIds = Object.entries(TRADER_IDS).filter(([name]) => !['ref', 'fence'].includes(name)).map(([, id]) => id);

  const LL_LABELS = [null, 'I', 'II', 'III', '👑'];
  function playerQuestRequirements(task, playerStatus, mode, nameOf) {
    const wiki = task.wikiRequirements;
    const requirements = [];
    const level = task.level > 0 ? task.level : wiki?.level;
    if (Number.isInteger(level) && level > 0) {
      const current = playerStatus?.pmcLevel;
      requirements.push({ label: `等级 ${current ?? '—'}/${level}`, state: current >= level ? 'met' : 'missing' });
    }
    const traderStatus = playerStatus?.traders;
    // 黑商单独按好感核对，裁判不在皇冠要求里。合并普通门槛，避免同一商人出现两次。
    const levels = new Map(wiki?.crown ? crownIds.map(id => [id, 4]) : []);
    const modeLevels = task.traderLevelsByMode?.[mode === 'pve' ? 'pve' : 'regular'] || [];
    for (const { traderId, level } of [...modeLevels, ...wiki?.traderLevels || []]) {
      if (LL_LABELS[level]) levels.set(traderId, Math.max(level, levels.get(traderId) || 0));
    }
    for (const [traderId, level] of levels) {
      const name = nameOf(traderId);
      const current = traderStatus?.[traderId]?.level;
      requirements.push({ traderId, label: `${name} ${LL_LABELS[current] ?? '—'}/${LL_LABELS[level]}`,
        title: `${name}，当前 ${LL_LABELS[current] ? `${current} 级` : '未录入'}，要求 ${level} 级`,
        state: current >= level ? 'met' : 'missing' });
    }
    if (wiki?.standing) {
      const { traderId, min, max } = wiki.standing;
      const current = traderStatus?.[traderId]?.standing;
      const target = min ?? max;
      const label = `${nameOf(traderId)}好感 ${min == null ? '≤' : '≥'} ${target.toFixed(1)}`;
      const met = Number.isFinite(current) && (min == null ? current <= max : current >= min);
      requirements.push({ traderId, label, title: `${label} · 当前 ${current ?? '—'}`, state: met ? 'met' : 'missing' });
    }
    return requirements;
  }
  return { TRADER_IDS, unlockOnStart, playerQuestRequirements, normalizePlayerStatus, recordFleaStanding, mergePlayerStatusReview, missingUnlocks, hasKnownTaskUnlock, skillXpTarget };
});
