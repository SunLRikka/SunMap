'use strict';

/**
 * 任务通知解析：type 10/12/11 + templateId 后缀才是状态；text 恒为 quest started。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseQuestEvents,
  mergeQuestProgress,
  questEventFromNotification,
  sessionModeTimeline,
  modeAt,
} = require('../src/quest-events');

const ID1 = '5979f9ba86f7740f6c3fe9f2';
const ID2 = '597a0b2986f77426d66c0633';
const ID3 = '597a0e5786f77426d66c0636';

function notification(type, id, suffix, eventId) {
  return {
    type: 'new_message',
    eventId,
    dialogId: '54cb50c76803fa8b248b4571',
    message: {
      type,
      dt: 1791973092,
      text: 'quest started',
      templateId: `${id} ${suffix}`,
      hasRewards: type === 12,
    },
  };
}

test('三种任务状态按 type + templateId 后缀识别', () => {
  assert.strictEqual(questEventFromNotification(notification(10, ID1, 'description', 'e1')).status, 'started');
  assert.strictEqual(questEventFromNotification(notification(12, ID1, 'successMessageText', 'e2')).status, 'completed');
  assert.strictEqual(questEventFromNotification(notification(11, ID1, 'failMessageText', 'e3')).status, 'failed');
  assert.strictEqual(questEventFromNotification(notification(10, ID1, 'successMessageText', 'e4')), null);
});

test('真实评价按任务接取通知录入，旧日志中的未找到任务报错不算接取', () => {
  const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
  const root = path.join(__dirname, '..', 'data');
  const dump = JSON.parse(fs.readFileSync(path.join(root, 'quests-dump.json'), 'utf8'));
  applyQuestsOverlay(dump, root);
  const catalog = createQuestCatalog(dump.tasks);
  const task = catalog.forMode('pve').find(t => t.name === '真实评价');
  assert.ok(task);
  assert.deepStrictEqual(parseQuestEvents(`Quest with id ${task.id} wasn't found! Side = Pmc`), []);
  const msg = notification(10, task.id, 'description', 'btr-start');
  delete msg.dialogId;
  const parsed = parseQuestEvents(JSON.stringify(msg));
  assert.deepStrictEqual([...mergeQuestProgress(parsed, {catalog}).checked], [task.id]);
});

test('仅为最近一周模板商人与会话一致的未知任务提供脱敏完成候选，重复回扫不增加候选', () => {
  const trader = notification().dialogId;
  const candidate = (id, suffix='successMessageText ' + trader + ' 0') =>
    questEventFromNotification(notification(12, id, suffix, 'private-event'));
  const valid = candidate(ID1);
  const now = valid.dt * 1000 + 1000;
  const options = { now, catalog: { find:id=>id===ID2 } };
  const read = events=>mergeQuestProgress(events, options).operationCompletions;
  const list = read([valid, { ...valid, eventId:'other-file', items:{ raw:'private' } }, candidate(ID2)]);
  assert.strictEqual(list.length,1);
  assert.deepStrictEqual(Object.keys(list[0]).sort(),['at','id','traderId']);
  assert.strictEqual(list[0].traderId,trader);
  assert.strictEqual(list[0].at,now-1000);
  assert.ok(!JSON.stringify(list).includes(ID1));
  assert.deepStrictEqual(read([{...valid,dt:valid.dt*1000}]),list);
  for (const bad of [candidate(ID3,'successMessageText'),candidate(ID3,'successMessageText '+trader+' 1'),
      {...valid, traderId:ID3}, {...valid, dt:now-7*86400000}, {...valid, dt:now+1},
      {...valid, status:'failed'}, {...valid, type:10}, {...valid, questId:ID3}]) {
    assert.deepStrictEqual(read([bad]),[]);
  }
});

test('行动任务按每次通知去重，模板跨商人和跨轮复用都保留，只有接取与完成配对才给出接取时间', () => {
  const now = Date.now(), trader = notification().dialogId;
  const event = (type, seconds, who=trader) => {
    const suffix = type===10 ? 'description' : type===11 ? 'failMessageText' : 'successMessageText '+who+' 0';
    const obj = notification(type,ID1,suffix,'private-'+seconds);
    obj.dialogId = who;
    obj.message.dt = now - seconds*1000;
    obj.message._id = 'private-message-'+seconds;
    return questEventFromNotification(obj);
  };
  const read = events=>mergeQuestProgress(events,{now,catalog:{find:()=>null}}).operationCompletions;
  const first = event(12,50), second = event(12,45,ID2), third = event(12,20);
  const inputs = [third, event(10,30), first, second, event(10,60), {...first,eventId:'other-log'}];
  const list = read(inputs);
  assert.deepEqual(list.map(e=>[e.traderId,e.at,e.startedAt]),[
    [trader,first.dt,now-60000],[ID2,second.dt,undefined],[trader,third.dt,now-30000],
  ]);
  assert.equal(new Set(list.map(e=>e.id)).size,3);
  assert.deepEqual(read(inputs.reverse()),list);
  assert.deepEqual(read([third]).map(e=>e.id),[list[2].id]);
  assert.ok(!JSON.stringify(list).includes('private'));
  assert.ok(!JSON.stringify(list).includes(ID1));
  for(const prior of [[event(10,60,ID2)],[event(10,60),event(11,55)],[event(10,60),event(10,55)],
      [event(10,50)],[event(10,40)],[{...event(10,60),templateId:ID1+' description '+ID2+' 0'}]]) {
    assert.equal(read([...prior,first])[0].startedAt,undefined);
  }
});

test('主进程按游戏模式和转生边界回放行动通知，关闭日志或未知模式不提供候选', () => {
  const source = fs.readFileSync(path.join(__dirname,'../main.js'),'utf8');
  const now = Date.now(), cutoff = now - 60000;
  const event = (id, mode, dt) => ({
    ...questEventFromNotification(notification(12,id,'successMessageText '+notification().dialogId+' 0',id)), mode, dt,
  });
  const ctx = {settings:{quests:{logSync:true}, prestigeByMode:{pve:{cutoffTime:cutoff}}},
    questLogEvents:[event(ID1,'pve',cutoff-1),event(ID2,'pve',cutoff),event(ID3,'regular',cutoff-1),event(ID3,'unknown',cutoff)],
    ensureQuestCatalog:()=>({eventMode:ev=>ev.mode,find:()=>null}), detectPrestige:()=>null, questNameOf:()=>null,
    STARTER_QUESTS:[], appLog(){}, mergeQuestProgress, questLogProgress:null, broadcast(){}};
  const rebuild = require('node:vm').runInNewContext(source.slice(source.indexOf('function rebuildQuestLogProgress('),
    source.indexOf('const QUEST_LOG_MAX_EVENTS')) + '\nrebuildQuestLogProgress',ctx);
  rebuild();
  const { modes } = ctx.questLogProgress;
  assert.deepStrictEqual(modes.pve.operationCompletions.map(e=>e.at),[cutoff]);
  assert.deepStrictEqual(modes.regular.operationCompletions.map(e=>e.at),[cutoff-1]);
  assert.deepStrictEqual(modes.unknown.operationCompletions,[]);
  ctx.settings.quests.logSync=false;
  rebuild();
  assert.deepStrictEqual(ctx.questLogProgress.modes.pve.operationCompletions,[]);
});

test('同一会话里按事件时间切模式，不拿最后一条 Session mode 代表整段', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quest-mode-'));
  try {
    fs.writeFileSync(path.join(dir, '2026.11.15_18-00-00_1.3.0.2.1 application_000.log'), [
      '2026-11-15 18:00:00.000|1.3.0.2.1|Info|application|Session mode: Regular',
      '2026-11-15 19:00:00.000|1.3.0.2.1|Info|application|Session mode: Pve',
    ].join('\n'));
    const timeline = sessionModeTimeline(dir);
    const regularAt = new Date('2026-11-15T18:30:00').getTime() / 1000;
    const pveAt = new Date('2026-11-15T19:30:00').getTime() / 1000;
    assert.strictEqual(modeAt(timeline, regularAt), 'regular');
    assert.strictEqual(modeAt(timeline, pveAt), 'pve');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('eventId 去重；合并后当前任务 = 接取 - 完成 - 失败', () => {
  const text = JSON.stringify(notification(10, ID1, 'description', 'e1'))
    + '\n' + JSON.stringify(notification(10, ID2, 'description', 'e2'))
    + '\n' + JSON.stringify(notification(12, ID1, 'successMessageText', 'e3'))
    + '\n' + JSON.stringify(notification(11, ID3, 'failMessageText', 'e4'))
    + '\n' + JSON.stringify(notification(10, ID1, 'description', 'e1'));
  const events = parseQuestEvents(text);
  assert.strictEqual(events.length, 4);
  const p = mergeQuestProgress(events);
  assert.deepStrictEqual([...p.checked], [ID2]);
  assert.deepStrictEqual([...p.done], [ID1]);
  assert.deepStrictEqual([...p.failed], [ID3]);
});

/**
 * 2026-12-01 离线整合包（SPT）用户日志：解析器死循环把进程撑到 4GB 被杀。
 *
 * 现场 `log_2026.12.01_16-22-08_1.1.5.0.47242` 的 push-notifications 只有 16KB，
 * 却让主进程 84 秒涨到 4GB —— 表现就是"交完任务闪退"。
 *
 * 根因：SPT 服务端序列化顺序和零售版不同，`"type": "new_message"` 排在对象**最后**，
 * 前面是 `"items": [ { "upd": { ... } } ]` 这种嵌套。旧代码只往前找最近的 `{`，
 * 找到的是早就闭合的 `"upd": {`，`end` 落在 `m.index` 之前，
 * `needle.lastIndex = end` 往回跳 → 同一条反复取出 → out 数组无限增长。
 *
 * 下面用真实结构钉死：type 在最后、前面有嵌套对象、以及多条连着来。
 */
