'use strict';
// node scripts/import-boss-tactical-points.js <SPT 根目录> [--check]
// 服务端只读 JSON，场景解析器仅经 stdout 传回数据，不启动客户端、服务端或模组。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { validateLayer } = require('../src/tactical-points');
const project = fs.realpathSync(path.join(__dirname, '..'));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const distance = (p, q) => Math.hypot(p.x-q.x, p.y-q.y, p.z-q.z);
const sum = (arr, fn) => arr.reduce((s, v) => s + fn(v), 0);
const sceneMaps = {
  Custom: 'bigmap', shorline: 'shoreline', Woods: 'woods', Shopping_Mall: 'interchange',
  Laboratory: 'laboratory', Reserve_Base: 'rezervbase', Lighthouse: 'lighthouse', City: 'tarkovstreets',
  Sandbox: 'sandbox', Factory_Rework: 'factory4_day', Labyrinth: 'labyrinth', Terminal: 'terminal',
  Icebreaker: 'icebreaker',
};

function serverData(root) {
  const base = path.join(root, 'SPT_Runtime');
  const version = fs.readFileSync(path.join(base, 'SPT.Server.dll')).toString('latin1').match(/\d+\.\d+\.\d+-RELEASE/)?.[0];
  if (!version?.startsWith('5.0.')) throw Error('仅验证过 SPT 5.0 RELEASE 的场景字段布局');
  const dir = path.join(base, 'SPT_Data');
  const files = new Map();
  const hits = Object.fromEntries(['christmas','tree','ornament','gift','event','khorovod','PatrolWay','Waypoints','BotZone'].map(k=>[k,[]]));
  function scan(file, parse = true) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/,'');
    for (const word of Object.keys(hits)) if (new RegExp(word,'i').test(text)) hits[word].push(file);
    const value = parse && JSON.parse(text);
    files.set(file, value);
    return value;
  }
  function list(sub) {
    return fs.readdirSync(path.join(dir, sub), { withFileTypes: true }).filter(e=>!e.isSymbolicLink());
  }
  for (const f of list('configs')) if (f.isFile() && f.name.endsWith('.json')) scan('configs/'+f.name);
  for (const f of list('database/bots/types')) if (f.isFile() && f.name.endsWith('.json')) scan('database/bots/types/'+f.name, false);
  for (const f of ['base','core']) scan('database/bots/'+f+'.json', false);
  const locs = new Map();
  for (const f of list('database/locations').filter(e=>e.isDirectory())) {
    const loc = { key:f.name };
    const sub = 'database/locations/'+f.name;
    for (const item of list(sub)) {
      if (!item.isFile() || !item.name.endsWith('.json')) continue;
      const file = sub+'/'+item.name;
      if (item.name === 'base.json') loc.base = scan(file);
      else if (item.name === 'allExtracts.json') loc.all = scan(file);
      else scan(file, false);
    }
    if (loc.base) locs.set(f.name, loc);
  }
  for (const file of ['database/globals.json','database/templates/items.json','database/templates/archivedQuests.json',
    'database/templates/mainQuests.json','database/locations/base.json']) scan(file, false);
  const quests = scan('database/templates/quests.json');
  const en = scan('database/locales/global/en.json');
  const ornaments = Object.entries(en).filter(([k,v])=>k.endsWith(' Name') && /^Christmas tree ornament \(/i.test(v));
  const season = files.get('configs/seasonalevents.json');
  const loot = JSON.stringify(season.eventLoot);
  return { version, locs, hits, quests, season, fileCount:files.size, build:files.get('configs/core.json').compatibleTarkovVersion,
    ornaments:ornaments.filter(([key])=>loot.includes(key.split(' ')[0])).map(([,name])=>name) };
}

