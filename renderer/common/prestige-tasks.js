(function (publish) {
  if (typeof module !== 'undefined' && module.exports) module.exports = publish();
  else globalThis.AquaPrestigeTasks = publish();
})(function () {
  // 档案记录已完成的转数。做完当前这条也要等玩家登记新档位，不能自动提前囤下一转。
  function currentPrestigeTask(task, mode, level = 0) {
    return !task.prestigeStage || (task.prestigeStage === level + 1 &&
      (!task.modes?.length || task.modes.includes(mode)));
  }

  function completedPrestigeIds(tasks, mode, profiles) {
    const level = profiles?.[mode]?.prestigeLevel || 0;
    return new Set(tasks.filter(task => Number.isInteger(task.prestigeStage) &&
      task.prestigeStage > 0 && task.prestigeStage <= level &&
      (!task.modes?.length || task.modes.includes(mode))).map(task => task.id));
  }

  // Progress writes still target the original set. Derived completion is
  // visible to filters and prerequisite graphs without entering the save.
  function withPrestigeDone(stored, derived) {
    const values = function* () {
      yield* stored;
      for (const id of derived()) if (!stored.has(id)) yield id;
    };
    return new class extends Set {
      has(id) { return stored.has(id) || derived().has(id); }
      add(id) { if (!derived().has(id)) stored.add(id); return this; }
      delete(id) { return !derived().has(id) && stored.delete(id); }
      clear() { stored.clear(); }
      get size() {
        let size = stored.size;
        for (const id of derived()) if (!stored.has(id)) size++;
        return size;
      }
      values() { return values(); }
      keys() { return values(); }
      *entries() { for (const id of values()) yield [id, id]; }
      forEach(callback, self) { for (const id of values()) callback.call(self, id, id, this); }
      [Symbol.iterator]() { return values(); }
    }();
  }

  return { completedPrestigeIds, withPrestigeDone, currentPrestigeTask };
});
