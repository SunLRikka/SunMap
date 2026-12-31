import { currentFloor, compactFloor } from './floor-names.js';
import * as travel from './travel-time.js';
const travelSeconds = globalThis.SunMapTravelSeconds || travel.default.travelSeconds;

// 同一定位会被配置、房间和路线广播重复投递，不能算作静止样本。
export function speedSampler() {
  let prev, speed;
  return ({ mapId, position: p, positionAt: at }) => {
    if (!p || !Number.isFinite(at)) { prev = speed = null; return null; }
    if (prev?.mapId === mapId && prev.at === at) return speed;
    const dt = prev && (at - prev.at) / 1000;
    const v = prev && Math.hypot(p.x - prev.x, p.z - prev.z) / dt;
    speed = prev?.mapId !== mapId || !(dt > 0 && dt <= 30 && v <= 15) ? null
      : speed == null || v === 0 ? v : speed * .6 + v * .4;
    prev = { mapId, at, x: p.x, z: p.z };
    return speed;
  };
}

const clock = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
export function travelText(speed, meters, profile, compact = false) {
  const seconds = travelSeconds(meters, speed, profile);
  const eta = Number.isFinite(seconds) ? clock(Math.ceil(seconds)) : '--';
  const personalized = profile?.samples >= 5 && Number.isFinite(seconds);
  const bound = v => clock(Math.ceil(travelSeconds(meters, speed, { ...profile, speed:v })));
  const low = personalized ? bound(profile.fast) : eta, high = personalized ? bound(profile.slow) : eta;
  const duration = low === high ? eta : low + '–' + high;
  const pace = (speed == null ? '--' : speed.toFixed(1)) + 'm/s';
  if (compact) return [speed != null && pace, eta !== '--' && '约' + duration].filter(Boolean).join(' · ');
  return pace + (personalized ? ' · 个人 ETA ' : ' · ETA ') + duration;
}

// 仅压缩屏显。保留开头的队号、动作和结尾的房号、点位、开门人，完整文本仍用于悬停与路线同步。
export function compactRouteLabel(label, limit = 24) {
  const chars = Array.from(String(label || '').replace(/\s+/g, ' ').trim());
  if (chars.length <= limit) return chars.join('');
  const tail = Math.floor(limit * 0.4);
  return chars.slice(0, limit - 1 - tail).join('') + '…' + chars.slice(-tail).join('');
}

// 队长只同步完整标签，旧客户端还会发「跟①开门」。拆行只影响屏显，不从队号猜任务或钥匙。
export function routeHeading(point, mapName, limit = 30) {
  let text = (point?.label || '').trim();
  const suffix = text.match(/ · (?:跟[^ ]+开门|请队友[^ ]+开门|需[^ ]+)$/u)?.[0] || '';
  if (suffix) text = text.slice(0, -suffix.length);
  const marks = text.match(/^(?:〔[^〕 ]+〕|(?:[①-⑳]|\[\d+\])+) /u)?.[0] || '';
  text = text.slice(marks.length);
  const key = text.match(/^(搜钥匙|去开门) · (.+)$/u);
  if (key) text = key[1];
  if (mapName && text.startsWith('在' + mapName)) {
    const action = text.slice(mapName.length + 1).trim().replace(/^(?:的|上(?=找到)|[，,])\s*/, '');
    if (action && !/^(?:、|或|和)/.test(action)) text = action;
  }
  const tail = suffix.replace(/^ · 跟/, ' · 请队友');
  const title = marks + compactRouteLabel(text, Math.max(14, limit - [...marks, ...tail].length)) + tail;
  const name = key?.[2] || point?.keyName || point?.taskName || '';
  return { title, name: name && !text.includes(name) ? name : '' };
}

export function hideScreenshotImport(config, shots) {
  return !config.alwaysShowImport && shots?.status === 'ok' && !!shots.path &&
    config.positionedShotDir === shots.path;
}

export function localPlace(detail, p) {
  if (!p || !Number.isFinite(p.y)) return '';
  for (const list of [detail.roomLabels, detail.labels]) {
    let closest = '', best = Infinity;
    for (const item of list || []) {
      const room = !Array.isArray(item.position);
      const { x, y, z } = room ? item.position : { x: item.position[0], z: item.position[1] };
      if (room && Math.abs(p.y - y) > 1.8 || p.y < item.bottom || p.y > item.top) continue;
      const dist = Math.hypot(p.x - x, p.z - z, room ? p.y - y : 0);
      if (dist < best && dist < (room ? 6 : 28)) {
        best = dist;
        closest = room ? item.name + '室' : item.text;
      }
    }
    if (closest) return closest;
  }
  return '';
}

export function floorTravel(detail, p, next) {
  const here = currentFloor(detail, p);
  const there = compactFloor(next?.floor) || (Number.isFinite(next?.point?.y) && currentFloor(detail, next.point));
  return there && there !== here ? '当前' + here + ' → 目标' + there : here;
}
