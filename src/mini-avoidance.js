'use strict';

// 指针、按键计时和用户主动操作相互独立，避免定时结束覆盖仍显示的指针。
function createMiniAvoidance() {
  let last = -Infinity, until = 0, manualUntil = 0;
  return {
    press(now) {
      const double = now - last <= 450;
      until = Math.max(until, now + (double ? 8000 : 5000));
      last = double ? -Infinity : now;
    },
    exempt(now) { manualUntil = now + 5000; },
    mode({ enabled, managed, foreground, locked, dragging, style, now }) {
      if (!enabled || foreground !== true) {
        until = 0;
        last = -Infinity;
        // 2027-01-02：切出游戏时不能因指针避让结束而把自动雷达亮在桌面上。
        // 前台尚未确认时也先隐藏，切回后直接按当前指针状态重新判定。
        if (managed && foreground !== true) {
          manualUntil = 0;
          return 'background';
        }
        return null;
      }
      if (dragging || now < manualUntil || (locked !== false && now >= until)) return null;
      return style === 'fade' ? 'fade' : 'hide';
    },
  };
}

module.exports = { createMiniAvoidance };
