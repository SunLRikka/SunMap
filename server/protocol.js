'use strict';

/**
 * 房间服务端的协议层：纯函数，不碰网络、不碰磁盘 —— 只做"校验 + 归一化"，便于单测。
 *
 * 设计原则（服务端要"非常非常轻量"）：
 *   - 文本帧 JSON，字段名故意取短（x/z/hdg），位置消息带宽就是这么省下来的；
 *   - 服务端不认识"任务/赛季文件"这些客户端概念，只转发"位置"和"标注"两样；
 *   - 一切来自客户端的输入都当成不可信：数值必须 finite、字符串必须限长、笔数有点数上限。
 *
 * 客户端 → 服务端：hello / map / pos / anno / newraid / ping
 * 服务端 → 客户端：welcome / peer-join / peer-left / peer-map / peer-pos / peer-reset / anno / pong / err
 */
const crypto = require('crypto');

const PROTO = 2; // 协议大版本：不一致直接拒（客户端会提示"服务端版本不匹配"）

/**
 * 服务端能力清单（写在 welcome 里）。
 * 客户端只会用两端都声明过的能力，所以**加能力不用动 PROTO**：
 * 新客户端连老服务端 = 该功能静默关闭，老客户端连新服务端 = 忽略不认识的字段。
 * quests = 允许客户端共享"我勾选的任务"（整份任务 id 列表，服务端只做校验与转发）。
 */
const CAPS = ['quests', 'raid-context', 'callouts', 'quest-plan', 'quest-locations', 'quest-assist', 'carry-request', 'route-leader', 'hideout-needs', 'hideout-levels', 'room-leader', 'share-status', 'member-mark', 'leader-request', 'quest-edit', 'personal-route', 'room-team'];
// 申请人身份来自连接。队长同意走原 transfer；仅在线的小队成员可在 welcome/room-route 看到申请。
const LEADER_OPS = Object.freeze(['request', 'cancel', 'decline']);
function leadershipState(frame) {
  const requests = Array.isArray(frame?.leaderRequests) ? frame.leaderRequests : [];
  return {
    leaderRequests:[...new Set(requests.filter(id => typeof id === 'string' && ID_RE.test(id)))].slice(0, 256),
    squadName:typeof frame?.squadName === 'string' ? frame.squadName.slice(0,32) : '',
    defaultLeaderId:typeof frame?.defaultLeaderId === 'string' && ID_RE.test(frame.defaultLeaderId) ? frame.defaultLeaderId : null,
  };
}
const CALLOUT_MAX = 48;
const CALLOUT_NAME_MAX = 32;
const CALLOUT_COORD_MAX = 100000;

const LIMITS = {
  NICK_MAX: 16,
  MAP_ID_MAX: 64,
  ANNO_ID_MAX: 40,
  TRAIL_MAX: 200,        // 一次位置消息最多带多少个轨迹点（客户端本地留 200 个）
  PTS_MAX: 3000,         // 单笔标注最多多少个点（和客户端 src/annotations.js 保持一致）
  STROKES_PER_MAP: 400,  // 每张图最多多少笔（同上）
  ROOM_ANNOS_MAX: 2000,  // 单个房间所有图加起来最多多少笔
  EXTRACTS_MAX: 64,     // 单图远少于 64 个，限制上下文帧体积
  QUESTS_MAX: 200,       // 一个人最多共享多少个勾选任务（和客户端 src/room-client.js 一致）
  FRAME_MAX: 64 * 1024,  // 单帧上限：超了直接断开（客户端正常一帧最多几 KB）
};

const KINDS = new Set(['pen', 'path', 'line', 'arrow', 'ellipse', 'rect']);
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const ROOM_KEY_RE = /^[0-9a-f]{16,64}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const MAP_RE = /^[A-Za-z0-9_-]{1,64}$/;
// 任务 id：比通用 id 稍严（数据源是 hex，但允许 - 与 _ 便于以后换源）
const QUEST_ID_RE = /^[A-Za-z0-9_-]{6,40}$/;

