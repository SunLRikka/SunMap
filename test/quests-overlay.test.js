'use strict';

/**
 * 任务补录层（data/quests-overlay.json）：
 *   1) 合并逻辑（src/quests-data.js#applyQuestsOverlay）：追加、按名去重、坏文件静默跳过
 *   2) 接线：app://data/quests-dump.json 协议口 + ensureQuestTasks 都要合
 *   3) 数据体检：补录任务的 zones 地图 id 必须是有底图的图、坐标必须落在图 bounds 内
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const questsData = require('../src/quests-data');

const overlay = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quests-overlay.json'), 'utf8'));
const dump = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quests-dump.json'), 'utf8'));
const mapsDump = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'maps-dump.json'), 'utf8'));

test('任务快照跨页面间隔至少三秒，暂时失败退避，限流或繁忙立即停止', async () => {
  const { createWikiReader } = require('../tools/fetch-quests-overlay');
  for (const status of [429, 503]) {
    const waits = [], codes = [200, 502, 200, status];
    const read = createWikiReader(async () => new Response('page', { status: codes.shift() }), ms => waits.push(ms));
    assert.equal(await read('list'), 'page');
    assert.equal(await read('detail'), 'page');
    await assert.rejects(read('map'), /暂停抓取/);
    assert.deepEqual(waits, [3000, 6000, 3000]);
  }
});

test('新赛季补录物品用中文名，上游已有的名称不被覆盖', () => {
  const knife = overlay.tasks.find(t => t.name.endsWith(' - The Mark')).objectives[0].itemIds[0];
  const box = overlay.tasks.find(t => t.name === 'No One Walks Away from This Business').objectives[2].item;
  const snapshot = { items: {}, tasks: [] };
  questsData.applyQuestsOverlay(snapshot, path.join(ROOT, 'data'));
  assert.equal(snapshot.items[knife], '杀手的刀');
  assert.equal(snapshot.items[box], 'Ragman 的货箱');
  snapshot.items[knife] = '上游物品名';
  questsData.applyQuestsOverlay(snapshot, path.join(ROOT, 'data'));
  assert.equal(snapshot.items[knife], '上游物品名');
});

test('1.4 任务跨图点位、前置、指示器、埋藏和击杀数量', () => {
  const line = overlay.tasks.filter(t => t.name.startsWith('The Guiding Hand - '));
  const ragman = overlay.tasks.find(t => t.name === 'No One Walks Away from This Business');
  assert.equal(line.length, 6);
  assert.ok(line.every(t => t.wiki.startsWith('https://escapefromtarkov.fandom.com/wiki/')));
  const trails = line.find(t => t.name.endsWith('Trails'));
  assert.equal(line.filter(t => t.requires.includes(trails.id)).length, 4);
  assert.equal(new Set(trails.objectives.flatMap(o=>o.maps)).size,3);
  const objectives = [...line,ragman].flatMap(t=>t.objectives);
  assert.equal(objectives.length,20);
  const locations = objectives.flatMap(o => [...o.zones,...o.spots]);
  assert.equal(locations.length,12);
  assert.ok(locations.every(p => [p.x, p.y, p.z].every(Number.isFinite)));
  assert.ok(objectives.flatMap(o => o.zones).every(p => p.bottom < p.y && p.top > p.y));
  assert.equal(new Set(locations.map(p => [p.map,p.x,p.z].join('/'))).size,12);
  assert.deepEqual(objectives.filter(o=>o.type==='shoot').map(o=>o.count).sort((a,b)=>a-b),[2,3,3,3,3,10]);
  assert.deepEqual(ragman.objectives.slice(0,2).map(o=>[o.type,o.itemTotal]),[['mark',1],['mark',1]]);
  assert.equal(ragman.objectives[2].requiredKeys[0].length,1);
  assert.equal(ragman.objectives[2].item,ragman.objectives[3].item);
  assert.equal(line.flatMap(t=>t.objectives).filter(o=>o.type==='plantItem' && o.itemTotal===1).length,3);
});

test('Ragman 货箱任务按实测通知 ID 匹配 PvE，发放三件仅需分图各标一处', () => {
  const { questEventFromNotification, mergeQuestProgress } = require('../src/quest-events');
  const id = '6afff81825e7cd0e1237ed7f';
  const marker = '5991b51486f77447b112d44f';
  const started = questEventFromNotification({ type: 'new_message', message: {
    type: 10, templateId: id + ' description', items: Array.from({ length: 3 }, () => ({ _tpl: marker })),
  } });
  const snapshot = { tasks: [] };
  questsData.applyQuestsOverlay(snapshot, path.join(ROOT, 'data'));
  const catalog = questsData.createQuestCatalog(snapshot.tasks);
  const task = catalog.forMode('pve', {}).find(t => t.id === started.questId);
  assert.ok(mergeQuestProgress([started]).checked.has(task.id));
  const maps = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps-dump.json'))).maps;
  const [customs, shoreline, box, hand, kills] = task.objectives;
  assert.equal(started.items.length, 3);
  assert.match(task.hints.join(''), /发放 3 .*共需 2/);
  for (const [obj, map, exit] of [[customs, '海关', '拖车停车场'], [shoreline, '海岸线', '通往海关的路']]) {
    const detail = maps.find(m => m.detail.name === map).detail;
    assert.deepEqual(obj.maps, [detail.id]);
    assert.deepEqual(obj.itemIds, [marker]);
    assert.equal(obj.itemTotal, 1);
    const pos = detail.extracts.find(e => e.faction === 'pmc' && e.name === exit).position;
    const [zone] = obj.zones;
    assert.ok(Math.hypot(zone.x - pos.x, zone.z - pos.z) < 20 && Math.abs(zone.y - pos.y) < 2);
  }
  assert.equal(box.item, hand.item);
  assert.deepEqual(box.requiredKeys, [['5a0eb6ac86f7743124037a28']]);
  assert.deepEqual(kills.maps, shoreline.maps);
  assert.match(kills.text, /别墅区和疗养院合计击杀 10 名 Scav/);
  assert.equal(kills.count, 10);
});

test('中文 Wiki 多标记链接按说明、楼层和坐标区分同图任务点', () => {
  const {parseDetail,objectiveMarkers} = require('../tools/fetch-quests-overlay');
  const id='a'.repeat(24), b='b'.repeat(24);
  const [card] = parseDetail('<div class="task-og-card"><div class="task-og-name">目标</div>' +
    '<a href="/map/'+id+'?marker='+id+'%2C'+b+'"></a><div data-floor-key="1">' +
    '<span data-marker-x="1" data-marker-y="2"></span><span data-marker-x="3" data-marker-y="4"></span>').cards;
  assert.equal(card.mapId,id);
  assert.deepEqual(objectiveMarkers(card),[]);
  const marker={id:b,description:'目标\n需钥匙',floor_key:'1',x:3,y:4};
  assert.deepEqual(objectiveMarkers(card,[marker,{...marker,id,x:1,y:2,description:'其他'}]),[{x:3,y:4}]);
  assert.deepEqual(objectiveMarkers(card,[{...marker,floor_key:'2'}]),[]);
});

test('室外目标用同层最近标定点估算高度，缺少高度时不写入无效范围', () => {
  const { buildZone } = require('../tools/fetch-quests-overlay');
  const entry = mapsDump.maps.find(m => m.detail.key === 'woods');
  const [x, z] = entry.detail.bounds[0];
  const cal = { width: 20, height: 30, transform: () => ({ x, z }), validation: [
    { sourceFloor: '-1', x, z, y: -8 }, { sourceFloor: '1', x: x + 10, z, y: 1 },
    { sourceFloor: '1', x: x + 2, z, y: 5 },
  ] };
  const skipped = [];
  const zone = () => buildZone(entry, cal, '1', 2, 3, 20, 30, skipped, '森林');
  assert.deepEqual([zone().bottom, zone().y, zone().top], [3, 5, 7]);
  cal.validation = [];
  assert.equal(zone(), null);
  assert.match(skipped[0], /高度/);
});

test('补录层合并：追加 + 按任务名去重 + 幂等', () => {
  const d1 = JSON.parse(JSON.stringify(dump));
  const before = d1.tasks.length;
  const r1 = questsData.applyQuestsOverlay(d1, path.join(ROOT, 'data'));
  assert.ok(r1.applied > 0, '真实数据里应有任务被合入');
  assert.strictEqual(d1.tasks.length, before + r1.applied);

  // 再合一次：同名全跳过（幂等）
  const r2 = questsData.applyQuestsOverlay(d1, path.join(ROOT, 'data'));
  assert.strictEqual(r2.applied, 0, '重复合并不能追加第二条');
  assert.strictEqual(d1.tasks.length, before + r1.applied);

  // 用户点名的两条必须在
  const names = new Set(d1.tasks.map((t) => t.name));
  assert.ok(names.has('真实评价'), '缺「真实评价」（BTR 司机）');
  assert.ok(names.has('圈地行动'), '缺「圈地行动」（Skier）');
});

test('补录层合并：同一个 id 只能有一条（只按名字去重会漏三条）', () => {
  const d = JSON.parse(JSON.stringify(dump));
  questsData.applyQuestsOverlay(d, path.join(ROOT, 'data'));

  // 1) 合并后 id 必须唯一 —— 重复 id 会让 Set<id> 的勾选一次勾两条、
  //    `tasks.find(id)` 只返回第一条（任务列表看着像"没按等级排序"）
  const seen = new Map();
  for (const t of d.tasks) seen.set(t.id, (seen.get(t.id) || 0) + 1);
  const dup = [...seen].filter(([, n]) => n > 1);
  assert.deepStrictEqual(dup, [], `有 ${dup.length} 个任务 id 重复：${dup.slice(0, 5).map(([id, n]) => `${id}×${n}`).join('、')}`);

  // 2) 具体那三条"换了个写法的同一个任务"：dump 的版本留下，补录的不许再进来
  const pairs = [
    ['67e993b1ac26bf29380a320b', '天降大礼 [PVP ZONE]', '天降大礼（PVP）'],
    ['5d25e29d86f7740a22516326', '生存者之路 -  雕鸮', '生存者之路 - 雕鸮'],
    ['5d25e44f86f77443e625e385', '猎人之路 - 蒸发密令 - 1', '猎人之路 - 蒸发密令'],
  ];
  for (const [id, dumpName, overlayName] of pairs) {
    const got = d.tasks.filter((t) => t.id === id).map((t) => t.name);
    assert.deepStrictEqual(got, [dumpName], `${id} 期望只留 dump 的「${dumpName}」，实际 ${JSON.stringify(got)}（补录的「${overlayName}」不该进来）`);
  }

  // 3) 名字比较要去空白：补录里「生存者之路 - 雕鸮」和 dump 的「生存者之路 -  雕鸮」只差一个空格
  const d2 = JSON.parse(JSON.stringify(dump));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qov2-'));
  const only = { tasks: [{ id: 'x-space', name: (dump.tasks.find((t) => t.id === '5d25e29d86f7740a22516326') || {}).name.replace(/\s+/g, ' ') }] };
  fs.writeFileSync(path.join(tmp, 'quests-overlay.json'), JSON.stringify(only));
  const r = questsData.applyQuestsOverlay(d2, tmp);
  assert.strictEqual(r.applied, 0, '只差空格的同名任务不该被当成新任务补录进来');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('补录层合并：坏文件 / 缺文件静默跳过，不影响主数据', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qov-'));
  const d = JSON.parse(JSON.stringify(dump));
  // 缺文件
  let r = questsData.applyQuestsOverlay(d, dir);
  assert.strictEqual(r.applied, 0);
  // 坏文件
  fs.writeFileSync(path.join(dir, 'quests-overlay.json'), '{oops');
  r = questsData.applyQuestsOverlay(d, dir);
  assert.strictEqual(r.applied, 0, '坏 JSON 要静默跳过');
  assert.strictEqual(d.tasks.length, dump.tasks.length, '主数据不能被弄脏');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('补录层接线：app:// 协议口和 ensureQuestTasks 都要合并', () => {
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.match(main, /rel === 'data\/quests-dump\.json'/, 'app://data/quests-dump.json 要走合并后的响应');
  assert.match(main, /mergedQuests\(\)/, '协议口要用 mergedQuests()');
  assert.match(main, /mergedQuestsBuffer = null/, '任务快照每日重抓后要作废缓存');
  assert.match(main, /function ensureQuestTasks\([^]*?ensureQuestCatalog\(\)\.forMode\(mode, settings\)/);
  assert.match(main, /function ensureQuestCatalog\(\)[^]*?applyQuestsOverlay/, '主进程任务表懒加载也要合补录');
  const qd = fs.readFileSync(path.join(ROOT, 'src', 'quests-data.js'), 'utf8');
  assert.match(qd, /function applyQuestsOverlay\(/, '合并函数应在 src/quests-data.js');
  // mergedQuests 与 mergedDump 同款：渲染层 app://data/quests-dump.json 拿到的必须是合并结果
  const mapJs = fs.readFileSync(path.join(ROOT, 'renderer', 'map.js'), 'utf8');
  assert.ok(mapJs.includes("fetch('app://data/quests-dump.json')"), '渲染层确实从协议口拿任务数据（口径变了这里要跟着改）');
});

test('补录数据体检：zones 的地图都有底图、坐标落在 bounds 内', () => {
  const mapById = new Map(mapsDump.maps.map((m) => [m.id, m]));
  let zones = 0;
  const problems = [];
  for (const t of overlay.tasks) {
    assert.ok(t.name && Array.isArray(t.objectives), `${t.name} 结构不对`);
    for (const m of t.maps || []) {
      assert.ok(mapById.has(m), `${t.name} 引用了没有底图的地图 ${m}`);
    }
    for (const o of t.objectives) {
      for (const z of o.zones || []) {
        zones++;
        const entry = mapById.get(z.map);
        if (!entry) { problems.push(`${t.name}: 未知地图 ${z.map}`); continue; }
        const d = entry.detail;
        const [[c1x, c1z], [c2x, c2z]] = d.bounds;
        const lo = Math.min(c1x, c2x), hi = Math.max(c1x, c2x);
        const zlo = Math.min(c1z, c2z), zhi = Math.max(c1z, c2z);
        if (z.x < lo - 50 || z.x > hi + 50 || z.z < zlo - 50 || z.z > zhi + 50) {
          problems.push(`${t.name} / ${o.text.slice(0, 16)}: (${z.x}, ${z.z}) 出界`);
        }
        for (const p of z.outline || []) {
          if (!Array.isArray(p) || p.length !== 2 || ![p[0], p[1]].every(Number.isFinite)) {
            problems.push(`${t.name} / ${o.text.slice(0, 16)}: outline 坏点 ${JSON.stringify(p)}`);
            break;
          }
        }
      }
    }
  }
  assert.ok(zones > 20, `落点数量异常（${zones}），抓取可能坏了`);
  assert.deepStrictEqual(problems, [], problems.join('\n'));
});

test('补录数据体检：用户点名的任务落点要落在正确地图上', () => {
  const t = overlay.tasks.find((x) => x.name === '圈地行动');
  assert.ok(t, '没有圈地行动');
  const lighthouse = '5704e4dad2720bb55b8b4567';
  assert.ok(t.maps.includes(lighthouse), '圈地行动应在灯塔');
  const withZones = t.objectives.filter((o) => o.zones.length);
  assert.strictEqual(withZones.length, 3, '三个装摄像头目标都要有落点');
  assert.ok(
    withZones.every((o) => o.zones.every((z) => z.map === lighthouse)),
    '落点必须都在灯塔'
  );
  // 物品：WIFI摄像头（5b4391a586f7745321235ab2），数量 3
  const cam = t.objectives.find((o) => o.itemIds.length);
  assert.ok(cam, '装摄像头目标要挂上物品 id');
  assert.strictEqual(cam.itemIds[0], '5b4391a586f7745321235ab2', '物品 id 应是 WIFI摄像头');
  assert.strictEqual(cam.itemTotal, 3, '数量应为 3');
  // 类型：plantItem 让「本图要带」能统计到
  assert.strictEqual(cam.type, 'plantItem', '带物品目标要用 plantItem 类型');
});