// 角色必须同时满足场景路径、序列化名称、同地图同区域的服务端配置。通用 Patrol 和 alarm 均不推断。
function classifyWay(way, spawn) {
  if (!way.active || !way.path.startsWith(way.zone+'/') || !way.points.length) return null;
  const bosses = spawn.filter(b=>b.BossZone?.split(',').includes(way.zone));
  const named = way.component === 'PatrolWayWithName';
  const gluhar = bosses.find(b=>b.BossName === 'bossGluhar');
  if (named && gluhar && way.tag === 'BossGluhar' && way.path.endsWith('/PatrolBoss')) {
    return { bossId:gluhar.BossName, role:'boss', confidence:'high' };
  }
  if (named && gluhar && way.tag === 'Scout' && /\/PatrolScout_/.test(way.path) &&
      gluhar.Supports?.some(s=>s.BossEscortType === 'followerGluharScout')) {
    return { bossId:gluhar.BossName, role:'followerGluharScout', confidence:'medium' };
  }
  if (named && way.tag === 'BossWay1' && way.path.endsWith('/Boss_Killa_way') &&
      bosses.some(b=>b.BossName === 'bossKilla')) return { bossId:'bossKilla', role:'boss', confidence:'high' };
  if (way.component === 'PatrolWay' && way.path.endsWith('/Patrol_Boss') && bosses.length === 1 &&
      bosses[0].BossName === 'bossKolontay') return { bossId:'bossKolontay', role:'boss', confidence:'medium' };
  return null;
}

function extract(loc, scenes) {
  const map = { bossStays:[], guardPosts:[], patrolRoutes:[] };
  const eventPoints = [];
  const pois = scenes.flatMap(s=>s.poi);
  const seen = new Set();
  for (const s of scenes) {
    const evidence = t => `level${s.level}#${t.gid} · ${t.path}`;
    const point = (t, name, confidence) => ({ id:`spt:${s.level}:${t.gid}`, name, position:t.position,
      source:'extracted', confidence, evidence:evidence(t) });
    for (const tree of s.trees) {
      if (seen.has(tree.gid+':'+s.level)) continue;
      seen.add(tree.gid+':'+s.level);
      const main = pois.some(p=>distance(p.position,tree.position)<1) && /\/INTERACTIVE_Light/i.test(tree.path);
      eventPoints.push({ ...point(tree, main?'活动主树':'圣诞树','high'), kind:main?'mainTree':'tree' });
    }
    for (const way of s.ways) {
      const info = classifyWay(way,loc.base.BossLocationSpawn);
      if (!info) continue;
      const guard = info.role !== 'boss';
      const role = guard?'侦察护卫':'BOSS';
      const meta = { ...info, zone:way.zone, component:way.component, tag:way.tag };
      if (way.points.length === 1) {
        const p = point(way.points[0], role+'驻留候选',info.confidence);
        map[guard?'guardPosts':'bossStays'].push({ ...meta, ...p });
      } else {
        map.patrolRoutes.push({ ...meta, id:`way:${s.level}:${way.gid}`, name:role+'巡逻', source:'extracted',
          evidence:evidence(way), points:way.points.map((t,i)=>point(t,role+'巡逻节点 '+(i+1),info.confidence)) });
      }
    }
  }
  if (pois.length !== eventPoints.filter(p=>p.kind==='mainTree').length) throw Error('主树和 AI 兴趣点无法配对 '+loc.key);
  eventPoints.sort((a,b)=>Number(b.kind==='mainTree')-Number(a.kind==='mainTree') || a.id.localeCompare(b.id));
  return { map,eventPoints };
}

function compare(detail, loc, scenes) {
  const exits = loc.all || loc.base.exits;
  const checks = scenes.flatMap(s=>s.checks);
  const doors = checks.filter(c=>c.kind.endsWith('Door'));
  const matched = doors.filter(c=>detail.locks.some(l=>c.ids.includes(l.key?.id) && distance(c.position,l.position)<1));
  const triggers = checks.filter(c=>c.kind.endsWith('ExfiltrationPoint'));
  return { exits:exits.length, overlap:exits.filter(e=>detail.extracts.some(x=>x.name===e.Name)).length,
    triggers:triggers.length, close:triggers.filter(c=>detail.extracts.some(x=>distance(c.position,x.position)<1)).length,
    doors:doors.length, matched:matched.length, locks:detail.locks.filter(l=>l.lockType==='door').length,
    missed:doors.filter(d=>!matched.includes(d)).map(c=>c.ids[0]) };
}

