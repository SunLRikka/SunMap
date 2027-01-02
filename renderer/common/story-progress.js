'use strict';

// 陨落星辰的三项交付可以任意排序。沿用各自的存档键，按目标 ID 识别所有分支，
// 不把其他相邻的物品步骤（例如先回收再交付飞行记录仪）也当作并行。
const praporDeliveries = new Map([
  ['6ab719d922f5548ae9952d0a', '工具'],
  ['6ab719d90c7f407c07c1820b', '充电电池'],
  ['6ab719d927ab3d59ca09380c', '印刷电路板'],
]);

// 只按已核对的目标 ID 合并。若快照更新后组员不齐或插入了新前置，就保留逐步显示。
const groups = [
  { title: '海关与建筑材料', ids: ['6ab60f8dbd7495367fda5d07', '6ab60f8d5c5a6ff4abfe0c08'] },
  { title: '工厂与武器', ids: ['6ab60f8d852ba1dcae4d800a', '6ab60f8d9d953e1e2135450b'] },
  { title: '森林行动', ids: ['6ab60f8d241a64361d01640d', '6ab60f8dd35fc0f3adb9340e'] },
  { title: '海岸线与狗牌', ids: ['6ab60f8d9b860d9c0ef4b414', '6ab60f8d42bf5777ca5aae15'] },
  { title: '搜查实验室', ids: ['6ab60f8d57a1e9da28e85218', '6ab6295c4798e6539452ad01', '6ab60f8dde6b106c9704c519'] },
  { title: '向 Prapor 上交物品', ids: ['6ab719d922f5548ae9952d0a', '6ab719d90c7f407c07c1820b', '6ab719d927ab3d59ca09380c'] },
  { title: '搜集飞行员与 Elektronik 的资料', ids: ['6ab719d917ac6e0eba11570e', '6ab719d9145b0391537d350f'] },
  { title: '向 Prapor 提交两份资料', ids: ['6ab719d9c7519ec8b9cfef10', '6ab719d9a17b163d50a09911'] },
  { title: '搜集 A.P. 的随身物品', ids: ['6ab78fa5db1205f8de371609', '6ab78fa5030c688ce5879b0a'] },
  { title: '向 Mechanic 提交解密材料', ids: ['6ab78fa5a3a5b9feb84eb40c', '6ab78fa5f0786c295218880d'] },
  { title: '调查 A.P. 办公室的四份资料', ids: ['6ab78fa531c6f18d9c56f613', '6ab78fa582c515bda85ad714', '6ab78fa5f2c3984e9d8af315', '6ab78fa57d07442e9f85a916'] },
  { title: '向 Lightkeeper 交付小队遗物', ids: ['6ab8b193173151bb3eb83411', '6ab8b193b9881c9325dfde12', '6ab8b1934bb1d76d9bf00113', '6ab8b193c747f8eb3b9f3214', '6ab8b193a1ec0c0b9282b415'] },
  { title: '达到四项技能要求', ids: ['6ab8b193dc6e32ac33549617', '6ab8b193dfa4f703ce3b4018', '6ab8b19319bc934ebbd25119', '6ab8b1936e530a1a0932f51a'] },
  { title: '完成两项连续击杀要求', ids: ['6ab8b1939cc4e6cd971ba91b', '6ab8b193f5c49069a49a6d1c'] },
  { title: '搜查 C-1 舱室', ids: ['6ab8c7bc5611b32cdc0c3e17', '6ab8c7bc9e38e011482ccc18', '6ab8c7bc260ee0a74053f619'] },
  { title: '支援破冰船救援行动', ids: ['6ab8c7bc1fba43e22ae69b22', '6ab8c7bc74f2d14e49495223', '6ab8c7bcf4d3c06786f7d224', '6ab8c7bc62523ebd50043025'] },
  { title: '按 Fence 的要求撤离', mode: 'regular', ids: ['6aba5133a6d7b34d412c4608', '6aba5133ab7bbb4d633eb609'] },
  { title: '完成 Fence 的战局要求', mode: 'pve', ids: ['6aba5133436f41905203a80a', '6aba5133f181916386a05b0b'] },
  { title: '搜集五张地图的地形情报', ids: ['6aba365a20599eb74845c101', '6aba365a8ef4a27b790a2502', '6aba365aafc837f32b7b8e03', '6aba365aa755905baccddd04', '6aba365a262ef12b8fcd5905'] },
  { title: '完成灯塔商人的击杀与狗牌要求', ids: ['6aba365a61afef3225e12008', '6aba365a6bb29d42f6415b0a'] },
  { title: '搜集六个护身符', ids: ['6aba3f565c68017c8ee07601', '6aba3f568bfeba029b95f202', '6aba3f561138111ee0b40403', '6aba3f56f65bbde72420f104', '6aba3f562a854bb391899d05', '6aba3f568d1c5710b5ca9706'] },
];
const groupByObjective = new Map(groups.flatMap(g => g.ids.map(id => [id, g])));

