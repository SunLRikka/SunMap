import { floorAtPoint, floorLabel, buildingAt } from './floor-names.js';
import { isRoutePoint } from './route-planner-contract.js';

const ARRIVAL_METERS = 7;
const ARRIVAL_HEIGHT = 3;
const BASE_FLOOR = '__base__';

export function routeFloorKey(detail, point) {
  const layers = detail?.layers || [];
  const { floor, y, x, z } = point;
  if (floor) {
    if (floor === BASE_FLOOR || floor === detail?.svgLayer) return BASE_FLOOR;
    const layer = layers.find(layer => [layer.name, layer.svgLayer, floorLabel(layer.name)].includes(floor));
    if (layer) return layer.svgLayer === detail?.svgLayer ? BASE_FLOOR : layer.svgLayer || layer.name;
  }
  if (!Number.isFinite(y)) return null;
  const layer = floorAtPoint(layers, x, z, y);
  return layer && layer.svgLayer !== detail?.svgLayer ? layer.svgLayer || layer.name : BASE_FLOOR;
}

function describeFloor(detail, point, targetFloor, heightDelta) {
  if (targetFloor != null && (targetFloor !== BASE_FLOOR || detail?.layers?.length)) {
    const layer = detail?.layers?.find(layer => layer.svgLayer === targetFloor || layer.name === targetFloor);
    return floorLabel(targetFloor === BASE_FLOOR ? detail?.svgLayer || '地面层' : layer?.name || targetFloor);
  }
  if (!Number.isFinite(point.y) || !(Math.abs(heightDelta) > ARRIVAL_HEIGHT)) return '';
  return `${heightDelta > 0 ? '上' : '下'}${Math.round(Math.abs(heightDelta))} 米`;
}

export function radarZoomMultiplier({ enabled, defaultZoom, indoorZoom, detail, position, next, nearbyPoints = [] } = {}) {
  if (enabled !== true || !isRoutePoint(position)) return null;
  const valid = (value, fallback) => {
    const parsed = value === '' || value == null ? NaN : Number(value);
    return Number.isFinite(parsed) ? Math.min(4, Math.max(0.5, parsed)) : fallback;
  };
  const floor = routeFloorKey(detail, position);
  const building = buildingAt(detail, position);
  if (!building && detail?.layers?.some(l => l.extents?.some(e => e.bounds?.length)) &&
      (!floor || floor === BASE_FLOOR)) return valid(defaultZoom, 1);
  const indoor = Math.min(2, valid(indoorZoom, 1.65));
  // 勾选任务也可触发特写，不要求先规划路线。没有楼界的室内地图限同层近点。
  const tracked = next?.point && !next.exit ? [next.point, ...nearbyPoints] : nearbyPoints;
  if (tracked.some(point => {
    if (!isRoutePoint(point)) return false;
    if (building) return buildingAt(detail, point) === building;
    return ['factory', 'the-lab', 'icebreaker'].includes(detail?.key) &&
      routeFloorKey(detail, point) === floor && Math.hypot(point.x - position.x, point.z - position.z) <= 10;
  })) return Math.min(2.5, indoor * 1.25);
  const closeToTarget = next?.meters <= 22 && (!next.vertical || next.meters <= 8);
  const closeSpots = new Set();
  for (const point of nearbyPoints) {
    if (!isRoutePoint(point) || Math.hypot(point.x - position.x, point.z - position.z) > 24) continue;
    const pointFloor = routeFloorKey(detail, point);
    if (floor != null && pointFloor != null && floor !== pointFloor) continue;
    closeSpots.add(JSON.stringify([point.x, point.z, point.y]));
    if (closeSpots.size >= 2) break;
  }
  return building || (floor != null && floor !== BASE_FLOOR) || closeToTarget || closeSpots.size >= 2
    ? indoor : valid(defaultZoom, 1);
}

export function createRadarRouteTracker({ manual = false } = {}) {
  let key = null;
  let index = 0;
  return {
    update({ mapId, route, position, detail }) {
      const active = mapId && mapId === route?.mapId && Array.isArray(route.points)
        && route.points.length && route.points.every(isRoutePoint);
      const nextKey = active ? JSON.stringify([mapId, route.points]) : null;
      if (key !== nextKey) {
        key = nextKey;
        index = 0;
      }
      if (!active || !isRoutePoint(position)) return null;
      const playerFloor = routeFloorKey(detail, position);
      if (manual) index = 1;
      while (index < route.points.length) {
        const point = route.points[index];
        const meters = Math.hypot(point.x - position.x, point.z - position.z);
        const heightDelta = Number.isFinite(point.y) && Number.isFinite(position.y) ? point.y - position.y : null;
        const targetFloor = routeFloorKey(detail, point);
        const differentFloor = playerFloor != null && targetFloor != null && playerFloor !== targetFloor;
        if (!manual && meters <= ARRIVAL_METERS && !differentFloor && (heightDelta == null || Math.abs(heightDelta) <= ARRIVAL_HEIGHT)) {
          index++;
          continue;
        }
        return { index, point, meters, floor: describeFloor(detail, point, targetFloor, heightDelta),
          vertical: heightDelta != null && Math.abs(heightDelta) > ARRIVAL_HEIGHT ? Math.sign(heightDelta) : 0 };
      }
      return null;
    },
  };
}

