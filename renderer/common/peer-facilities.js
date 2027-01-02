// 资料库的模式开关只影响行情。设施跟随游戏档案，切换档案时不能沿用上次选中的队友。
export function createFacilityOwners() {
  let mode, peers = [], selected = '', generation = 0, dirty = true;
  return {
    get peers() { return peers; },
    get peer() { return peers.find(p => p.id === selected); },
    select(id) { selected = peers.some(p => p.id === id) ? id : ''; },
    invalidate(clear = false) {
      generation++;
      dirty = true;
      peers = [];
      if (clear) selected = '';
    },
    async load(nextMode, read) {
      if (mode !== nextMode) {
        this.invalidate(true);
        mode = nextMode;
      }
      if (!dirty) return;
      const token = ++generation;
      let data;
      try { data = await read(); }
      catch { /* 未提供共享接口时仍可查看自己的设施。 */ }
      if (generation !== token) return;
      if (data?.mode === mode && Array.isArray(data.peers)) {
        peers = data.peers.filter(p => typeof p?.id === 'string' && p.id && typeof p.name === 'string');
        dirty = false;
      }
      this.select(selected);
    },
  };
}

// 共享的是各升级阶段剩下的材料或总需求。不能再拿本机库存扣一次，也不能从缺口倒推等级。
export function peerFacilities(peer, modules) {
  const sharedLevels = peer.levels && typeof peer.levels === 'object' && !Array.isArray(peer.levels);
  const levelOf = key => {
    if (!sharedLevels) return null;
    if (!Object.hasOwn(peer.levels,key)) return 0;
    const value = peer.levels[key];
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  const levels = Object.create(null);
  const rows = new Map();
  for (const mod of modules) {
    const key = mod.normalizedName;
    const current = levelOf(key);
    const maxLevel = Math.max(0,...mod.levels.map(l => l.level));
    levels[key] = current;
    rows.set(key, { key, mod, current, maxLevel, max: maxLevel > 0 && current >= maxLevel, needs:[] });
  }
  for (const req of Array.isArray(peer.hideout) ? peer.hideout : []) {
    if (typeof req?.itemId !== 'string' || !req.itemId || typeof req.module !== 'string' || !req.module ||
        typeof req.fir !== 'boolean' || !Number.isSafeInteger(req.level) || req.level <= 0 ||
        !Number.isSafeInteger(req.count) || req.count <= 0) continue;
    // 另一端的数据版本可能较新，未收录的设施仍显示其共享原名与材料。
    const key = req.module;
    if (!rows.has(key)) {
      const current = levelOf(key);
      levels[key] = current;
      rows.set(key, { key, current, maxLevel:Infinity, max:false, needs:[] });
    }
    const row = rows.get(key);
    if (row.current == null || req.level > row.current) row.needs.push(req);
  }
  const list = [...rows.values()].filter(r => sharedLevels || r.needs.length);
  for (const row of list) row.needs.sort((a,b) => a.level - b.level);
  return { levels, rows:list };
}