// ---------------------------------------------------------------------------
// 房间号
// ---------------------------------------------------------------------------
/** 和 src/room-key.js 必须完全一致（交叉校验见 server/test/protocol.test.js） */
function roomKey(roomId, pass = '') {
  const id = String(roomId == null ? '' : roomId).trim();
  if (!id) return '';
  return crypto
    .createHash('sha256')
    .update(id + '\u0000' + String(pass == null ? '' : pass), 'utf8')
    .digest('hex')
    .slice(0, 32);
}

function normRoomKey(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return ROOM_KEY_RE.test(s) ? s : null;
}

// ---------------------------------------------------------------------------
// 基础归一化
// ---------------------------------------------------------------------------
/** 昵称：去掉控制字符与首尾空白，按"码点"截断（别把 emoji 劈成半个） */
function normNick(v) {
  let s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  const cps = Array.from(s);
  if (cps.length > LIMITS.NICK_MAX) s = cps.slice(0, LIMITS.NICK_MAX).join('');
  return s || '玩家';
}

// 队名就是房间内的分队 ID。非法输入不能截短合并到另一队，也不能被当作主动退回默认队。
function normTeamName(value) {
  if (value === null) return null;
  if (typeof value !== 'string') return undefined;
  const name = value.trim();
  if (name === '默认队') return null;
  return /^[\p{Script=Han}A-Za-z0-9 _-]{1,16}$/u.test(name) ? name : undefined;
}

// 单独发送，每个成员一帧，不把整队升级需求堆入 welcome 或位置广播。
function sanitizeHideoutNeeds(data) {
  if (!['regular','pve','pvps'].includes(data?.mode) || !Array.isArray(data.rows) ||
      data.rows.length > 512) return null;
  // 空缺口也能共享满级设施。旧客户端没有 levels，仍须至少有一条材料。
  let levels;
  if (Object.hasOwn(data,'levels')) {
    if (!data.levels || typeof data.levels !== 'object' || Array.isArray(data.levels)) return null;
    const pairs = Object.entries(data.levels);
    if (pairs.length > 64 || pairs.some(([k,v]) => !/^[a-z][a-z0-9-]{0,47}$/.test(k) ||
        k === 'constructor' || k === 'prototype' || !Number.isInteger(v) || v < 0 || v > 100)) return null;
    levels = Object.fromEntries(pairs);
  }
  if (!levels && !data.rows.length) return null;
  const rows = [];
  for (const row of data.rows) {
    if (!Array.isArray(row) || row.length !== 6) return null;
    const [id, module, level, count, fir, known] = row;
    if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id) || typeof module !== 'string' ||
        !/^[a-z0-9-]{1,48}$/.test(module) || !Number.isInteger(level) || level < 1 || level > 100 ||
        !Number.isInteger(count) || count < 1 || count > 100000000 || typeof fir !== 'boolean' || typeof known !== 'boolean') return null;
    rows.push([id, module, level, count, fir, known]);
  }
  return {mode:data.mode,rows,...(levels && {levels})};
}

function normalizeLocalRoute(route, mapId) {
  if (!route || !normMap(mapId) || route.mapId !== mapId || !Array.isArray(route.points)
      || route.points.length < 2 || route.points.length > 128) return null;
  const points = [];
  const worldCoordinate = value => Number.isFinite(value) && Math.abs(value) <= 100_000;
  for (const point of route.points) {
    if (!point || !worldCoordinate(point.x) || !worldCoordinate(point.z)) return null;
    points.push({ x: point.x, z: point.z,
      ...(worldCoordinate(point.y) ? { y: point.y } : {}),
      ...((typeof point.floor === 'string' && point.floor.length <= 24) || Number.isInteger(point.floor) ? { floor: point.floor } : {}),
      ...(typeof point.label === 'string' ? { label: point.label.slice(0, 120) } : {}),
    });
  }
  return { mapId, points, ...(route.fixedExit === true ? { fixedExit: true } : {}),
    ...(route.faction === 'scav' ? { faction: 'scav' } : {}) };
}

