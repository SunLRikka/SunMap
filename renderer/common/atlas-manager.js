import { atlasId } from './atlas-math.js';
import { atlasClient } from './atlas-client.js';

// 仅用于联网前估算，实际总数以本次清单为准。
const estimates = {"factory":1,"streets":65,"ground_zero":26,"customs":63,"woods":176,"shoreline":158,"interchange":114,"reserve":42,"lighthouse":121,"terminal":55,"labs":8,"labyrinth":4,"icebreaker":4,"end_of_line":28};
export function atlasManager(view, maps, warn, enter) {
  const el=s=>document.querySelector(s);
  const top=el('#rm-3d'), dialog=el('#atlas-confirm'), list=el('#atlas-cache');
  const clearAll=el('#atlas-clear');
  let prepared, job, pending, revision=0, switching=0, stats={}, clearing=false;
  const current=()=>atlasId(view.detail);
  const title=id=>maps().find(m=>atlasId(m)===id)?.name || id;
  const busy=()=>!!job || clearing;
  async function inspect(clear) {
    const client=atlasClient('');
    try { return (await client.read('cache',{clear})).data; }
    finally { client.close(); }
  }
  function button(text,action,disabled) {
    const b=document.createElement('button');
    b.type='button'; b.textContent=text; b.disabled=disabled;
    b.onclick=action;
    return b;
  }
  function paint() {
    const here=current();
    top.textContent=job ? job.percent+'%' : '3D';
    top.setAttribute('aria-busy',String(!!job));
    top.title=job ? title(job.id)+' · 3D '+(job.offline?'本地加载':'后台加载')+' '+job.percent+'%' :
        prepared?.id===here ? '3D 已就绪，点击切换' : '打开三维地图';
    top.setAttribute('aria-label',top.title);
    if(prepared?.id===here) top.dataset.ready='1';
    else delete top.dataset.ready;
    clearAll.disabled=busy();
    if(!list.closest('details').open) return;
    list.replaceChildren();
    for (const entry of maps()) {
      const id=atlasId(entry);
      if (!id) continue;
      const row=document.createElement('div'), text=document.createElement('span');
      const cached=stats[id], loaded=prepared?.id===id || here===id && view.scene;
      row.dataset.atlas=id;
      const state=job?.id===id?'加载中 '+job.percent+'%':cached?.ready?'已缓存':loaded?'已装配':cached?'部分缓存':'未缓存';
      const bytes=cached?.bytes || 0;
      text.textContent=entry.name+' · '+state+' · '+(bytes<1048576? Math.ceil(bytes/1024)+' KB':(bytes/1048576).toFixed(1)+' MB');
      row.append(text,button('提前预加载',()=>start(id,false,false),busy() || !!cached?.ready || !!loaded),
        button('清理',()=>remove(id),busy() || !(bytes || loaded)));
      list.append(row);
    }
  }
  async function refresh() {
    const token=++revision;
    try {
      const data=await inspect();
      if(token===revision) { stats=data; paint(); }
      return data;
    } catch(error) { warn('缓存状态不可用 · '+error.message); }
  }
  function discard() {
    prepared?.dispose();
    prepared=null;
  }
  async function remove(id) {
    if(busy()) return;
    if(!await appDialog.confirm('清理'+(id?title(id):'全部地图')+'的 3D 缓存？保留卫星图与个人微调。') || busy()) return;
    clearing=true; switching++; revision++;
    paint();
    try {
      if(!id || prepared?.id===id) discard();
      await inspect(id || '*');
      if(!id || id===current()) view.refreshRouteTerrain?.();
      await refresh();
    } catch(error) { warn('清理失败 · '+error.message); }
    finally { clearing=false; paint(); }
  }
  function activate() {
    const scene=prepared;
    if(!scene || current()!==scene.id) return;
    prepared=null;
    paint();
    enter(scene);
  }
  async function start(id,offline,automatic) {
    if(busy()) return;
    discard();
    el('#atlas-notice').hidden=true;
    const token=++switching;
    const controller=new AbortController();
    job={id,controller,offline,percent:0};
    paint();
    try {
      const {prepareScene}=await import('./atlas-prepare.js');
      prepared=await prepareScene(id,offline,controller.signal,percent=>{
        if(job?.id===id && job.percent!==percent){ job.percent=percent; paint(); }
      });
      if(current()===id) view.refreshRouteTerrain?.();
      if (offline && current()===id && switching===token) activate();
      else {
        const action=current()===id ? activate : null;
        warn(title(id)+' 3D 地图已就绪'+(action?'，点击切换':'，切回该图后点 3D')+
          (prepared.persisted?'':'（磁盘缓存空间不足，仅本次可用）'),action);
      }
    } catch(error) {
      if(!controller.signal.aborted) {
        if(error.invalidCache) {
          if(!automatic && current()===id && switching===token) offerDownload(id,true);
        } else warn(title(id)+' 3D 加载失败，再点 3D 重试 · '+error.message);
      }
    } finally {
      job=null;
      paint();
      await refresh();
    }
  }
  async function request(automatic=false) {
    const id=current();
    if(!id || clearing || view.scene) return;
    if(prepared?.id===id) return activate();
    if(job) return warn(title(job.id)+' 3D 正在后台加载 · '+job.percent+'%');
    const token=++switching;
    const data=await refresh();
    if(token!==switching || id!==current() || busy()) return;
    if(data?.[id]?.ready || data?.[id]?.checkLocal) return start(id,true,automatic);
    if(automatic) return;
    offerDownload(id,!!data?.[id]);
  }
  function offerDownload(id,partial) {
    pending=id;
    el('#atlas-estimate').textContent=title(id)+(partial?' · 本地缓存不完整':'')+' · 预计 '+(estimates[id] || '若干')+' 个区块。下载和装配可能需要几分钟，期间可继续使用 2D 地图。';
    dialog.showModal();
  }
  el('#atlas-start').onclick=()=>{
    const id=pending;
    dialog.close();
    if (id===current()) void start(id,false,false);
  };
  el('#atlas-cancel').onclick=()=>dialog.close();
  clearAll.onclick=()=>remove(null);
  list.closest('details').addEventListener('toggle',()=>{ if(list.closest('details').open) void refresh(); });
  el('#settings-dialog').addEventListener('toggle',()=>{ if(list.closest('details').open) void refresh(); });
  window.addEventListener('pagehide',()=>{ job?.controller.abort(); discard(); });
  return {request, cancelSwitch() { switching++; if(dialog.open) dialog.close(); paint(); },paint};
}
