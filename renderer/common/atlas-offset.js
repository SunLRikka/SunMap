// 偏移只作用在最后一步的投影副本。保留来源 ID 和原坐标，换版移动过的点不沿用旧微调。
const axes=['x','y','z'];
export function offsetKey(map,m) {
  if(!map || !['loose','wikiKey','wikiDoll','wikiOther','atlasContainer'].includes(m.group)) return null;
  return 'sunmap:atlas-offset:'+JSON.stringify([map,m.group,m.sourceId || m.label,m.x,m.y,m.z]);
}
export function validOffset(delta) {
  return axes.every(k=>Number.isFinite(delta?.[k]) && Math.abs(delta[k])<=100);
}
export function alignMarker(m,delta) {
  if (!validOffset(delta)) return m;
  return {...m,x:m.x+delta.x,y:(m.y??0)+delta.y,z:m.z+delta.z};
}
const offsets=new Map();
function read(key) {
  if(!offsets.has(key)) {
    try { offsets.set(key,JSON.parse(localStorage.getItem(key))); }
    catch { return null; }
  }
  return offsets.get(key);
}
export function aligned(map,m,preview) {
  const key=offsetKey(map,m);
  return key ? alignMarker(m,preview?.key===key ? preview.delta : read(key)) : m;
}
export function selectAtlasMarker(view,marker) {
  view.atlasPreview=null;
  view.atlasSelection=marker ? {detail:view.detail,marker} : null;
  if(view.scene) view.invalidate();
}
export function mountAlignment(card,view,m) {
  const key=offsetKey(view.detail?.id,m);
  if(!view.scene || !key) return;
  const panel=document.createElement('details');
  panel.className='atlas-options atlas-adjust';
  const title=document.createElement('summary');
  title.textContent='3D 微调对齐 · 米';
  panel.append(title);
  const step=document.createElement('select');
  step.setAttribute('aria-label','微调步长');
  for(const value of [.05,.1,.01]) step.add(new Option('步长 '+value+' m',String(value)));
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
    input.value=read(key)?.[k] ?? 0;
    input.setAttribute('aria-label','3D 偏移 '+k);
    input.oninput=preview;
    function nudge(sign) {
      const button=document.createElement('button');
      button.type='button';
      button.textContent=sign>0?'＋':'−';
      button.setAttribute('aria-label',k.toUpperCase()+(sign>0?' 增加':' 减少'));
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
    fields.forEach((f,i)=>{ f.value=read(key)?.[axes[i]] ?? 0; });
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
      else localStorage.setItem(key,JSON.stringify(delta));
    } catch { message.textContent='本地保存失败'; return; }
    offsets.set(key,reset?null:delta);
    view.atlasPreview=null;
    if(reset) fields.forEach(f=>{f.value=0;});
    view.invalidate();
    message.textContent=reset?'已恢复原始位置':'已保存到本机 · 仅 3D 生效';
  }
  for(const text of ['保存偏移','恢复原位','取消预览']) {
    const button=document.createElement('button');
    button.type='button'; button.textContent=text;
    button.onclick=text==='取消预览'?discard:()=>save(text==='恢复原位');
    panel.append(button);
  }
  panel.append(message);
  card.append(panel);
}
