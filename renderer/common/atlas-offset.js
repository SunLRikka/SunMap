import { taskSpawnKey } from './fieldfix-contract.js';

// 只给运行时副本附身份，校正表与本机微调都不能改写原始坐标或换版后的点。
const axes=['x','y','z'];
export function offsetKey(map,m) {
  if (map && m.deltaKey && m.map === map) return 'sunmap:atlas-task:' + m.deltaKey;
  if(!map || !['loose','wikiKey','wikiDoll','wikiOther','atlasContainer'].includes(m.group)) return null;
  return 'sunmap:atlas-offset:'+JSON.stringify([map,m.group,m.sourceId || m.label,m.x,m.y,m.z]);
}
export function validOffset(delta) {
  return axes.every(k=>Number.isFinite(delta?.[k]) && Math.abs(delta[k])<=100);
}
export function alignMarker(m,delta) {
  if (!validOffset(delta)) return m;
  const point={...m,x:m.x+delta.x,y:(m.y??0)+delta.y,z:m.z+delta.z};
  if (m.outline) point.outline=m.outline.map(([x,z])=>[x+delta.x,z+delta.z]);
  for (const k of ['top','bottom']) if (Number.isFinite(m[k])) point[k]=m[k]+delta.y;
  return point;
}
const offsets=new Map();
function read(key) {
  if(!offsets.has(key)) {
    try { offsets.set(key,JSON.parse(localStorage.getItem(key))); }
    catch { return null; }
  }
  return offsets.get(key);
}
export function deltaAxes(delta) {
  const value = {x:delta?.dx, y:delta?.dy, z:delta?.dz};
  return validOffset(value) ? value : null;
}

const versions = new Map();
export function checkAtlasSectors(map, sectors) {
  if (map && sectors?.length) versions.set(map,new Map(sectors.map(s=>[s.id,s.sha256])));
}
export function activeDelta(p) {
  const row=p.atlasDelta, src=row?.source, hashes=versions.get(p.map);
  return src?.sector && hashes && hashes.get(src.sector)!==src.sha256 ? null : row;
}

export function attachTaskDeltas(tasks, snapshot) {
  const index = new Map();
  const identity=(map,id,objective,kind,p) => {
    const key=taskSpawnKey(map,id,objective,p);
    return kind==='zone' ? JSON.stringify([key,kind,p.bottom,p.top,p.outline]) : key;
  };
  for (const row of [1,2].includes(snapshot?.schema) && Array.isArray(snapshot.records) ? snapshot.records : []) {
    if (!row?.original || row.confidence !== 'high' || !row.source || !deltaAxes(row.delta)) continue;
    const key = identity(row.map,row.taskId,row.objectiveId,row.kind,row.original);
    const id=JSON.stringify([key,row.markerId]);
    index.set(id,index.has(id) ? null : row);
  }
  for (const task of tasks) for (const o of task.objectives || []) {
    if (!o?.id) continue;
    for (const kind of ['spot','zone']) {
      const field=kind+'s';
      if (!o[field]?.length) continue;
      const keys=o[field].map(p=>identity(p.map,task.id,o.id,kind,p));
      const distinct=new Set(keys).size===keys.length;
      o[field]=o[field].map((p,i)=>{
        const id=JSON.stringify([keys[i],p.markerId]);
        // 兼容原有本机存档。只有同一目标下重合的标记才需要额外区分。
        const unique=distinct || keys.indexOf(keys[i])===keys.lastIndexOf(keys[i]);
        const deltaKey=unique ? keys[i] : id;
        const row=index.get(id);
        const atlasDelta=row && row.markerId===p.markerId && (!o.item || !row.source.item || o.item===row.source.item) ? row : null;
        return {...p,deltaKey,atlasDelta};
      });
    }
  }
}

function manual(key) {
  const value=read(key);
  return deltaAxes(value) || (validOffset(value) ? value : null);
}
function saved(key,m) {
  return manual(key) || deltaAxes(activeDelta(m)?.delta);
}

export function aligned(map,m,preview) {
  const key=offsetKey(map,m);
  return key ? alignMarker(m,preview?.key===key ? preview.delta : saved(key,m)) : m;
}

export function routeTarget(map,point,enabled) {
  if (!enabled) return point;
  const target = aligned(map,point);
  if (target===point) return point;
  const approach=activeDelta(point)?.approach;
  const stop=approach && !manual(offsetKey(map,point)) && axes.every(k=>Number.isFinite(approach[k])) &&
    Math.hypot(approach.x-target.x,approach.y-target.y,approach.z-target.z)<6 ? approach : target;
  return { ...target, x:stop.x,y:stop.y,z:stop.z, original:{x:point.x,y:point.y,z:point.z} };
}