export function storyStepsForMode(steps, mode) {
  if (mode === 'pvps') mode = 'regular';
  if (!['pve', 'regular'].includes(mode)) return steps;
  const allowed = step => { const only = groupByObjective.get(step.objId)?.mode; return !only || only === mode; };
  return steps.every(allowed) ? steps : steps.filter(allowed);
}

export function storyParallelGroup(steps, index) {
  const group = groupByObjective.get(steps[index]?.objId);
  if (!group) return null;
  const indices = [];
  for (let i = 0; i < steps.length; i++) if (groupByObjective.get(steps[i].objId) === group) indices.push(i);
  if (indices.length !== group.ids.length || indices.at(-1) - indices[0] + 1 !== indices.length ||
      new Set(indices.map(i => steps[i].objId)).size !== indices.length) return null;
  return { title: group.title, indices };
}

/**
 * 剧情步骤勾选的**级联规则**（纯函数，方便单测）。
 *
 * 用户 2026-11-20：
 *   「剧情中序号高的点击了完成，那么前面的也要自动完成，前面的取消完成那么后面的也要取消」
 * 举例（塔科夫之旅）：勾上 18「使用对讲机联系港口守军」，
 *   17「想办法与港口终点站的守军联系」、16「找到港口终点站的入口」要一起勾上；
 *   反过来取消 17，18 也要取消。
 *
 * 为什么按「位置」而不是 `step.index`：界面渲染的是 `storyVisibleSteps()` 的结果
 * （剧情有分支变体，会藏掉一部分步骤）。用原始 index 比大小会跳过用户眼前那几行，
 * 也可能把已经藏起来的步骤算进去。调用方传进来的 pos 就是渲染时的下标。
 *
 * @param {object[]|number} steps 当前可见步骤；纯顺序列表也可只传总数
 * @param {number} pos 被点的那一步在可见列表里的下标
 * @param {boolean} on true = 勾选（往前全部完成）；false = 取消（往后全部取消）
 * @returns {number[]} 需要跟着改的下标（不含 pos 自己）
 */
export function storyCascadeTargets(steps, pos, on) {
  const n = Array.isArray(steps) ? steps.length : Number(steps);
  const p = Number(pos);
  const out = [];
  if (!Number.isInteger(n) || !Number.isInteger(p) || p < 0 || p >= n) return out;
  const group = Array.isArray(steps) && storyParallelGroup(steps, p);
  const first = group ? group.indices[0] : p;
  const last = group ? group.indices.at(-1) : p;
  if (on) {
    for (let i = 0; i < first; i++) out.push(i);
  } else {
    for (let i = last + 1; i < n; i++) out.push(i);
  }
  return out;
}

