// 海关「收视灵药」。以厂房模型的坡面、踏步和栈道为准，y 用游戏定位高度，与任务区同口径。
// ①④ 落在现场安装位置。②③ 只到模型上靠近砖堆和管道的空地，保留未实测标识。
const taskId = '675c15fbf7da9792a4059871';
const goals = [
  { id: '675c1c87caddcfa893af10e9', x: 256.98, y: 14.13, z: -75.38 },
  { id: '676047054c9696a7d071bc08', x: 254.7, y: 2.54, z: -75.2 },
  { id: '6760470877d1b7790af5de11', x: 264.03, y: 7.03, z: -38.9 },
  { id: '6760470b7d65f702a6295820', x: 278.25, y: 2.71, z: -51.58 },
];

const point = (x, y, z, label) => ({ x, y, z, ...(label && { label }) });
const drive = [
  point(275.22, 2.92, -79.62, '厂房大门'),
  point(275.57, 2.94, -77.5),
  point(274.38, 2.95, -74.82),
  point(275.98, 2.95, -68.94),
  point(278.57, 2.97, -56.87, '车道转角'),
];

const ground = [
  ...drive,
  point(275.7, 2.94, -57.76),
  point(273.79, 2.93, -56.88),
  point(270.54, 2.99, -57.5),
];

const slopeEnd = point(257.9, 7.24, -63.47, '中层坡顶');
const middle = [
  ...ground,
  point(267.37, 2.85, -56.98, '一层坡脚'),
  point(262.31, 5.02, -55.71),
  point(259.67, 5.02, -55.15, '坡道转弯'),
  point(259.21, 5.02, -57.3),
  slopeEnd,
  point(261.97, 7.24, -64.33),
  point(262.46, 7.26, -62.43),
  point(264.69, 7.28, -62.83),
  point(265.49, 7.32, -60.38),
  point(268, 7.34, -60.6),
  point(268.45, 7.46, -58.55, '中层岔口'),
];

// 五段楼梯在平面上重叠，每个半层都要有两个不同的拐点。
const topPlatform = point(273.6, 14.13, -57.86, '顶层平台');
const top = [
  ...middle,
  point(269.99, 7.43, -57.09, '楼梯口'),
  point(273.8, 8.69, -57.9),
  point(274.13, 8.69, -56.33),
  point(270.34, 10.09, -55.53, '折返平台'),
  point(270.01, 10.09, -57.09),
  point(273.8, 11.43, -57.9),
  point(274.13, 11.43, -56.33),
  point(270.34, 12.8, -55.53),
  point(270.01, 12.8, -57.09),
  topPlatform,
  point(273.2, 14.13, -59.75),
  point(269.04, 14.1, -59.35),
  point(267.94, 14.13, -60.38),
  point(266.96, 14.13, -65),
  point(264.7, 14.13, -64.52, '转入栈道'),
  point(262.13, 14.13, -76.63),
  point(260.97, 14.11, -76.33),
  point(257.21, 14.13, -75.98, '① 顶层油桶'),
];

const bricks = [
  ...ground,
  point(266.98, 2.95, -74.25),
  point(254.64, 2.95, -71.63),
  point(253.95, 2.95, -74.43, '② 砖堆旁（未实测）'),
];

const pipes = [
  ...middle,
  point(269.42, 7.26, -53.83, '中层连廊'),
  point(270.48, 7.25, -48.19),
  point(271.65, 7.23, -47),
  point(272.34, 7.26, -43.83),
  point(271.86, 7.29, -39.92),
  point(271.49, 7.25, -38.49),
  point(266.85, 7.25, -37.51),
  point(266.58, 7.25, -38.77, '③ 管道旁（未实测）'),
];

const barrels = [
  ...drive,
  point(279.44, 2.92, -54.3),
  point(279.53, 2.71, -51.53, '④ 横桶端面'),
];

const paths = [top, bricks, pipes, barrels];

export function cameraPath(number) {
  return Number.isInteger(number) ? paths[number - 1]?.map(p => ({ ...p })) ?? [] : [];
}

