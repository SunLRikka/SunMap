export function clippedMiddle(a, b, width, height) {
  let lo = 0, hi = 1;
  for (const [key, limit] of [['x', width], ['y', height]]) {
    const d = b[key] - a[key];
    if (!d) {
      if (a[key] < 0 || a[key] > limit) return null;
      continue;
    }
    const t = -a[key] / d, u = (limit - a[key]) / d;
    lo = Math.max(lo, Math.min(t, u));
    hi = Math.min(hi, Math.max(t, u));
    if (lo > hi) return null;
  }
  const t = (lo + hi) / 2;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export function distances(points) {
  let segment = 0, total = 0;
  for (let i = 1; i < points.length; i++) {
    segment = Math.hypot(points[i].x - points[i-1].x, points[i].z - points[i-1].z);
    total += segment;
  }
  return { segment, total };
}