function sptNotification(type, id, suffix, eventId) {
  // 字段顺序照抄 SPT：type 必须排在 message 之后（JSON.stringify 保持插入顺序）
  return JSON.stringify({
    dialogId: '58330581ace78e27b8b10cee',
    message: {
      _id: `m-${eventId}`,
      uid: '58330581ace78e27b8b10cee',
      type,
      dt: 1796115012,
      templateId: `${id} ${suffix}`,
      text: '',
      hasRewards: true,
      rewardCollected: false,
      items: {
        stash: 'stash-1',
        data: [{
          _id: 'item-1',
          _tpl: '569668774bdc2da2298b4568',
          parentId: 'stash-1',
          slotId: 'main',
          upd: { StackObjectsCount: 1078, FireMode: { FireMode: 0 } },
        }],
      },
      maxStorageTime: 259200,
    },
    type: 'new_message',
    eventId,
  }, null, 2);
}

test('SPT 格式：type 排在对象最后（前面有嵌套对象）也要认出来', { timeout: 5000 }, () => {
  const text = sptNotification(12, ID1, 'successMessageText', 's1');
  const events = parseQuestEvents(text);
  assert.strictEqual(events.length, 1, '这条必须解析出来，不是 0 条也不是几百条');
  assert.strictEqual(events[0].status, 'completed');
  assert.strictEqual(events[0].questId, ID1);
});

test('SPT 格式：多条连着来不会死循环，也不重复计数', { timeout: 10000 }, () => {
  const items = [];
  for (let i = 0; i < 40; i++) {
    items.push(sptNotification(i % 2 ? 10 : 12, ID1, i % 2 ? 'description' : 'successMessageText', `s${i}`));
  }
  const text = items.join('\n');
  const events = parseQuestEvents(text);
  assert.strictEqual(events.length, 40, `应该正好 40 条，实际 ${events.length}（多了就是 lastIndex 往回跳）`);
  assert.strictEqual(new Set(events.map((e) => e.eventId)).size, 40, 'eventId 不许重复');
});
