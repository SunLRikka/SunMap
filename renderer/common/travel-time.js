// 主进程预警和地图共用。截图只记录采样点，短时速度可能刚好是冲刺、搜包或转身。
(function () {
  'use strict';
  // 2026-12 PVE 实测，持续赶路一分钟的净推进速度中位数约 3 m/s。
  // 按体力条下降速度推算，一条体力约跑 120～130 米。距离越远，当前速度的参考价值越低。
  function travelSeconds(meters, speed) {
    if (!Number.isFinite(meters) || meters < 0) return Infinity;
    const sustained = 3;
    const recent = Number.isFinite(speed) && speed >= 1 && speed <= 10 ? speed : sustained;
    const weight = Math.max(0, 1 - meters / 120);
    return meters / (sustained + (recent - sustained) * weight);
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { travelSeconds };
  else globalThis.SunMapTravelSeconds = travelSeconds;
})();