/**
 * 把一步剧情的地图点位**按地图分组**（纯函数）。
 *
 * 用户 2026-11-20：「如果某个剧情任务是同个物品多个刷新点，直接显示全部的刷新点，
 * 而不是一个点一个定位」。所以一个按钮 = 一张图 + 这张图上的全部点位。
 *
 * 数据里两种情况都有：一步最多 7 个点（Boreas 交液压油），也可能跨 4 张图
 * （「了解在塔科夫四处留下奇特符号的神秘人士」是 海关/森林/海岸线/储备站）。
 *
 * @param {Array<object>} maps 步骤的 maps 数组（每项至少带 mapId）
 * @returns {Array<[string, object[]]>} [[mapId, points], ...]，按首次出现顺序
 */
export function storyPointGroups(maps) {
  const byMap = new Map();
  for (const m of Array.isArray(maps) ? maps : []) {
    if (!m || !m.mapId) continue;
    if (!byMap.has(m.mapId)) byMap.set(m.mapId, []);
    byMap.get(m.mapId).push(m);
  }
  return [...byMap.entries()];
}

// 截图是“当前正在做”的证据。只匹配本章可见步骤的完整标题，不沿用手动勾选的级联写法。
function storyShotText(text) {
  return String(text || '').normalize('NFKC').toLowerCase()
    .replace(/\s*\(?\d+\s*\/\s*\d+\)?\s*$/, '').replace(/[^\p{L}\p{N}]/gu, '');
}

function visibleBoundary(sl, steps, choices) {
  const variants = sl.variants || [];
  const pending = variants.filter(v => Object.entries(v.when || {}).every(([k, value]) =>
    !choices[k] || choices[k] === value) && Object.keys(v.when || {}).some(k => !choices[k]));
  for (const [index,step] of steps.entries()) {
    const choice = choices[(step.sourceStoryId || sl.id) + ':' + step.objId];
    if (step.kind === 'choice' && (!variants.length || !step.options?.some(o => o.value === choice)))
      return { index, reason:'请先在剧情页确认分支，再识别后续目标。' };
    if (pending.some(v => v.steps[index]?.objId !== step.objId))
      return { index, reason:'前置路线尚未确定，请先核对关联章节的选择。' };
  }
  return { index:steps.length };
}

function goalPositions(steps, text) {
  const signature = goalSignature(text);
  return steps.flatMap((step, i) => {
    if (goalSignature(step.title) === signature) return [i];
    // 游戏把“在战局中找到”单列为可选目标，只有上交行能证明已交付。
    const item = praporDeliveries.get(step.objId);
    return item && signature === goalSignature('将物品上交给 Prapor：' + item) ? [i] : [];
  });
}

function storyShotChapter(group, sl, steps, checked, choices) {
  const positions = text => goalPositions(steps, text);
  const hits = group.main.map(positions);
  // 核对时要区分没有对应步骤和同名步骤；只有唯一命中才有确定的目标编号。
  group.matchNumbers = hits.map(p => p.map(i => i + 1));
  group.targets = group.matchNumbers.map(p => p.length === 1 ? p[0] : null);
  group.candidates = [];
  if (!hits.some(p => p.length === 1)) return '没有唯一匹配的主要目标，请手动核对剧情页。';
  // 多图或并行目标只推到最早一条之前。即使某个标题重复，也不能越过它的第一次出现。
  const earliest = Math.min(...hits.flat());
  const boundary = storyParallelGroup(steps, earliest)?.indices[0] ?? earliest;
  const variants = sl.variants || [];
  if (group.main.some((text, i) => !hits[i].length && variants.some(v =>
    v.steps.some(s => storyShotText(s.title) === storyShotText(text))))) return '目标与当前路线冲突，请核对分支。';
  const limit = visibleBoundary(sl, steps, choices);
  if (boundary >= limit.index) return limit.reason;
  if (steps.slice(boundary).some(s => checked.has(`${sl.id}:${s.objId}`))) {
    return '已有进度达到或超过截图目标，保留现状。';
  }
  const optional = new Set(group.optional.flatMap(positions));
  for (const [i, step] of steps.slice(0, boundary).entries()) {
    const key = `${sl.id}:${step.objId}`;
    if (step.kind === 'choice' || step.kind === 'optional' || step.optional || optional.has(i) ||
        !/^[a-f0-9]{24}$/i.test(step.objId) || checked.has(key)) continue;
    group.candidates.push({ key, number: i + 1, title: step.title });
  }
  return group.candidates.length ? '' : '没有需要补记的前置步骤。';
}

