// 主进程预警和地图共用。截图只记录采样点，短时速度可能刚好是冲刺、搜包或转身。
(function () {
  'use strict';
  // 2026-12 PVE 实测，持续赶路一分钟的净推进速度中位数约 3 m/s。
  // 按体力条下降速度推算，一条体力约跑 120～130 米。距离越远，当前速度的参考价值越低。
  function travelSeconds(meters, speed, profile) {
    if (!Number.isFinite(meters) || meters < 0) return Infinity;
    const sustained = profile?.samples >= 5 && profile.speed >= 1.5 && profile.speed <= 5 ? profile.speed : 3;
    const recent = Number.isFinite(speed) && speed >= 1 && speed <= 10 ? speed : sustained;
    const weight = Math.max(0, 1 - meters / 120);
    return meters / (sustained + (recent - sustained) * weight);
  }

  // 每段至少跑满一分钟，遇到漏帧、停步、折返或换局就断开。单局反复绕图不能代表日常速度。
  function travelProfile(raids) {
    const values = [];
    let games = 0;
    for (const raid of raids) {
      const points = raid.shots;
      const before = values.length;
      let first = 0, length = 0;
      for (let i = 1; i < points.length; i++) {
        const a = points[i-1], b = points[i], dt = (b.at - a.at) / 1000;
        const meters = Math.hypot(b.x - a.x, b.z - a.z);
        if (!(dt >= .2 && dt <= 12 && meters >= dt && meters <= 10 * dt)) {
          first = i; length = 0; continue;
        }
        length += meters;
        const p = points[first], seconds = (b.at - p.at) / 1000;
        if (seconds < 60) continue;
        const net = Math.hypot(b.x - p.x, b.z - p.z);
        if (net >= length * .85 && net / seconds >= 1.5 && net / seconds <= 5) values.push(net / seconds);
        first = i; length = 0;
      }
      if (values.length > before) games++;
    }
    if (games < 2 || values.length < 5) return null;
    values.sort((a,b) => a - b);
    const at = q => values[Math.round((values.length - 1) * q)];
    return { samples: values.length, games, speed: at(.5), slow: at(.2), fast: at(.8) };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { travelSeconds, travelProfile };
  else globalThis.SunMapTravelSeconds = travelSeconds;
})();
