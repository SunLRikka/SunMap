'use strict';

function createManualBackpack({ getContext, snapshot, eligible, capture, analyze, publish, notice, log }) {
  let active = false;
  async function trigger() {
    if (active) return true;
    const context = getContext();
    if (!context) return false;
    active = true;
    let accepted = false;
    const report = reason => {
      log(`M 键估值无结果 · ${reason}`);
      if (eligible(context)) notice('未识别到可估值物品');
    };
    try {
      const { foreground, reserved } = await snapshot();
      if (!foreground || reserved || !eligible(context)) return false;
      accepted = true;
      const bytes = await capture(context);
      if (!eligible(context)) return true;
      if (!bytes?.length) {
        report('未采集到游戏画面');
        return true;
      }
      const result = await analyze(bytes, context);
      if (!eligible(context)) return true;
      if (!result?.payload?.rows?.length) {
        report(result?.reason || '未检测到物品格子');
        return true;
      }
      publish(result);
      log(`M 键估值已交付 · ${result.payload.rows.length} 项`);
    } catch (error) {
      if (accepted) report(error.message);
    } finally {
      active = false;
    }
    return accepted;
  }
  return { trigger, active: () => active };
}

module.exports = { createManualBackpack };