export function radarScreenPoint(point, proj, viewport, width, height) {
  const p = proj.project(point.x, point.z);
  const dx = (p.x - viewport.cx) * viewport.scale;
  const dy = (p.y - viewport.cy) * viewport.scale;
  const cos = Math.cos(viewport.rot), sin = Math.sin(viewport.rot);
  return { x: width / 2 + dx * cos - dy * sin, y: height / 2 + dx * sin + dy * cos };
}

// 主地图与雷达同源。只传首段世界坐标，雷达晚开时补发，避免另开 worker 重算地形。
const pathChannel = 'sunmap-radar-path';
function legKey(mapId, points) {
  return JSON.stringify([mapId, ...points.slice(0, 2).map(p => [p.x, p.z, p.y])]);
}

export function publishRadarPaths() {
  if (!globalThis.window?.BroadcastChannel) return;
  const channel = new window.BroadcastChannel(pathChannel);
  let latest;
  channel.onmessage = ({ data }) => {
    if (data === 'read' && latest) channel.postMessage(latest);
  };
  return (mapId, points, path, uncertain) => {
    const message = { key: legKey(mapId, points), uncertain, path: path?.map(({ x, z }) => ({ x, z })) };
    const passage = points[1]?.passage;
    if (passage) message.guide = { label:passage.label, point:passage.via[0] };
    latest = path ? message : null;
    channel.postMessage(message);
  };
}

export function listenRadarPaths(update) {
  if (!globalThis.window?.BroadcastChannel) return;
  const channel = new window.BroadcastChannel(pathChannel);
  channel.onmessage = ({ data }) => { if (data?.key) update(data); };
  channel.postMessage('read');
}

export function activeRadarPath(state, message) {
  const route = state?.localRoute;
  if (!route || state.config?.miniRouteTerrain === false || state.config?.routeDisplayMode === 'direction' ||
      route.mapId !== state.mapId || !message?.path?.length || message.key !== legKey(route.mapId, route.points)) return null;
  const start = route.points[0], p = state.position;
  if (p && (Math.hypot(p.x-start.x,p.z-start.z) > 3 || Math.abs(p.y-start.y) > 3)) return null;
  return message;
}

// 取折线第一次越出雷达的交点，箭头沿该段朝外。直接把终点钳到边缘会让折线穿墙。
export function radarLine(from, points, width, height, square) {
  const line = [from];
  let edge;
  for (const p of points) {
    edge = radarEdge(p, width, height, square);
    if (edge.offscreen) {
      const prev = line.at(-1);
      if (!radarEdge(prev, width, height, square).offscreen) {
        const dx = p.x - prev.x, dy = p.y - prev.y;
        const at = t => ({ x: prev.x + dx * t, y: prev.y + dy * t });
        let lo = 0, hi = 1;
        for (let i = 0; i < 16; i++) {
          const mid = (lo + hi) / 2;
          if (radarEdge(at(mid), width, height, square).offscreen) hi = mid;
          else lo = mid;
        }
        edge = { ...at(lo), heading: Math.atan2(dy, dx) * 180 / Math.PI, offscreen: true };
      }
      line.push(edge);
      break;
    }
    line.push(p);
  }
  // 净空只作用于箭头脚下，不能把近处拐弯抹成直线。
  const gap = 16;
  let i = 1;
  while (i < line.length && Math.hypot(line[i].x - from.x, line[i].y - from.y) < gap) i++;
  const visible = line.slice(i);
  if (visible.length) {
    const a = line[i - 1], b = line[i];
    const dx = b.x - a.x, dy = b.y - a.y;
    const dot = (a.x - from.x) * dx + (a.y - from.y) * dy;
    const d = dx * dx + dy * dy;
    const inside = gap * gap - (a.x - from.x) ** 2 - (a.y - from.y) ** 2;
    const t = (Math.sqrt(dot * dot + d * inside) - dot) / d;
    visible.unshift({ x: a.x + dx * t, y: a.y + dy * t });
  }
  return { edge, points: visible.map(p => p.x + ',' + p.y).join(' ') };
}

// Clamp along the center-to-target ray so the arrow and target share a bearing.
export function radarEdge(target, width, height, square, margin = 14) {
  const cx = width / 2, cy = height / 2;
  const dx = target.x - cx, dy = target.y - cy;
  const halfW = Math.max(1, cx - margin), halfH = Math.max(1, cy - margin);
  const ratio = square
    ? Math.max(Math.abs(dx) / halfW, Math.abs(dy) / halfH)
    : Math.hypot(dx, dy) / Math.min(halfW, halfH);
  const factor = Math.max(1, ratio);
  return {
    x: cx + dx / factor,
    y: cy + dy / factor,
    offscreen: ratio > 1,
    heading: Math.atan2(dy, dx) * 180 / Math.PI,
  };
}

/** Serialize map loads and coalesce their pending updates to the latest complete state. */
export function createRadarStateReceiver(apply, onError) {
  let pending = null;
  let running = false;
  let config;
  return async state => {
    if (!state) return;
    if (state.config !== undefined) config = state.config;
    pending = state.config === undefined ? { ...state, config } : state;
    if (running) return;
    running = true;
    try {
      while (pending) {
        const next = pending;
        pending = null;
        try {
          await apply(next, () => pending != null);
        } catch (error) {
          onError(error);
        }
      }
    } finally {
      running = false;
    }
  };
}
