'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseOperation, recognizeOperation, remainingSeconds, readObjective } = require('../src/operation-shot');
const { classifyShot } = require('../src/shot-classifier');
const board = import('../renderer/common/operation-tasks.js');
const now = Date.UTC(2026, 11, 27, 1);
const detail = { title: '寻物上交', trader: '滑雪者', clock: '23:56:11', badge: '任意地点\n进行中！',
  objective: '上交在战局中找到或合成的物品：“红球”\n奖励\n10 000', takenAt: now };

test('行动任务按地图和角色提示，马宝路只为未上交的七包预留带勾库存', async () => {
  const { operationDetails, operationHints, operationNeeds, timeLeft } = await board;
  const dump = { items:{ pack:'马宝路香烟' }, maps:{ coast:{name:'海岸线'} }, traders:[{slug:'fence',name:'商人'}] };
  const weekly = parseOperation({ ...detail, clock:'3天08:06:20', objective:'上交在战局中找到或合成的物品：“马宝路香烟” 4 / 11' });
  const scav = parseOperation({ ...detail, trader:'黑商', title:'歼灭', objective:'消灭任意PMC干员: 命中左腿或右腿 0/3' });
  const pmc = parseOperation({ ...detail, trader:'维和者', title:'歼灭', badge:'海岸线 进行中！', objective:'消灭任意PMC干员: Q 从高于100米的距离' });
  const rows = [weekly, scav, pmc];
  assert.equal(operationDetails(scav, dump).trader.slug, 'fence');
  assert.deepEqual(operationNeeds(rows, dump, now), [{itemId:'pack',name:'滑雪者 · 寻物上交',remaining:7,fir:true,expiresAt:weekly.expiresAt}]);
  assert.deepEqual(operationNeeds([{...weekly,done:true}], dump, now), []);
  assert.deepEqual(operationNeeds(rows, dump, weekly.expiresAt), []);
  assert.deepEqual(operationHints(rows, dump, now, 'other', 'scav'), ['黑商 · 击杀 PMC干员 · 命中左腿或右腿 · 还差 3']);
  assert.equal(operationHints(rows, dump, now, 'other', 'pmc').length, 1);
  assert.equal(operationHints(rows, dump, now, 'coast', 'pmc')[1], '维和者 · 击杀 PMC干员 · 100 米外');
  assert.ok(!pmc.goal.includes('Q'));
  assert.equal(timeLeft(weekly.expiresAt, now), '3天 8时7分');
  assert.equal(timeLeft(weekly.expiresAt, now + 60000), '3天 8时6分');
  assert.equal(timeLeft(weekly.expiresAt, weekly.expiresAt), '已到期');
});

test('单件上交省略数量按 1，歧义物品、残缺分数与不明地图不补齐', async () => {
  const { operationDetails, operationHints, operationNeeds } = await board;
  const row = parseOperation({ ...detail, objective:'上交物品：香烟 1/3', badge:'不明地点 已接受' });
  const dump = { items:{a:'香烟', b:'香烟'}, maps:{}, traders:[] };
  assert.ok(!operationDetails(row, dump).goals[0].item);
  assert.deepEqual(operationNeeds([row], dump, now), []);
  const one = operationNeeds([{...row,goal:'上交物品：香烟'}], {items:{a:'香烟'}}, now);
  assert.equal(one.length,1);
  assert.equal(one[0].remaining,1);
  for (const goal of ['上交物品：香烟 2/', '上交物品：香烟 3/1','击杀 Scav','收集物品：香烟'])
    assert.equal(operationDetails({...row,goal},{items:{a:'香烟'}}).goals[0].progress,null);
  assert.deepEqual(operationHints([row], dump, now, 'm', 'pmc'), []);
});

test('商人页优先于顶部商人总览，常规任务继续走旧识别', () => {
  assert.equal(classifyShot('Prapor Therapist Ragman 0.20 显示已完成 行动任务 进行中'), 'trader');
  assert.equal(classifyShot('Prapor Therapist Ragman 0.20 声望'), 'traders');
  assert.equal(parseOperation({ ...detail, title: '圣诞晚餐' }), null);
  assert.equal(parseOperation({ ...detail, title: '投机第一步' }), null);
  for (const badge of ['准备就绪', '已完成', '', '失败']) {
    assert.equal(parseOperation({ ...detail, badge }).skip, true);
  }
});