function questComparison(quests, tasks, byId) {
  const stats = { zones:0, objectives:0, paired:0, found:0, nearby:0, examples:[] };
  for (const task of tasks) {
    const conditions = quests[task.id]?.conditions?.AvailableForFinish || [];
    for (const obj of task.objectives) {
      if (!obj.zones?.length) continue;
      stats.objectives++;
      const c = conditions.find(c=>c.id===obj.id);
      if (!c) continue;
      stats.paired++;
      const ids = [c,...(c.counter?.conditions||[])].flatMap(c=>c.conditionType==='VisitPlace' ? [c.target] : c.zoneIds || []);
      for (const z of obj.zones) {
        stats.zones++;
        const match = (byId.get(z.map)||[]).filter(t=>t.ids.some(id=>ids.includes(id)));
        if (!match.length) continue;
        stats.found++;
        const dist = Math.min(...match.map(t=>distance(z,t.position)));
        if (dist<1) stats.nearby++;
        else if (stats.examples.length<3) stats.examples.push(`${obj.id}（${dist.toFixed(1)} 米）`);
      }
    }
  }
  return stats;
}

function build(server, unity) {
  const details = read(path.join(project,'data/maps-dump.json')).maps.map(m=>m.detail);
  const tasks = read(path.join(project,'data/quests-dump.json')).tasks;
  const layer = () => ({ schema:1, version:server.version, build:server.build, maps:{} });
  const events = layer(), tactical = layer(), rows = [], byId = new Map();
  for (const [dir,key] of Object.entries(sceneMaps)) {
    const loc = server.locs.get(key);
    const detail = details.find(d=>d.id===loc?.base._Id);
    if (!loc || !detail) throw Error('无法核对地图 ID '+key);
    const scenes = unity.scenes.filter(s=>s.scene.split('/')[3]===dir && !/_dark_|_AI_high/i.test(s.scene));
    const ai = scenes.find(s=>s.counts.BotZone);
    if (!ai) throw Error('缺少 AI 场景 '+key);
    const {map,eventPoints} = extract(loc,scenes);
    // 每日刷新表会临时移除某个 Boss。由主图快照固化图例键，不能按显示名猜归属。
    for (const route of map.patrolRoutes) {
      route.bossKey = detail.bosses.find(b=>b.boss?.id===route.bossId)?.boss.normalizedName;
    }
    events.maps[detail.id] = {eventPoints};
    tactical.maps[detail.id] = map;
    const checks = compare(detail,loc,scenes);
    byId.set(detail.id,scenes.flatMap(s=>s.checks).filter(t=>t.kind.endsWith('Trigger')));
    rows.push({key,name:detail.name,ai,trees:eventPoints,levels:scenes.filter(s=>s.trees.length).map(s=>s.level),map,
      checks,base:loc.base});
  }
  const quests = questComparison(server.quests,tasks,byId);
  const report = inventory(server,unity,rows,quests);
  return {
    'data/event-points.json':JSON.stringify(validateLayer(events,'event-points.json'),null,2)+'\n',
    'data/boss-tactical-points.json':JSON.stringify(validateLayer(tactical,'boss-tactical-points.json'),null,2)+'\n',
    'docs/spt-data-inventory.md':report,
  };
}

