import { PASS_GROUPS } from './pass-documents.js';

export const answers = { seen: '看见了', taken: '已拿', absent: '没看见' };
const kinds = ['door','lock','holiday','quest','container', 'reference', 'document', ...PASS_GROUPS];
const format = 'sunmap-points-v1';
const maxPoints = 2000;
const fields = ['mapId','kind','finding','source','x','y','z'];
const exact = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) &&
  Object.keys(v).length === keys.length && keys.every(k=>Object.hasOwn(v,k));
const locationKey = p => [p.mapId,p.kind,p.source,p.x,p.y,p.z].join('/');
const evidenceKey = p => locationKey(p) + '/' + p.finding;
const unique = points => [...new Map(points.map(p=>[evidenceKey(p),p])).values()]
  .sort((a,b)=>evidenceKey(a).localeCompare(evidenceKey(b),'en'));

// 单点与批次只从相同的白名单重建。坐标按十分之一米输出，不能展开游戏记录。
export function feedbackPoint(mapId, kind, point, finding, unlisted = false) {
  if (typeof mapId !== 'string' || !/^(?:[a-f\d]{24}|halloween-(?:factory|laboratory))$/.test(mapId) ||
      !kinds.includes(kind) || !point || ![point.x,point.y,point.z].every(Number.isFinite) ||
      typeof finding !== 'string' || !Object.hasOwn(answers, finding) ||
      (unlisted ? finding === 'absent' || !['document', 'container'].includes(kind) : kind === 'document')) return null;
  return {
    mapId, kind, finding, source: unlisted ? 'player-position' : 'map-point',
    x: +point.x.toFixed(1), y: +point.y.toFixed(1), z: +point.z.toFixed(1),
  };
}

export function pointValidator(details) {
  const index = new Map();
  return p => {
    if (!exact(p, fields)) return null;
    const detail = details.get(p.mapId);
    const safe = feedbackPoint(p.mapId, p.kind, p, p.finding, p.source === 'player-position');
    if (!detail || !safe || fields.some(k=>safe[k] !== p[k])) return null;
    if (safe.source === 'player-position') {
      const [[a,b],[c,d]] = detail.bounds;
      return (a-p.x)*(c-p.x)<=0 && (b-p.z)*(d-p.z)<=0 && Math.abs(p.y)<=300 ? safe : null;
    }
    // 不允许把任意站位包装成正式点。按地图懒建索引，避免每次打开回顾都遍历全量容器。
    if (!index.has(detail.id)) {
      const keys = new Set();
      const add = (kind, point) => {
        const candidate = feedbackPoint(detail.id, kind, point, 'seen');
        if (candidate) keys.add(locationKey(candidate));
      };
      for (const d of detail.freeDoors || []) add('door',d);
      for (const d of detail.locks || []) add('lock',d.position);
      for (const d of detail.fieldNotes || []) if (d.kind==='holiday') add('holiday',d.position);
      for (const d of detail.reviewTasks || []) add('quest',d.point);
      for (const d of detail.passDocuments || []) add('season2:'+d.type, d);
      for (const d of detail.passReferences || []) add('reference', d);
      for (const d of detail.lootContainers || []) add('container', d.position);
      index.set(detail.id, keys);
    }
    return index.get(detail.id).has(locationKey(safe)) ? safe : null;
  };
}

function checked(points, validate) {
  if (!Array.isArray(points) || !points.length || points.length>maxPoints) throw Error('数量无效');
  const result = points.map(validate);
  if (result.some(p=>!p)) throw Error('有无效点');
  return unique(result);
}

export function encodePoints(points, validate) {
  return JSON.stringify({ format, points:checked(points,validate) });
}

export function mergePoints(previous, text, validate) {
  if (typeof text !== 'string' || text.length>512*1024) throw Error('文本过大');
  const batch = JSON.parse(text);
  const incoming = exact(batch, ['format','points']) && batch.format===format ? batch.points : [batch];
  const merged = unique([...previous,...checked(incoming,validate)]);
  if (merged.length>maxPoints) throw Error('合并后超过上限');
  return merged;
}

// 朋友转发或重复粘贴不增加证据权重，也不会成为本人的可分享记录。
export function evidenceSummary(own, imported) {
  const local = unique(own);
  const groups = new Map();
  for (const p of [...local,...imported]) {
    const key = locationKey(p);
    if (!groups.has(key)) groups.set(key, { point:p, findings:new Set(), confirmed:false });
    groups.get(key).findings.add(p.finding);
  }
  for (const p of local) if (p.source==='map-point' && p.finding!=='absent') groups.get(locationKey(p)).confirmed=true;
  const rows = [...groups.values()].map(({point,findings,confirmed})=>{
    const conflict = findings.has('absent') && findings.size>1;
    return { point, findings:[...findings].sort(), status: conflict ? '冲突' : confirmed ? '本机已确认' : '待核实' };
  });
  return { local, rows };
}

export function downloadPoints(text) {
  const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'SunMap-points.json';
    link.click();
  } finally { setTimeout(()=>URL.revokeObjectURL(url), 1000); }
}