test('只认选中行时限，排除奖励、图标碎片和错误时钟', async () => {
  assert.equal(remainingSeconds('6 天 23：55：21 >'), 7 * 86400 - 279);
  for (const s of ['', '99:99:99', '7天00:00:00', '24:01:00', '10:21:22\n10:21:23', '1:02']) {
    assert.equal(remainingSeconds(s), null);
  }
  assert.equal(readObjective('2\n消灭目标：Scav 从 高于 80 米的距离\n0/3\n奖励\n员工文档'), '消灭目标:Scav 从 高于 80 米的距离 0/3');
  assert.equal(parseOperation({ ...detail, clock: '' }).incomplete, true);
  assert.equal(parseOperation({ ...detail, objective: '奖励\n经验' }).incomplete, true);
  const boxes = [], values = ['撤离地点', '23:56:07', '以幸存状态从地点“地下室”撤离点撤离\n0/2\n奖励'];
  const args = { width: 1280, height: 720, pixels: Buffer.alloc(1280 * 720 * 4), takenAt: now,
    badge: '工厂\n进行中', read: async box => { boxes.push(box); return values.shift(); } };
  assert.equal(await recognizeOperation(args), null);
  const result = await recognizeOperation({ ...args, selected: { y: 611, h: 42 } });
  assert.deepEqual([boxes[1].y, boxes[1].h], [611, 42]);
  assert.equal(result.location, '工厂');
  assert.equal(result.trader, '');
  assert.match(result.goal, /地下室.*0\/2/);
  assert.equal(result.expiresAt, now + (86400 - 233) * 1000);
});

test('同名日常和周常分列，第六天重拍清理已过期日常，保留周常周期和完成勾选', async () => {
  const { mergeOperations, canApplyTasks } = await board;
  const daily = parseOperation(detail);
  const weekly = parseOperation({ ...detail, clock: '6天 23:55:00', objective: '上交香烟\n0/11' });
  const rows = mergeOperations([], [daily, weekly, daily], now);
  assert.deepEqual(rows.map(r => r.kind), ['daily', 'weekly']);
  assert.equal(rows[0].goal.endsWith('红球'), true);
  rows[1].done = true;
  const retaken = { ...weekly, goal: '上交香烟 2/11', takenAt: now + 6 * 86400000, kind: 'daily' };
  const after = mergeOperations(rows, [retaken], retaken.takenAt);
  assert.equal(after.length, 1);
  assert.equal(after[0].goal, '上交香烟 2/11');
  assert.equal(after[0].kind, 'weekly');
  assert.equal(after[0].done, true);
  assert.equal(rows[1].goal, '上交香烟 0/11');
  assert.equal(canApplyTasks({ operations: [{ ...weekly, skip: true }] }), false);
  assert.equal(canApplyTasks({ operations: [daily] }), true);
  assert.equal(canApplyTasks({ matched: [{}] }), true);
  assert.deepEqual(mergeOperations([], [daily], daily.expiresAt), []);
  assert.deepEqual(mergeOperations([], [weekly], now - 120000), []);
});

test('日常和周常都保留反常组合，重拍只更新相同条件的进度', async () => {
  const { mergeOperations } = await board;
  const text = '目标\nと\n2\n消灭目标：Scav\n从高于\n50\n米\n使用\n近战\n武器\n头部\n0 / 1\n奖励\n经验';
  for (const clock of ['23:56:39', '6天23:55:21']) {
    const parse = objective => parseOperation({ ...detail, title: '歼灭', clock, objective });
    const first = parse(text);
    assert.equal(first.goal, '消灭目标:Scav 从高于 50 米 使用 近战 武器 头部 0/1');
    const alternatives = [['50', '80'], ['近战', '突击步枪'], ['Scav', 'PMC'], ['头部', '胸部'], ['0 / 1', '0 / 3']];
    const rows = mergeOperations([], [first, ...alternatives.map(([from, to]) => parse(text.replace(from, to)))], now);
    assert.equal(rows.length, 1 + alternatives.length);
    const newer = parse(text.replace('0 / 1', '1/1').replace('50\n米', '50米'));
    const updated = mergeOperations(rows, [newer], now);
    assert.equal(updated.length, rows.length);
    assert.equal(updated[0].goal, newer.goal);
    assert.deepEqual(updated.slice(1), rows.slice(1));
  }
});

