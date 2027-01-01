'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { audit } = require('./audit-door-anchors');
const maps = require('../src/maps-data');
const { taskSpawnKey } = require('../renderer/common/fieldfix-contract');
const { orderGuideSpots } = require('../renderer/common/quest-guide-points');
const { vehicles } = require('./quest-vehicle-evidence');
const snapshot = require('../data/atlas-deltas.json');
const guides = require('../data/task-guides.json').guides;
const markedRooms = require('../src/marked-room-zones.json');
const locations = { 'ground-zero':'sandbox', factory:'factory4_day', customs:'bigmap', reserve:'rezervbase',
  'streets-of-tarkov':'tarkovstreets', 'the-lab':'laboratory', 'the-labyrinth':'labyrinth' };
const xyz = ({x,y,z}) => ({x,y,z});
const horizontal = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const diff = (a,b) => Object.fromEntries(['x','y','z'].map(k => ['d'+k,Number((b[k]-a[k]).toFixed(8))]));
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));

function triggers(c) {
  return new Set([c,...(c?.counter?.conditions || [])].flatMap(v=>[
    ...(v?.zoneIds || []), ...(['VisitPlace','LaunchFlare'].includes(v?.conditionType) ? [v.target] : []),
  ]).filter(Boolean));
}

function lootIndex(file) {
  const index = new Map();
  for (const {template:t} of read(file).spawnpointsForced || []) {
    const positions = [...(t.GroupPositions || []),{Position:t.Position}];
    for (const {Position:p,Name} of positions) {
      if (!p || !Number.isFinite(p.x+p.y+p.z)) continue;
      for (const item of t.Items.filter(i=>!i.parentId)) {
        if (!index.has(item._tpl)) index.set(item._tpl,[]);
        const group = index.get(item._tpl);
        if (!group.some(q=>distance(q.point,p)<.001)) group.push({point:p,group:Name || t.Id,item:item._tpl});
      }
    }
  }
  return index;
}

function shapeMatches(p,box) {
  const {corners,point}=box;
  if (p.outline?.length!==4 || corners.length!==8 || Math.abs((p.top+p.bottom)/2-p.y)>.04) return false;
  // 两层各四角都需一一对应，避免窄长或倾斜触发盒重复命中同一个角。
  const unmatched=p.outline.flatMap(([x,z])=>[p.top,p.bottom].map(y=>({x:x-p.x,y:y-p.y,z:z-p.z})));
  return corners.every(q=>{
    const i=unmatched.findIndex(v=>Math.abs(q.y-point.y-v.y)<.04 &&
      Math.hypot(q.x-point.x-v.x,q.z-point.z-v.z)<.05);
    if (i<0) return false;
    unmatched.splice(i,1);
    return true;
  });
}