function inventory(server,unity,rows,q) {
  const woods = rows.find(r=>r.key==='woods');
  const sht = woods.base.BossLocationSpawn.find(b=>b.BossName==='bossKojaniy');
  const zone = woods.base.SpawnPointParams.filter(p=>p.BotZoneName===sht.BossZone);
  const ways = woods.ai.ways.filter(w=>w.zone===sht.BossZone);
  const locs = [...server.locs.values()].map(l=>l.base);
  const routes = rows.flatMap(r=>r.map.patrolRoutes);
  const byBoss = [...new Set(routes.map(r=>r.bossId))].map(id=>{
    const owned = routes.filter(r=>r.bossId===id);
    return id+'（'+owned.length+' 条，'+sum(owned,r=>r.points.length)+' 个节点）';
  });
  const tagilla = rows.find(r=>r.key==='interchange').base.SpawnPointParams.filter(p=>p.BotZoneName==='ZoneTagilla');
  const total = key=>sum(rows,r=>r.checks[key]);
  const count = field=>sum(rows,r=>r.map[field].length);
  const trees = rows.flatMap(r=>r.trees);
  const primary = trees.filter(p=>p.kind==='mainTree').length;
  const table = rows.map(r=>`| ${r.name} | ${r.key} | ${r.ai.level} / ${r.levels.join(', ')||'—'} | ${r.base.BossLocationSpawn.length} / ${r.base.SpawnPointParams.length} | ${r.ai.counts.BotZone} / ${r.ai.counts.PatrolPoint||0} | ${r.trees.length} | ${r.map.bossStays.length} / ${r.map.guardPosts.length} / ${r.map.patrolRoutes.length} |`);
  const checks = rows.map(({name,checks:c})=>`| ${name} | ${c.exits} | ${c.close} / ${c.triggers} | ${c.matched} / ${c.doors} | ${c.locks} |`);
  const configs = server.season.events.filter(o=>/christmas|khorovod/i.test(o.type)).map(o=>o.type+' '+(o.enabled?'启用':'关闭'));
  return `# SPT 5.0 数据盘点与点位来源

本次读取 SPT ${server.version}，兼容客户端 ${server.build}。共扫描 ${server.fileCount} 份服务端 JSON、Unity 构建清单中的 ${unity.locations} 个 Locations 场景，解析其中 ${unity.scenes.length} 个 AI、任务、节日或含钥匙门候选的场景。仅按地图 ID 对照 SunMap 的 ${rows.length} 张主图，排除活动变体、训练图和重复难度。没有运行游戏、加载用户档案或修改安装目录。

**本次导出**　${rows.filter(r=>r.trees.length || r.map.bossStays.length || r.map.guardPosts.length || r.map.patrolRoutes.length).length} 张图有数据。${primary} 张图共 ${trees.length} 棵圣诞树（${primary} 棵活动主树、${trees.length-primary} 棵装饰树），${count('bossStays')} 个 BOSS 驻留候选、${count('guardPosts')} 个侦察护卫站位候选、${routes.length} 条巡逻节点序列（${sum(routes,r=>r.points.length)} 个节点）。已确认的是场景位置。静态数据无法证明未惊动时的停留概率、时间、当前战局是否启用或运行时寻路轨迹。

| 地图 | 服务端目录 | AI / 树场景 level | 刷新配置 / 出生点 | BotZone / PatrolPoint | 圣诞树 | 驻留 / 护卫 / 路径 |
|---|---|---|---|---|---|---|
${table.join('\n')}

## 服务端 JSON 可直接读取

下列相对路径位于 SPT_Runtime/SPT_Data。对配置、地图、Bot 模板、任务、物品、全局参数和英文词条做不区分大小写的关键词检索。文件命中数为 ${Object.entries(server.hits).map(([k,v])=>k+' '+v.length).join('、')}。关键词命中包含子串，需回到对应字段确认用途。

- database/locations/<目录>/base.json 覆盖 ${locs.length} 个目录。BossLocationSpawn 共 ${sum(locs,b=>b.BossLocationSpawn.length)} 条，提供 BossName、BossZone、BossChance、BossEscortType、Supports。SpawnPointParams 共 ${sum(locs,b=>b.SpawnPointParams.length)} 条，可直接取 Position、Rotation、Categories、BotZoneName 与 CorePointId。OpenZones 是区域名列表。上述出生点不能证明谁驻留在哪里。
- database/bots/types/bosskojaniy.json、followerkojaniy.json、bossgluhar.json、followergluharscout.json 等提供角色模板，configs/bot.json 与 configs/location.json 提供规则。没有发现可直接逐点导出具名未惊动路径的服务端 PatrolWay 或 Waypoints 表。
- configs/seasonalevents.json 中 ${configs.join('、')}，christmasContainerIds 列出 ${server.season.christmasContainerIds.length} 个容器 ID。eventLoot 与 database/locales/global/en.json 对应 ${server.ornaments.join('、')}。configs/gifts.json、database/templates/items.json、各图 looseLoot.json 和 staticContainers.json 提供礼物、物品或掉落信息。没有把容器、彩球掉落或装饰礼盒当作树根，未确认单颗彩球固定坐标。活动实际生效还受检测开关、日期和战局控制。
- database/locations/<目录>/allExtracts.json 和 base.json 的 exits 可核对撤离名称、阵营、时间及条件。base.json 的 doors 共 ${sum(locs,b=>b.doors.length)} 条。database/templates/quests.json 的 VisitPlace.target、zoneIds 是判定区标识，任务范围仍需结合场景触发器。

## Unity 场景与筛选依据

以 EscapeFromTarkov_Data/ 为根。StreamingAssets/Windows/maps/woods_preset.bundle 是 ScenesPreset 引用表。globalgamemanagers 的 BuildSettings.scenes 关联 level 编号，globalgamemanagers.assets 的 MonoScript 解析组件类型。逐级应用 Transform 的缩放、四元数旋转、平移，保留 x、y（高度）、z。每个点的 evidence 给出 level、GameObject ID 和层级路径，source 为 extracted。high 指明确模型或具名角色，medium 指结合区域和角色推断的归属，两者均不表示遭遇概率。

- 节日树来自 NewYear_Event 下含 TreeInteractive 碰撞组件的 Christmas_Pine 模型根。主树还要求位于 INTERACTIVE_Light 下且距独立 ChristmasTreePoI 不足 1 米。${sum(unity.scenes,s=>s.trees.filter(t=>!t.active).length)} 个树根在保存的层级中未激活。静态 3D 地形没有运行游戏的活动环境逻辑，无法保证显示这些物件。使用独立覆盖层，无法据此断言一定由动态 Prefab 创建。
- 森林 level${woods.ai.level} 的 ${sht.BossName}（Shturman）与 ${sht.BossEscortType} 对应 ${sht.BossZone}。区内 ${zone.length} 个出生点中 ${zone.filter(p=>p.Categories.includes('Boss')).length} 个允许 Boss。已解析 ${ways.length} 条有效普通路线（${ways.map(w=>w.path.split('/').pop()+' ×'+w.points.length).join('、')}）。没有专属角色绑定。KojaniyTargetLoot 是战利品目标，因此森林的驻留、护卫和专属路径均留空。
- 只接受启用的 BotZone 所引用的 PatrolWay / PatrolWayWithName，再按其序列化引用顺序读取启用的 PatrolPoint。储备站 BossGluhar 与 Scout 分别匹配同区 bossGluhar 和 Supports 中的 followerGluharScout。单节点仅作驻留候选，多节点只作路线。立交桥只取 Boss_Killa_way 的 BossWay1，剔除 alarm。街区只收录同区唯一配置为 bossKolontay 的 Patrol_Boss。灯塔 BossGluhar 模板与当地刷新配置不符，AIPlaceInfoLogicZryachiy 是区域，街区 AIPlaceInfoLogicBoar 的位置未指明个体，均不做驻留标记。
- 本轮核对 ${sum(rows,r=>r.ai.ways.length)} 条有效 AI 场景巡逻配置，按角色归属收录 ${byBoss.join('、')}。Gluhar 的节点含具名侦察护卫，信息卡标明具体角色。虚线只连接同一路径的相邻节点，箭头表示场景顺序。
- 立交桥 ZoneTagilla 的 ${tagilla.length} 处出生位中有 ${tagilla.filter(p=>p.Categories.includes('Bot')).length} 处允许普通 Bot。区内 Patrol 没有角色绑定，不能据此认定为 Tagilla 的巡逻节点。其他 Boss 同样不从出生区或普通 Bot 的通用路径推断巡逻。

## 与 SunMap 快照交叉核对

仅比较 maps-dump.json 与 quests-dump.json，不回写底图。服务端撤离数优先用 allExtracts，否则用 exits。名称含内部 ID 和本地化差异，场景撤离按三维距离小于 1 米核对，钥匙门还要求钥匙模板 ID 相同。统计以 SPT 场景对象为分母，允许多个触发器对应同一位置。

| 地图 | 服务端撤离 | 撤离位置匹配 / 触发器 | 同钥匙同位置 / 带钥匙门 | SunMap 门锁 |
|---|---|---|---|---|
${checks.join('\n')}

共 ${total('close')} / ${total('triggers')} 个撤离触发器、${total('matched')} / ${total('doors')} 个带钥匙门匹配。待核门锁按钥匙 ID 分列为 ${rows.filter(r=>r.checks.missed.length).map(r=>r.name+' '+[...new Set(r.checks.missed)].join('、')).join('；')||'无'}。车尾箱不参与。

任务按任务 ID、目标 ID 配对 ${q.paired} / ${q.objectives} 个带判定区目标。已配对的 ${q.zones} 个判定区中，${q.found} 个在同图 ExperienceTrigger 或 PlaceItemTrigger 找到同名标识，${q.nearby} 个中心距离小于 1 米。待核目标示例为 ${q.examples.join('、')||'无'}。触发器原点、碰撞盒中心和多边形中心可能不同，差异不直接判为错误。

## 复现

使用 Node.js 和 Python 3（本次 UnityPy ${unity.unityPy}）。在 SunMap 根目录执行：

    node scripts/import-boss-tactical-points.js "D:\\Code\\trakov\\SPT" --check

去掉 --check 后只更新 data/event-points.json、data/boss-tactical-points.json 和本报告。脚本不启动 SPT，场景子进程使用 -B 禁止写字节码。重跑后检查数据差异与图例测试。
`;
}