test('保留型号中的斜杠、正文中的奖励字样、长目标末尾的限制及多项进度', async () => {
  const { mergeOperations } = await board;
  const parse = objective => parseOperation({ ...detail, objective });
  const source = '使用 MP-153/155 击杀 Scav\n0/3\n上交 EXP 标志的奖励物品\n0/5\n任务奖励\n经验';
  const first = parse(source);
  assert.equal(first.goal, '使用 MP-153/155 击杀 Scav 0/3\n上交 EXP 标志的奖励物品 0/5');
  const other = parse(source.replace('153', '133'));
  const updated = parse(source.replace('0/3', '1/3').replace('0/5', '2/5'));
  const rows = mergeOperations([], [first, other, updated], now);
  assert.deepEqual(rows.map(r => r.goal), [updated.goal, other.goal]);
  const prefix = '上交在战局中找到或合成的物品\n0/11\n'.repeat(12);
  const long = mergeOperations([], [parse(prefix + '红球'), parse(prefix + '银球')], now);
  assert.deepEqual(long.map(r => r.goal.slice(-2)), ['红球', '银球']);
});

test('新标题可通过选中行倒计时和最近的行动任务分组识别，普通限时任务不截流', async () => {
  const pixels = Buffer.alloc(1280 * 720 * 4);
  async function scan(section, clock = '6天22:00:00', badge = detail.badge) {
    const replies = ['未收录的标题', clock, section, '消灭目标：Scav\n50米外\n近战\n0/1\n奖励'];
    const boxes = [];
    const result = await recognizeOperation({ width: 1280, height: 720, pixels, badge, takenAt: now,
      selected: { y: 600, h: 42 }, read: async box => { boxes.push(box); return replies.shift(); } });
    if (boxes[2]) assert.equal(boxes[2].y + boxes[2].h, 600);
    return result;
  }
  const hit = await scan('核心任务\n任务甲\n三 行动任务\n歼灭');
  assert.equal(hit.title, '未收录的标题');
  assert.equal(hit.kind, 'weekly');
  assert.equal(hit.goal, '消灭目标:Scav 50米外 近战 0/1');
  assert.equal(await scan('行动任务\n三 核心任务\n任务乙'), null);
  assert.equal(await scan('行动任务', ''), null);
  assert.equal(await scan(''), null);
  assert.deepEqual(await scan('行动任务', '22:00:00', '准备就绪'), { skip: true });
});

test('长目标超出常规裁框时向下补读，不能确认奖励边界时保留原结果', async () => {
  const head = '消灭目标：Scav\n50米外';
  const args = { width: 1280, height: 720, pixels: Buffer.alloc(1280 * 720 * 4),
    badge: detail.badge, takenAt: now, selected: { y: 600, h: 42 } };
  async function scan(extra) {
    const results = ['歼灭', detail.clock, head, extra], boxes = [];
    const row = await recognizeOperation({ ...args, read: async box => { boxes.push(box); return results.shift(); } });
    assert.equal(boxes[3].y, boxes[2].y);
    assert.ok(boxes[3].h > boxes[2].h);
    return row.goal;
  }
  assert.equal(await scan(head + '\n近战\n武器\n0/1\n奖励\n经验'), '消灭目标:Scav 50米外 近战 武器 0/1');
  assert.equal(await scan('无关的界面文字'), '消灭目标:Scav 50米外');
});

test('撤离任务只匹配本图同阵营出口，单独目标能提取地图，未确认的出口不定位', async () => {
  const {operationDetails} = await board;
  const exits = [{id:'a',name:'地下室',position:{x:1,z:4}},{id:'b',name:'3号门'}];
  const dump = {maps:{factory:{name:'工厂'},shore:{name:'海岸线'}},
    operationExits:(id,role)=>id==='factory' && role==='pmc'?exits:[]};
  const row = parseOperation({...detail, title:'撤离地点',badge:'工厂 进行中',objective:'以幸存状态从地点“地下室”撤离点撤离\n0/2'});
  const goal = r => operationDetails(r,dump).goals[0];
  assert.equal(goal(row).exit.id,'a');
  assert.equal(goal(row).progress.remaining,2);
  for (const patch of [{location:'海岸线'},{trader:'黑商'},{goal:'通过13号门撤离点撤离'},{goal:'通过3号门或地下室撤离'}]) {
    assert.equal(goal({...row,...patch}).exit,null);
    assert.equal(goal({...row,...patch}).unresolved,true);
  }
  assert.equal(goal({...row,goal:'从任意撤离点撤离'}).unresolved,false);
  assert.equal(operationDetails({...row,location:'任意地点',goal:'从工厂的地下室撤离'},dump).map,'factory');
  assert.equal(operationDetails({...row,location:'任意地点',goal:'通过工厂大门撤离'},dump).map,undefined);
  assert.equal(goal({...row,goal:'上交物品：工厂撤离点钥匙 0/1'}).extraction,false);
});