function inspect(spt, dir, taskIds) {
  const db = path.join(spt,'SPT_Runtime/SPT_Data/database');
  const quests=read(path.join(db,'templates/quests.json'));
  const scenes=read(path.join(dir,'scenes.json'));
  let bodies;
  const {dump}=audit();
  orderGuideSpots(dump.tasks,guides);
  const catalog=new Map(maps.listMaps().map(m=>[m.id,{...m,loc:locations[m.key] || m.key}]));
  const records=[], results=[], loot=new Map();
  const used = new Set();
  const ambulance = snapshot.records.find(r=>r.source.car).objectiveId;
  const tasks=taskIds ? dump.tasks.filter(t=>taskIds.has(t.id)) : dump.tasks;
  for (const t of tasks) for (const o of t.objectives) {
    const condition=markedRooms[o.id]?.condition || o.id;
    const c=quests[t.id]?.conditions.AvailableForFinish.find(x=>x.id===condition);
    const tags=triggers(c);
    if (!o.spots?.length && !o.zones?.length) results.push({task:t.id,objective:o.id,status:'无空间记录'});
    for (const kind of ['spot','zone']) for (const p of o[kind+'s'] || []) {
      const m=catalog.get(p.map);
      const row={map:p.map,taskId:t.id,objectiveId:o.id,kind,markerId:p.markerId,label:p.label || t.name,
        original:xyz(p),confidence:'high'};
      const key=taskSpawnKey(p.map,t.id,o.id,p);
      const result={map:m.name,mapId:p.map,task:t.id,objective:o.id,kind,key,markerId:p.markerId,status:'证据不足'};
      results.push(result);
      const confirm=(target,precision,source,approach)=>{
        if (precision!=='landmark' && distance(target,p)<=.02) {
          Object.assign(result,{status:'原位已验证',source});
          return;
        }
        records.push({...row,delta:diff(p,target),precision,approach,source});
        result.status=precision==='landmark' ? '地标定位' : '精确定位';
      };
      if (kind==='zone') {
        const sameScene=scenes.filter(g=>g.map===m.loc && distance(g.point,p)<2 && shapeMatches(p,g));
        let boxes=sameScene.filter(g=>tags.has(g.tag)||tags.has(g.name));
        // 区域的中心、八个角及高低面均重合可独立验证几何，但不得由此推导新偏移。
        if (!boxes.length) boxes=sameScene.filter(g=>distance(g.point,p)<=.02);
        if (boxes.length>1) {
          const required=['plantItem','plantQuestItem','mark'].includes(o.type) ? 'PlaceItemTrigger' : 'ExperienceTrigger';
          const specific=boxes.filter(b=>b.kind===required);
          if (specific.length) boxes=specific;
        }
        if (boxes.length>1 && boxes.every(b=>distance(b.point,p)<=.02)) boxes=[boxes[0]];
        if(boxes.length!==1) {
          result.reason=!tags.size ? '目标缺少对应的 SPT 区域编号' : '触发盒形状、楼层或编号无法唯一对应';
          continue;
        }
        const box=boxes[0];
        row.original={...row.original,outline:p.outline,bottom:p.bottom,top:p.top};
        confirm(box.point,'zone',{gameObject:box.gameObject,level:box.level,trigger:box.tag||box.name});
        continue;
      }
      if(!loot.has(m.loc)) loot.set(m.loc,lootIndex(path.join(db,'locations',m.loc,'looseLoot.json')));
      const candidates=loot.get(m.loc).get(o.item)||[];
      if(o.id===ambulance) {
        bodies ||= vehicles(dir,scenes);
        const [v,next]=bodies.slice().sort((a,b)=>horizontal(p,a.center)-horizontal(p,b.center));
        if (!v || horizontal(p,v.source.car)>10 || !next || horizontal(p,next.center)<30 ||
            used.has(v) || !v.approach) {
          result.reason='救护车或接近侧待核实';continue;
        }
        used.add(v);
        const section=guides[t.id].guideHtml.split('data-marker="'+p.markerId+'"')[1].split('data-marker=')[0];
        const shots=[...section.matchAll(/data-shot="(\d+)"/g)].map(m=>m[1]+'.webp');
        const phone=candidates.filter(q=>horizontal(q.point,v.source.car)<3);
        const exact=phone.length===1 ? phone[0] : null;
        confirm(exact?.point || v.center,exact?'item':'landmark',
          {shots,item:o.item,group:exact?.group,...v.source},v.approach);
        continue;
      }
      // 双向唯一匹配。相邻候选、跨层、未关联任务物品的散落战利品均不自动吸附。
      const match=candidates.filter(q=>distance(p,q.point)<.02);
      const nearby=candidates.filter(q=>horizontal(q.point,p)<2 && (Math.abs(q.point.y-p.y)<1 || p.y===0));
      const q=match.length===1 ? match[0] : nearby.length===1 && nearby[0];
      const same=q && o.spots.filter(s=>s.map===p.map && horizontal(q.point,s)<2 && (s.y===0 || Math.abs(q.point.y-s.y)<1));
      if (!q || !match.length && (same.length!==1 || !p.markerId || !p.imageUrls?.length ||
          !c || ![c.target].flat().includes(o.item))) {
        result.reason=!candidates.length ? '无同模板 SPT 强制刷点' : '多解、跨层或截图关联不足';
        continue;
      }
      const shots=(p.imageUrls||[]).map(url=>url.split('/').pop()).filter(file=>fs.existsSync(path.join(__dirname,'../data/task-shots',file)));
      if (!match.length && !shots.length) {result.reason='缺少对应截图';continue;}
      confirm(q.point,'item',{item:o.item,group:q.group,shots});
    }
  }
  return {results,records,catalog};
}
// 清单按合并后的原始顺序保存。带 markerId 的重叠点也分别列出，未定位目标保持空白。
function checklist(results) {
  const lines=[['地图','任务 ID','目标 ID','类型','地图 ID','原始 XYZ','标记 ID','结论','核对依据或原因']];
  for (const r of results) {
    const src=r.source;
    const info=r.reason || (src?.group ? [src.item,src.group].join(' ') :
      src ? [src.level,src.gameObject,src.trigger].join(' ') : r.key ? 'atlas-deltas.json' : '未提供点或区域');
    lines.push([r.map,r.task,r.objective,r.kind,r.mapId,r.key && JSON.parse(r.key).slice(3).join(','),
      r.markerId,r.status,info.trim()]);
  }
  return lines.map(line=>line.map(v=>String(v??'').replace(/[\r\n\t]/g,' ')).join('\t')).join('\n')+'\n';
}
module.exports={inspect,checklist};
if(require.main===module) {
  const {results,records,catalog}=inspect(...process.argv.slice(2));
  const summary=[...catalog.values()].map(m=>{
    const data=results.filter(r=>r.mapId===m.id);
    return {map:m.name,spots:data.filter(r=>r.kind==='spot').length,zones:data.filter(r=>r.kind==='zone').length,
      ...Object.fromEntries(['精确定位','地标定位','原位已验证','证据不足'].map(s=>[s,data.filter(r=>r.status===s).length]))};
  });
  console.table(summary);
  console.log('无空间记录',results.filter(r=>!r.map).length);
  if(process.argv[5]) fs.writeFileSync(process.argv[5],checklist(results),{flag:'wx'});
  if(process.argv[4]) fs.writeFileSync(process.argv[4],JSON.stringify({summary,results,records},null,2),{flag:'wx'});
}