function goalSignature(text) {
  const value = storyShotText(text).replace(/^[回口](?=和|与|把)/, '');
  // Batya 的「花楸树」在游戏截图中会漏读生僻字。只接受这一条完整目标的别名。
  if (value === '找到花树营地') return 'text:找到花楸树营地';
  const talk = value.match(/^(?:和|与)([a-z]+)(?:对话|交谈)$/);
  if (talk) return 'talk:' + talk[1];
  const cash = value.match(/^把现金交给([a-z]+)(?:\d+卢布)?$/);
  if (cash) return 'cash:' + cash[1];
  const exit = value.match(/^(?:以幸存状态撤离|幸存并从)(.+?)(?:撤离)?或(?:前往|进入)\1(\d+)次$/);
  if (exit) return 'survive:' + exit[1] + ':' + exit[2];
  return 'text:' + value;
}

function explicitStoryShotChapter(group, sl, steps, checked) {
  const suggestions = new Map();
  const protectedSteps = new Set();
  for (const row of group.rows) {
    row.matches = row.text ? goalPositions(steps, row.text).map(i => ({ number: i + 1, title: steps[i].title })) : [];
    if (row.type !== 'main' || row.status !== 'checked') {
      for (const match of row.matches) protectedSteps.add(match.number);
      continue;
    }
    if (row.matches.length !== 1) continue;
    const { number, title } = row.matches[0];
    const step = steps[number - 1];
    const key = `${sl.id}:${step.objId}`;
    if (step.kind === 'choice' || step.kind === 'optional' || step.optional ||
        !/^[a-f0-9]{24}$/i.test(step.objId) || checked.has(key)) continue;
    suggestions.set(number, { number, title, key });
  }
  group.candidates = [...suggestions.values()].filter(row => !protectedSteps.has(row.number))
    .sort((a, b) => a.number - b.number);
  return group.candidates.length ? '' : '没有需要补记的已勾选主要目标。';
}