function normMap(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return MAP_RE.test(s) ? s : null;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const round2 = (n) => Math.round(n * 100) / 100;

function clampWidth(v) {
  const n = num(v);
  if (n === null) return 4;
  return Math.max(1, Math.min(20, Math.round(n)));
}

function sanitizePoint(p) {
  if (!p || typeof p !== 'object') return null;
  const x = num(p.x);
  const z = num(p.z);
  if (x === null || z === null) return null;
  return { x: round2(x), z: round2(z) };
}

// ---------------------------------------------------------------------------
// 帧
// ---------------------------------------------------------------------------
/** 解析一帧文本：返回 {ok:true,data} 或 {ok:false,code} */
function parseFrame(raw, maxBytes = LIMITS.FRAME_MAX) {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8');
  if (buf.length > maxBytes) return { ok: false, code: 'too-large' };
  let data;
  try {
    data = JSON.parse(buf.toString('utf8'));
  } catch {
    return { ok: false, code: 'bad-json' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, code: 'bad-json' };
  if (typeof data.t !== 'string' || data.t.length > 24) return { ok: false, code: 'bad-json' };
  return { ok: true, data };
}

// ---------------------------------------------------------------------------
// 位置
// ---------------------------------------------------------------------------
/**
 * 归一化一条定位：{map,x,z,y,hdg,ts,trail?}
 * 坐标体系与客户端一致（世界坐标，y 是高度，hdg 是朝向角度）。
 * 位置一定带地图 id —— 顺手就同步了"我在哪张图"，不用再多一条消息。
 */
// undefined = 非法或缺席，不更新。null = 主动清除，[] = 已知无可用撤离点。
function sanitizeRaidContext(msg) {
  const patch = {};
  if (msg.extracts === null) {
    patch.extracts = null;
  } else if (Array.isArray(msg.extracts) && msg.extracts.length <= LIMITS.EXTRACTS_MAX
      && msg.extracts.every(id => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(id))) {
    patch.extracts = [...new Set(msg.extracts)].sort();
  }
  if (msg.memberColor === null) {
    patch.memberColor = null;
  } else if (typeof msg.memberColor === 'string' && /^#[0-9a-f]{6}$/i.test(msg.memberColor)) {
    const color = msg.memberColor.toLowerCase();
    if (color !== '#00ff00') patch.memberColor = color;
  }
  if (msg.memberMark === null) patch.memberMark = null;
  else if (typeof msg.memberMark === 'string' && /^[0-9a-zA-Z\p{Script=Han}]$/u.test(msg.memberMark)) {
    patch.memberMark = msg.memberMark.toUpperCase();
  }
  return patch;
}

function sanitizePos(msg, now = Date.now()) {
  if (!msg || typeof msg !== 'object') return null;
  const map = normMap(msg.map);
  if (!map) return null;
  const x = num(msg.x);
  const z = num(msg.z);
  if (x === null || z === null) return null;
  const y = num(msg.y);
  const hdg = num(msg.hdg);
  const ts = num(msg.ts);
  const out = {
    map,
    x: round2(x),
    z: round2(z),
    y: y === null ? 0 : round2(y),
    hdg: hdg === null ? null : round2(hdg),
    ts: ts === null ? now : Math.round(ts),
  };
  if (Array.isArray(msg.trail) && msg.trail.length) {
    const trail = [];
    for (const p of msg.trail.slice(-LIMITS.TRAIL_MAX)) {
      const pt = sanitizePoint(p);
      if (pt) trail.push(pt);
    }
    if (trail.length >= 2) out.trail = trail; // 单点画不出线，不如不发
  }
  return out;
}

// ---------------------------------------------------------------------------
// 标注
// ---------------------------------------------------------------------------
/**
 * 归一化一条标注操作。
 * add 需要完整笔画；del 只需要 map + id（服务端按 owner 判定能不能删）。
 */
function sanitizeAnno(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const op = msg.op === 'add' ? 'add' : msg.op === 'del' ? 'del' : null;
  if (!op) return null;
  const map = normMap(msg.map);
  if (!map) return null;
  const id = typeof msg.id === 'string' && ID_RE.test(msg.id) ? msg.id : null;
  if (!id) return null;
  if (op === 'del') return { op, map, id };
  if (!KINDS.has(msg.kind)) return null;
  const pts = Array.isArray(msg.pts)
    ? msg.pts.map(sanitizePoint).filter(Boolean).slice(0, LIMITS.PTS_MAX)
    : [];
  if (pts.length < 2) return null;
  return {
    op,
    map,
    id,
    kind: msg.kind,
    color: COLOR_RE.test(String(msg.color)) ? String(msg.color).toLowerCase() : '#f87171',
    width: clampWidth(msg.width),
    pts,
  };
}

// ---------------------------------------------------------------------------
// 勾选任务（"我勾选了哪些任务"，整份覆盖）
// ---------------------------------------------------------------------------
/**
 * 归一化一份任务 id 列表：去重、限量、按 id 规则过滤。
 * 任务 id 是 tarkov.dev 的 24 位 hex，但这里只按"通用安全 id"校验（不写死长度，
 * 免得哪天数据源换 id 规则就得改协议）；服务端**不认识任务内容**，只负责转发。
 * @returns {string[]|null} 非法输入返回 null（调用方忽略这一帧）
 */
// Full snapshots keep unchecking and late joins idempotent. Only opaque IDs go on the wire.
// With 200 task IDs the maximum serialized frame stays below FRAME_MAX (64 KiB).
// 与 renderer/common/carry-request.js 同步。编号决定认领归属，重复编号只认第一条。
const CARRY_REQUEST_RE = /^i:request\|(?:task|hideout)\|[a-f0-9]{24}\|([a-f0-9]{12})\|[1-9]\d{0,3}(?:\|fir)?$/;
const CARRY_HELP_RE = /^i:help\|(?:[\w-]{1,48}\|){3}\d+\|[1-9]\d*$/;

function sanitizeCarried(values, teamOnly) {
  if (!Array.isArray(values)) return [];
  const records = new Set(), tokens = new Set();
  for (const value of values) {
    if (typeof value !== 'string' || !/^(?:k|i):[\w|-]{1,180}$/.test(value)) continue;
    if (value === 'i:request' || value.startsWith('i:request|')) {
      const match = CARRY_REQUEST_RE.exec(value);
      if (!match || tokens.has(match[1])) continue;
      tokens.add(match[1]);
    } else if (teamOnly && !CARRY_HELP_RE.test(value)) continue;
    records.add(value);
    if (records.size === 96) break;
  }
  return [...records].sort();
}

function sanitizeQuestPlan(plan, teamOnly = false) {
  if (!plan || typeof plan !== 'object') return null;
  const map = normMap(plan.map);
  const hidden = !teamOnly && Array.isArray(plan.hidden)
    ? [...new Set(plan.hidden.slice(0, 640).filter(id => typeof id === 'string' && /^[\w-]{1,48}$/.test(id)))].sort() : [];
  const carried = map ? sanitizeCarried(plan.carried, teamOnly) : [];
  const locations = map && Array.isArray(plan.locations) ? [...new Set(plan.locations.slice(0, 96).filter(id =>
    typeof id === 'string' && /^(?:(?:story|item):[0-9a-f]{24}|exit:(?:pmc|scav):(?:[0-9a-f]{40}|manual-[a-z0-9-]{1,60})|escape:(?:pmc|scav))$/.test(id)))].sort() : [];
  return hidden.length || carried.length || locations.length ?
    { map, hidden, carried, ...(locations.length ? { locations } : {}) } : null;
}

// 没有共享任务时只透传主动提出的需求和代带认领，不泄露本人的进度与携带清单。
function sharedQuestPlan(ids, raw) {
  // 本局备货包含本机房间标识，不能跟随共享任务或重连补发给其他人。
  if (Array.isArray(raw?.carried)) raw = { ...raw, carried:raw.carried.filter(v => typeof v === 'string' && !v.startsWith('i:prep|')) };
  return sanitizeQuestPlan(raw, !ids.length);
}

function sanitizeQuests(msg) {
  if (!msg || typeof msg !== 'object') return null;
  if (!Array.isArray(msg.ids)) return null;
  const out = [];
  const seen = new Set();
  for (const v of msg.ids) {
    if (out.length >= LIMITS.QUESTS_MAX) break;
    const s = typeof v === 'string' ? v : '';
    if (!QUEST_ID_RE.test(s) || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  // 规范化顺序：同一份集合无论客户端按什么顺序发，服务端存/转发的都是同一个列表
  // （客户端也这么排，于是"内容没变"能直接按字符串比出来）
  out.sort();
  return out;
}

/** 从落盘文件里读回来的笔画也要过一遍（文件可能被手改坏） */
function sanitizeStoredAnno(raw, owner) {
  if (!raw || typeof raw !== 'object' || !KINDS.has(raw.kind)) return null;
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : null;
  if (!id) return null;
  const pts = Array.isArray(raw.pts) ? raw.pts.map(sanitizePoint).filter(Boolean).slice(0, LIMITS.PTS_MAX) : [];
  if (pts.length < 2) return null;
  return {
    id,
    op: 'add',
    kind: raw.kind,
    color: COLOR_RE.test(String(raw.color)) ? String(raw.color).toLowerCase() : '#f87171',
    width: clampWidth(raw.width),
    pts,
    owner: typeof owner === 'string' && ID_RE.test(owner) ? owner : String(raw.owner || ''),
    at: Number.isFinite(Number(raw.at)) ? Number(raw.at) : 0,
  };
}

// 报点使用严格数字类型，以免 null 或空字符串在网络上被转换成原点。
function sanitizeCallout(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const map = normMap(msg.map);
  const id = typeof msg.id === 'string' && ID_RE.test(msg.id) ? msg.id : null;
  if (!map || !id || typeof msg.name !== 'string') return null;
  const name = msg.name.trim().replace(/\s+/gu, ' ');
  if (!name || Array.from(name).length > CALLOUT_NAME_MAX || /[\p{Cc}\p{Cf}]/u.test(msg.name)) return null;
  if (![msg.x, msg.y, msg.z].every(n => Number.isFinite(n) && Math.abs(n) <= CALLOUT_COORD_MAX)) return null;
  if (msg.floor != null && (typeof msg.floor !== 'string' || !/^[A-Za-z0-9_ -]{1,64}$/.test(msg.floor))) return null;
  if (msg.target != null && (typeof msg.target !== 'string' || !ID_RE.test(msg.target))) return null;
  return {
    id, map, name, x: round2(msg.x), y: round2(msg.y), z: round2(msg.z),
    ...(msg.floor ? { floor: msg.floor } : {}),
    ...(msg.target ? { target: msg.target } : {}),
  };
}

function sanitizeCalloutOperation(msg) {
  if (!msg || typeof msg !== 'object') return null;
  if (msg.op === 'set') {
    const callout = sanitizeCallout(msg.callout);
    return callout ? { op: 'set', callout } : null;
  }
  if (msg.op === 'del' && typeof msg.id === 'string' && ID_RE.test(msg.id)) return { op: 'del', id: msg.id };
  return null;
}

// 仅同步两类当前可用性，严禁把本地隐私开关、目录或房间参数透传给其他人。
// 队员只向当前队长授予本次快照的编辑权。服务端不存档，也不接受客户端自报的队长身份。
const LEADER_KEY = 'MCowBQYDK2VwAyEAKTrLCaZUaX5ek1zjWWb6pIqb8UvpFPLo6Z2pFxvEojo=';
const LEADER_ID_DIGEST = 'c5faf69467166597aaf1df2e205ab2521c6a29ab271210166ec84593f1163870';
const GRANT_RE = /^[a-f0-9]{32}$/;
const OBJECTIVE_RE = /^[\w-]{1,48}$/;
function isBoundLeader(id) {
  return typeof id === 'string' && crypto.createHash('sha256').update('sunmap-leader-v1:' + id).digest('hex') === LEADER_ID_DIGEST;
}

function questGrant(raw) {
  if (!raw || typeof raw.token !== 'string' || !GRANT_RE.test(raw.token) ||
      !Array.isArray(raw.rows) || !raw.rows.length || raw.rows.length > LIMITS.QUESTS_MAX) return null;
  const seen = new Set(), rows = [];
  for (const r of raw.rows) {
    if (typeof r?.id !== 'string' || !QUEST_ID_RE.test(r.id) || seen.has(r.id)) return null;
    seen.add(r.id);
    const row = { id:r.id };
    for (const field of ['done','skip','pause']) {
      const a = r[field];
      if (a === undefined) continue;
      if (!Array.isArray(a) || a.length > 128 || !a.every(x => typeof x === 'string' && OBJECTIVE_RE.test(x))) return null;
      if (a.length) row[field] = [...new Set(a)];
    }
    rows.push(row);
  }
  return { token:raw.token, rows };
}

function questEdit(input, grant) {
  if (!grant || input?.token !== grant.token || !grant.rows.some(r => r.id === input.task) ||
      typeof input.target !== 'string' || !ID_RE.test(input.target) ||
      !['skip','resume','pause','complete','reopen'].includes(input.action)) return null;
  const objective = input.objective;
  if (typeof objective !== 'string' || (objective ? !OBJECTIVE_RE.test(objective) : needsLeaderSignature(input))) return null;
  return { target:input.target, token:grant.token, task:input.task, objective, action:input.action };
}
function needsLeaderSignature(edit) {
  return edit.action === 'complete' || edit.action === 'reopen';
}
function editBytes(sender, edit) {
  return Buffer.from(JSON.stringify(['sunmap-objective-v1', sender, edit.target, edit.token, edit.task, edit.objective, edit.action]));
}
function verifyLeaderEdit(sender, edit, signature) {
  if (!needsLeaderSignature(edit)) return true;
  if (!isBoundLeader(sender) || typeof signature !== 'string' || signature.length !== 88) return false;
  try {
    return crypto.verify(null, editBytes(sender, edit), {key:Buffer.from(LEADER_KEY,'base64'), type:'spki', format:'der'}, Buffer.from(signature,'base64'));
  } catch { return false; }
}

function sharingState(input) {
  if (typeof input?.position !== 'boolean' || typeof input.tasks !== 'boolean') return null;
  return { position:input.position, tasks:input.tasks };
}

module.exports = {
  isBoundLeader, questGrant, questEdit, needsLeaderSignature, editBytes, verifyLeaderEdit,
  LEADER_OPS, leadershipState,
  sharingState,
  CALLOUT_MAX,
  sanitizeCallout,
  sanitizeCalloutOperation,
  PROTO,
  CAPS,
  LIMITS,
  KINDS,
  roomKey,
  normRoomKey,
  normNick,
  normTeamName,
  normMap,
  normalizeLocalRoute,
  sanitizeHideoutNeeds,
  parseFrame,
  sanitizePos,
  sanitizeRaidContext,
  sanitizeAnno,
  sanitizeQuests,
  sanitizeQuestPlan,
  sharedQuestPlan,
  sanitizeStoredAnno,
  clampWidth,
};
