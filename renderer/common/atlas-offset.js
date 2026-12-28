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
export function aligned(map,m) {
  const key=offsetKey(map,m);
  return key ? alignMarker(m,read(key)) : m;
}
export function mountAlignment(card,view,m) {
  const key=offsetKey(view.detail?.id,m);
  if(!view.scene || !key) return;
  const panel=document.createElement('details');
  panel.className='atlas-options atlas-adjust';
  const title=document.createElement('summary');
  title.textContent='3D 微调对齐 · 米';
  panel.append(title);
  const fields=axes.map(k=>{
    const label=document.createElement('label'), input=document.createElement('input');
    input.type='number'; input.min=-100; input.max=100; input.step=.01;
    input.value=read(key)?.[k] || 0;
    input.setAttribute('aria-label','3D 偏移 '+k);
    label.append(k==='y'?'Y 高度':k.toUpperCase(),input);
    panel.append(label);
    return input;
  });
  const message=document.createElement('div');
  function save(reset) {
    if(!view.scene || offsetKey(view.detail?.id,m)!==key) return;
    const delta=Object.fromEntries(axes.map((k,i)=>[k,fields[i].valueAsNumber]));
    if(!reset && !validOffset(delta)) { message.textContent='请输入 −100 到 100 米之间的数值'; return; }
    try {
      if(reset) localStorage.removeItem(key);
      else localStorage.setItem(key,JSON.stringify(delta));
    } catch { message.textContent='本地保存失败'; return; }
    offsets.set(key,reset?null:delta);
    if(reset) fields.forEach(f=>{f.value=0;});
    view.invalidate();
    message.textContent=reset?'已恢复原始位置':'已保存到本机 · 仅 3D 生效';
  }
  for(const text of ['保存偏移','恢复原位']) {
    const button=document.createElement('button');
    button.type='button'; button.textContent=text;
    button.onclick=()=>save(text==='恢复原位');
    panel.append(button);
  }
  panel.append(message);
  card.append(panel);
}