test('未指定出口默认任意点幸存一次，进度可修改，已指定的出口和次数优先', async () => {
  const { operationDetails, operationProgressPatch } = await board;
  const { operationLocations } = await import('../renderer/common/quest-locations.js');
  const dump = { maps:{customs:{name:'海关'}}, operationExits:()=>[{id:'dorm',name:'宿舍'}] };
  const row = parseOperation({ ...detail, title:'撤离地点', badge:'海关 进行中', objective:'贝\n以幸存状态从地点撤离\n奖励' });
  for (const text of [row.goal, '以幸存状态撤离', '从任意撤离点撤离', '以幸存状态从海关撤离']) {
    const d = operationDetails({ ...row, goal:text }, dump);
    const goal = d.goals[0];
    assert.equal(goal.label, '幸存撤离');
    assert.equal(goal.anyExit, true);
    assert.deepEqual(goal.progress, { current:0, count:1, remaining:1 });
    assert.ok(operationLocations([{ row, detail:d }], 'customs', 'pmc').has('escape:pmc'));
  }
  const complete = operationDetails({ ...row, ...operationProgressPatch(row, 0, 1, 1) }, dump);
  assert.equal(operationLocations([{ row, detail:complete }], 'customs', 'pmc').size, 0);
  assert.equal(operationDetails({ ...row, goal:'以幸存状态从地点撤离 1/4' }, dump).goals[0].progress.remaining, 3);
  assert.equal(operationDetails({ ...row, goal:'通过宿舍撤离点撤离' }, dump).goals[0].exit.id, 'dorm');
});

test('黑商单局寻物与携带同类物品撤离共用进度，不为第二行补数量或预留库存', async () => {
  const { operationDetails, operationNeeds, operationHints, operationProgressPatch } = await board;
  const row = parseOperation({ ...detail, title:'寻物并撤离', trader:'黑商',
    objective:'V\n在单场战局中找到指定类别的物品：急救包\n0/7\n携带指定类别的战局内发现物品撤离：急救包\n奖励' });
  const dump = { items:{med:'急救包'} };
  const { goals } = operationDetails(row, dump);
  assert.equal(goals.length, 1);
  assert.match(goals[0].label, /单局.*急救包.*带齐.*幸存撤离/);
  assert.deepEqual(goals[0].progress, { current:0, count:7, remaining:7 });
  assert.equal(operationHints([row], dump, now, 'any', 'scav').length, 1);
  assert.deepEqual(operationNeeds([row], dump, now), []);
  const edit = { ...row, ...operationProgressPatch(row, 0, 5, 7) };
  assert.equal(operationDetails(edit, dump).goals[0].progress.remaining, 2);
  assert.match(edit.goal, /5\/7\n携带指定类别/);
  const other = { ...row, goal:row.goal.replace(/急救包$/, '饮料') };
  assert.equal(operationDetails(other, dump).goals.length, 2);
});

test('经济快照可补行动物品，同名不猜，拾取不误作上交库存需求',async()=>{
  const {addOperationItems,operationDetails,operationNeeds} = await board;
  const dump = {items:{}};
  const row = parseOperation({...detail,objective:'上交物品：红球 0/2'});
  assert.ok(!operationDetails(row,dump).goals[0].item);
  addOperationItems(dump,[{id:'red',name:'红球'}]);
  assert.equal(operationNeeds([row],dump,now)[0].itemId,'red');
  const pickup = {...row,goal:'搜集物品：红球 0/2'};
  assert.equal(operationDetails(pickup,dump).goals[0].item.id,'red');
  assert.deepEqual(operationNeeds([pickup],dump,now),[]);
  addOperationItems(dump,[{id:'red',name:'红球'},{id:'red2',name:'红球'}]);
  assert.deepEqual(operationNeeds([row],dump,now),[]);
});