/** 由调用方传入与剧情页完全相同的可见步骤。跨图只合并同章证据，绝不借用另一张图的章名。 */
export function buildStoryShotPlan(shots, { storylines, visibleSteps, checked, choices, mode }) {
  const chapters = new Map(), skipped = [];
  for (const [i, shot] of shots.entries()) {
    const titles = new Set(shot.titles.map(storyShotText));
    const matches = storylines.filter(s => titles.has(storyShotText(s.name)));
    if (shot.mode && shot.mode !== mode) { skipped.push(`第 ${i + 1} 张模式不符`); continue; }
    if (matches.length !== 1) { skipped.push(`第 ${i + 1} 张无法确定章节`); continue; }
    const sl = matches[0];
    if (!chapters.has(sl)) chapters.set(sl, { name: sl.name, main: [], optional: [] });
    const group = chapters.get(sl);
    if (Array.isArray(shot.rows)) {
      group.rows ||= [];
      for (const row of shot.rows) {
        if (!group.rows.some(existing => existing.type === row.type && existing.status === row.status &&
            existing.text === row.text)) group.rows.push({ ...row });
      }
    }
    for (const type of ['main', 'optional']) {
      for (const text of shot[type]) if (!group[type].includes(text)) group[type].push(text);
    }
  }
  for (const [sl, group] of chapters) {
    const steps = visibleSteps(sl);
    const limit = visibleBoundary(sl, steps, choices);
    const mainRows = group.rows?.filter(row => row.type === 'main');
    if (mainRows?.length && mainRows.every(row => row.status === 'unchecked' && row.text)) {
      // 只有当前未完成项时，沿用 Wiki 可见路线的分支检查和最早目标边界。
      group.main = mainRows.map(row => row.text);
      group.reason = storyShotChapter(group, sl, steps, checked, choices);
      for (const step of group.candidates) step.inferred = true;
    } else {
      group.reason = group.rows ? explicitStoryShotChapter(group, sl, steps, checked)
        : storyShotChapter(group, sl, steps, checked, choices);
    }
    if (group.candidates.some(c => c.number > limit.index)) {
      group.candidates = group.candidates.filter(c => c.number <= limit.index);
      if (!group.candidates.length) group.reason = limit.reason;
    }
    // 手动补记只列当前可见路线的有效步骤。截图不替玩家做剧情选择，也不自动补齐整章。
    group.icon = sl.icon;
    group.total = steps.length;
    group.completed = steps.filter(s => checked.has(sl.id + ':' + s.objId) ||
      (s.kind === 'choice' && choices[(s.sourceStoryId || sl.id) + ':' + s.objId])).length;
    group.manual = [];
    const suggested = new Set(group.candidates.map(c => c.key));
    for (const [index, step] of steps.entries()) {
      if (index >= limit.index) break;
      if (step.kind === 'choice') continue;
      const key = sl.id + ':' + step.objId;
      if (checked.has(key) || suggested.has(key) || !/^[a-f0-9]{24}$/i.test(step.objId)) continue;
      group.manual.push({ key, number:index + 1, title:step.title, manual:true, optional:step.optional || step.kind === 'optional' });
    }
  }
  return { mode, groups: [...chapters.values()], skipped, choices: { ...choices }, checked: new Set(checked) };
}

/** 只返回用户勾选且仍可新增的键。核对期间切线、清档、改进度都需要重新核对。 */
function checkStorySnapshot(plan, { progressMode, checked, choices }) {
  if (plan.mode !== progressMode || !['regular', 'pve', 'pvps'].includes(progressMode)) throw new Error('游戏模式已改变');
  if (plan.checked.size !== checked.size || [...plan.checked].some(k => !checked.has(k)) ||
      Object.keys(choices).length !== Object.keys(plan.choices).length ||
      Object.keys(plan.choices).some(k => plan.choices[k] !== choices[k])) {
    throw new Error('剧情进度或分支已变化，请取消后重新识别');
  }
}

// 手动候选必须经过本章复选框明确选择；把未知 key 塞进 selected 不会扩大 OCR 的写入范围。
export function setManualStoryStep(group, step, on) {
  if (!group.manual.includes(step)) return;
  const index = group.candidates.indexOf(step);
  if (on && index < 0) group.candidates.push(step);
  if (!on && index >= 0) group.candidates.splice(index, 1);
}

export function storyShotAdditions(plan, selected, state) {
  checkStorySnapshot(plan, state);
  return plan.groups.flatMap(g => g.candidates.map(c => c.key)).filter(k => selected.has(k) && !state.checked.has(k));
}

// 始终操作发起保存时那份集合，等待 IPC 期间切换角色也不会改到新角色。
async function writeStoryKeys(checked, keys, add, persist) {
  const update = on => { for (const key of keys) on ? checked.add(key) : checked.delete(key); };
  update(add);
  try { await persist(); }
  catch (error) { update(!add); throw error; }
}

export async function applyStoryShot(plan, selected, state, persist) {
  const keys = [...new Set(storyShotAdditions(plan, selected, state))];
  if (!keys.length) return null;
  const change = { mode: plan.mode, keys, checked: new Set([...plan.checked, ...keys]), choices: { ...plan.choices } };
  await writeStoryKeys(state.checked, keys, true, persist);
  return change;
}

export async function undoStoryShot(change, state, persist) {
  checkStorySnapshot(change, state);
  await writeStoryKeys(state.checked, change.keys, false, persist);
}