export function selectAtlasMarker(view,marker) {
  view.atlasPreview=null;
  view.atlasSelection=marker ? {detail:view.detail,marker} : null;
  if(view.scene) view.invalidate();
}
export function mountAlignment(card,view,m,changed) {
  const key=offsetKey(view.detail?.id,m);
  if(!view.scene || !key) return;
  const panel=document.createElement('details');
  panel.className='atlas-options atlas-adjust';
  const title=document.createElement('summary');
  const row=activeDelta(m);
  title.textContent='3D 微调对齐 · 米' + (row ? ' · 内置校正' : '');
  panel.append(title);
  if (m.atlasDelta) {
    const hint = document.createElement('div');
    hint.textContent = !row ? '模型区块已更新，内置校正待复核。' :
      '高置信度 · ' + (row.precision==='landmark' ? '地标定位，标在救护车上，导航到车旁。手机在车内的精确位置未确认。' :
      row.precision==='zone' ? 'SPT 触发区域。' : '任务物品位置与 SPT 刷点一致。') + '本机微调优先。';
    panel.append(hint);
  }
  const step=document.createElement('select');
  step.setAttribute('aria-label','微调步长');
  for(const value of [.05,.1,.01]) step.add(new Option('步长 '+value+' m',String(value)));
  step.title='每次微调的距离（米）';
  panel.append(step);
  const message=document.createElement('div');
  const active=()=>view.scene && panel.isConnected && !card.classList.contains('hidden') && offsetKey(view.detail?.id,m)===key;
  const values=()=>Object.fromEntries(axes.map((k,i)=>[k,fields[i].valueAsNumber]));
  function preview() {
    if(!active()) return;
    const delta=values();
    const valid=validOffset(delta);
    view.atlasPreview=valid ? {key,delta} : null;
    message.textContent=valid?'预览中 · 尚未保存':'请输入 −100 到 100 米之间的数值';
    view.invalidate();
  }
  const fields=axes.map(k=>{
    const row=document.createElement('div'), input=document.createElement('input');
    row.className='atlas-axis';
    input.type='number'; input.min=-100; input.max=100; input.step=step.value;
    input.value=saved(key,m)?.[k] ?? 0;
    input.setAttribute('aria-label','3D 偏移 '+k);
    input.oninput=preview;
    function nudge(sign) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent=sign>0?'＋':'−';
      button.setAttribute('aria-label',k.toUpperCase()+(sign>0?' 增加':' 减少'));
      button.title=button.getAttribute('aria-label');
      button.onclick=()=>{
        if(!Number.isFinite(input.valueAsNumber)) return;
        input.value=Math.min(100,Math.max(-100,Math.round((input.valueAsNumber+sign*Number(step.value))*100)/100));
        preview();
      };
      return button;
    }
    row.append(k==='y'?'Y 高度':k.toUpperCase(),nudge(-1),input,nudge(1));
    panel.append(row);
    return input;
  });
  step.onchange=()=>fields.forEach(f=>{ f.step=step.value; });
  function discard() {
    if(!active()) return;
    view.atlasPreview=null;
    fields.forEach((f,i)=>{ f.value=saved(key,m)?.[axes[i]] ?? 0; });
    message.textContent='';
    view.invalidate();
  }
  panel.ontoggle=()=>{ if(!panel.open) discard(); };
  function save(reset) {
    if(!active()) return;
    const delta=values();
    if(!reset && !validOffset(delta)) { message.textContent='请输入 −100 到 100 米之间的数值'; return; }
    try {
      if(reset) localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify({dx:delta.x,dy:delta.y,dz:delta.z}));
    } catch { message.textContent='本地保存失败'; return; }
    offsets.set(key,reset?null:delta);
    view.atlasPreview=null;
    if(reset) fields.forEach((f,i)=>{ f.value=saved(key,m)?.[axes[i]] ?? 0; });
    view.invalidate();
    changed?.();
    message.textContent=reset?'已恢复默认位置':'已保存到本机';
  }
  const resetLabel=m.atlasDelta?'恢复内置校正':'恢复原位';
  for(const text of ['保存偏移',resetLabel,'取消预览']) {
    const button=document.createElement('button');
    button.type='button'; button.textContent=text;
    button.onclick=text==='取消预览'?discard:()=>save(text===resetLabel);
    panel.append(button);
  }
  panel.append(message);
  card.append(panel);
}
