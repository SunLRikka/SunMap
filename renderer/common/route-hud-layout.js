// 游戏客户区和预览画布共用的 1080p 参考布局。位置表示卡片中心占可见区域的百分比。
function routeHudLayout(cfg = {}, width = 1920, height = 1080) {
  const clamp = (v,min,max) => Math.max(min, Math.min(max,v));
  const value = (k,fallback,a,b) => Number.isFinite(cfg[k]) ? clamp(cfg[k],a,b) : fallback;
  const x = value('routeHudX',50,0,100);
  const y = value('routeHudY',50,0,100);
  const percent = value('routeHudScale',100,60,200);
  const scale = Math.min(height / 1080 * percent / 100, width / 460, height / 72);
  const w = Math.floor(460 * scale), h = Math.floor(72 * scale);
  return { x: Math.round(clamp(width*x/100 - w/2, 0, width-w)), y: Math.round(clamp(height*y/100 - h/2,0,height-h)),
    width:w, height:h, scale, percent };
}

if (typeof module !== 'undefined') module.exports = { routeHudLayout };
else globalThis.SunMapRouteHudLayout = routeHudLayout;