const samePoint = (p, q) => p.x === q.x && p.y === q.y && p.z === q.z;

function cameraStop(p) {
  if (p.taskId !== taskId) return null;
  const i = goals.findIndex(g => g.id === p.objectiveId);
  const path = paths[i];
  if (!path) return null;
  // 未实测的任务中心可能落在堆物内，先把人引到区内可站立的一侧。
  if (samePoint(p, path.at(-1))) return { path, index: path.length - 1 };
  return samePoint(p, goals[i]) ? { path, index: path.length } : null;
}

// 只在已核路线附近接入。用三维线段上的进度区分上下重叠的梯段，避免从半途退回厂门。
function onPath(p) {
  if (p.taskId || p.objectiveId || p.spawnKey || p.exitKey || !Number.isFinite(p.y)) return null;
  let nearest = null, limit = 0.85;
  for (const path of paths) {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
      const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z;
      const t = Math.max(0, Math.min(1, (dx*x + dy*y + dz*z) / (x*x + y*y + z*z)));
      const distance = Math.hypot(dx - x*t, dy - y*t, dz - z*t);
      if (distance < limit) {
        limit = distance;
        nearest = { path, index: i + t };
      }
    }
  }
  return nearest;
}

// 截图高度会随蹲姿变化，按接入点在路线上的位置判断是到达平台，还是还要再走一层。
function section({ path, index }) {
  if (path === bricks || path === barrels || index <= ground.length) return 'ground';
  if (index < middle.indexOf(slopeEnd)) return 'slope';
  if (path === pipes || index <= middle.length) return 'middle';
  return index < top.indexOf(topPlatform) ? 'stairs' : 'top';
}

function passageLabel(a, b, path) {
  const from = section(a), to = section(b);
  const below = from === 'ground' || from === 'slope';
  const above = from === 'top' || from === 'stairs';
  if (to === 'top' && below) return '沿斜坡到中层，再上折返楼梯';
  if (to === 'top' && from !== 'top') return '沿折返楼梯上顶层';
  if (to === 'stairs' && above) return '沿折返楼梯下到平台';
  if (to === 'stairs') return below ? '上斜坡到中层，再上楼梯到平台' : '沿折返楼梯上到平台';
  if (to === 'middle' && above) return '沿折返楼梯下到中层';
  if (to === 'middle' && below) return path === pipes ? '上斜坡走中层连廊' : '沿斜坡上到中层';
  if (to === 'slope') return above ? '下楼梯到中层，再下斜坡' : below ? '沿斜坡上行' : '沿斜坡下行';
  if (to === 'ground' && above) return '下楼梯到中层，再下斜坡';
  if (to === 'ground' && from !== 'ground') return '沿斜坡返回一层';
  if (path === pipes) return '走中层连廊';
  if (path === bricks) return '沿一层通道到砖堆';
  if (path === barrels) return '到红门旁横桶端面';
  return to === 'top' ? '沿顶层栈道前进' : '沿厂房通道返回';
}

export function customsCameraPassage(from, to) {
  const start = cameraStop(from), end = cameraStop(to);
  if (!start && !end) return null;
  const a = start || onPath(from), b = end || onPath(to);
  if (!a || !b || (start && end && a.path === b.path)) return null;
  // 四条路线按同一组节点分叉。两机位间只走到最近的公共岔口，反向时逐个倒序过平台。
  let fork = 0;
  while (a.path[fork + 1] && a.path[fork + 1] === b.path[fork + 1]) fork++;
  const turn = Math.min(fork, a.index, b.index);
  const via = [];
  for (let i = Math.ceil(a.index) - 1; i > turn; i--) via.push(a.path[i]);
  if (turn < a.index && turn < b.index) via.push(a.path[turn]);
  for (let i = Math.floor(turn) + 1; i < b.index; i++) via.push(b.path[i]);
  if (!via.length) return null;
  const note = end?.path === pipes ? '（③ 未实测）' : end?.path === bricks ? '（② 未实测）' : '';
  return { source: 'customs-camera', label: passageLabel(a, b, end?.path) + note,
    via: via.map(({ x, y, z }) => ({ x, y, z })) };
}