function run(root, check) {
  root = fs.realpathSync(root);
  const server = serverData(root);
  const data = execFileSync('python',['-B',path.join(__dirname,'read-spt-scenes.py'),root],
    {cwd:project,windowsHide:true,maxBuffer:32*1024*1024,encoding:'utf8'});
  const outputs = build(server,JSON.parse(data));
  for (const [name,content] of Object.entries(outputs)) {
    const file = path.join(project,name);
    const dir = fs.realpathSync(path.dirname(file));
    const rel = path.relative(root,dir);
    if (dir !== path.dirname(file) || !(rel.startsWith('..'+path.sep) || path.isAbsolute(rel))) {
      throw Error('拒绝在源目录或重定向目录写入 '+name);
    }
    if (fs.existsSync(file)) {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1) throw Error('输出不能是链接 '+name);
      if (fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n') === content) continue;
    }
    if (check) throw Error('需要重新导出 '+name);
    fs.writeFileSync(file,content);
    console.log('更新 '+name);
  }
  console.log(server.version+' · '+Object.keys(outputs).length+' 份输出核验通过');
}

module.exports = { serverData, classifyWay, extract, build };
if (require.main === module) {
  const [root,flag] = process.argv.slice(2);
  if (!root || (flag && flag !== '--check')) throw Error('用法：node scripts/import-boss-tactical-points.js <SPT 根目录> [--check]');
  run(root,flag==='--check');
}
