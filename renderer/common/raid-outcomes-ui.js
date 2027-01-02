import { outcomeNames, escaped, raidExits, exitCandidate, raidBook, outcomeRecord, outcomeStats } from './raid-outcomes.js';

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}
function button(cls, text, click) {
  const b = el('button',cls,text);
  b.type = 'button';
  b.onclick = click;
  return b;
}
function choose(cls, label, pairs) {
  const s = el('select',cls);
  s.setAttribute('aria-label',label);
  for (const [id,text] of pairs) s.add(new Option(text,id));
  return s;
}
const stamp = at => new Date(at).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const coords = p => [p.x,p.y,p.z].map(n=>n.toFixed(1)).join(' / ');
const faction = f => f === 'shared' ? '共用' : f?.toUpperCase() || '未知阵营';

export function mountOutcomes(host, {records,maps,api,selectRaid,updated}) {
  const mode = records.mode;
  const book = raidBook(localStorage,mode);
  const mapName = id=>maps.get(id)?.name || '未知地图';
  const jump = (id,p,reviewPoint)=>api.gotoMap({id,x:p.x,y:p.y,z:p.z,reviewPoint});
  const summary = el('details','fr-stats');
  const title = el('summary');
  const map = choose('fr-stats-map','统计地图',[['','全部地图'],...[...maps].map(([id,m])=>[id,m.name])]);
  const role = choose('fr-stats-role','统计角色',[['','全部角色'],['pmc','PMC'],['scav','Scav']]);
  const counts = el('div','fr-totals');
  const grid = el('div','fr-outcomes-grid');
  const note = el('small');
  const editor = el('section','fr-ending');
  const raids = new Map(records.raids.map(r=>[r.id,r]));
  const archived = el('details','fr-stats-archive');
  summary.append(title,map,role,counts,note,grid,archived);
  host.replaceChildren(summary,editor);
  host.hidden=false;

  function stats() {
    const s = outcomeStats(book,records.raids,maps,map.value,role.value);
    const n = s.survived + s.runthrough + s.death + s.mia;
    title.textContent='撤离与死亡统计　已核对 '+n+' 局 · 撤离 '+(s.survived+s.runthrough)+' · 阵亡 '+s.death;
    counts.replaceChildren(...Object.entries({...outcomeNames,pending:'待核对',transit:'转移'}).map(([key,label])=>{
      const cell=el('span','',label+' ');
      cell.append(el('b','',s[key]));
      return cell;
    }));
    note.textContent='按当前模式的本机记录统计。撤离次数含匆匆逃离，出口未明 '+s.unknownExit+' 局。待核对和转移均不计入。';
    const exits = el('div','fr-exit-counts'), deaths=el('div','fr-death-list');
    exits.append(el('h3','','各撤离点 · 次数'));
    deaths.append(el('h3','','阵亡位置 · 截图坐标'));
    for (const {mapId,exit,count} of s.exits) {
      if (!map.value && !count) continue;
      const row=el('div','fr-result-row');
      const name=[!map.value && mapName(mapId),exit.name,faction(exit.faction)].filter(Boolean).join(' · ');
      const link=button('',name,()=>jump(mapId,exit.position,'exit'));
      link.disabled=!exit.position;
      row.append(link,el('b','',count));
      exits.append(row);
    }
    if (exits.children.length===1) exits.append(el('small','','暂无已确认出口。选择地图可查看零次的出口。'));
    if (!s.deaths.length) deaths.append(el('small','','暂无已确认的阵亡记录。'));
    for (const r of s.deaths) {
      const row=el('div','fr-result-row');
      const caption=stamp(r.start)+' · '+mapName(r.mapId)+' · '+faction(r.role);
      const visit=button('',caption,()=>selectRaid(r.id));
      if (!raids.has(r.id)) visit.disabled=true;
      row.append(visit,r.point ? button('',coords(r.point),()=>jump(r.mapId,r.point,'death')) : el('small','','未标位置'));
      deaths.append(row);
    }
    grid.replaceChildren(exits,deaths);
    const older = [...book.entries.values()].filter(r=>!raids.has(r.id) &&
      (!map.value || map.value===r.mapId) && (!role.value || role.value===r.role)).sort((a,b)=>b.end-a.end);
    archived.hidden=!older.length;
    archived.replaceChildren(el('summary','','原日志已不可用 · 已计入 '+older.length+' 局'));
    for (const r of older) {
      const row=el('div','fr-result-row');
      const remove=button('','删除记录',()=>{
        if (remove.textContent!=='确认删除') { remove.textContent='确认删除'; return; }
        try { book.remove(r.id); stats(); }
        catch { remove.textContent='删除失败'; }
      });
      row.append(el('span','',[stamp(r.start),mapName(r.mapId),faction(r.role),outcomeNames[r.status],r.exitName].filter(Boolean).join(' · ')),remove);
      archived.append(row);
    }
  }
  role.onchange=map.onchange=stats;
  stats();
  editor.hidden=true;

  let frameChanged;
  function show(raid, currentIndex, showFrame) {
    frameChanged=null;
    editor.hidden=false;
    if (raid.transit) {
      editor.replaceChildren(el('small','','日志记录了转移，本段不计入撤离或死亡。'));
      return;
    }
    const detail=maps.get(raid.mapId);
    const options=raidExits(raid,detail);
    const saved=book.entries.get(raid.id);
    const guess=exitCandidate(raid,detail);
    const last=(raid.shots?.length || 0)-1;
    const heading=el('strong','',saved?'已核对':'本局结果');
    const status=choose('fr-ending-status','本局结果',[['','待核对'],...Object.entries(outcomeNames)]);
    const exit=choose('fr-ending-exit','本局撤离点',[['','出口不明'],...options.map(e=>[e.id,e.name+' · '+faction(e.faction)])]);
    status.value=saved?.status || '';
    const initialExit = saved ? saved.exitId : guess?.exit.id;
    exit.value=options.some(e=>e.id===initialExit) ? initialExit : '';
    const actions=el('div','fr-ending-actions');
    const hint=el('small','fr-ending-hint');
    const feedback=el('small','fr-ending-feedback');
    feedback.setAttribute('role','status');
    const reference=el('span','fr-ending-point');
    let point=saved?.point, revision=0;
    const pin=button('fr-ending-pin','用当前截图标记位置',()=>{
      point=raid.shots[currentIndex()];
      paint();
    });
    const unpin=button('fr-ending-unpin','移除位置',()=>{point=null;paint();});
    const save=button('fr-ending-save','确认记录',()=>{
      const record=outcomeRecord(raid,detail,status.value,exit.value,point);
      if (!record) return;
      try {
        book.put(record);
        updated?.(raid.id);
        stats(); show(raid,currentIndex,showFrame);
      } catch { feedback.textContent='保存失败，请检查本机存储空间。'; }
    });
    const reset=button('fr-ending-reset','撤销记录',()=>{
      try {
        book.remove(raid.id);
        updated?.(raid.id);
        stats(); show(raid,currentIndex,showFrame);
      } catch { feedback.textContent='撤销失败，请检查本机存储。'; }
    });
    function paint() {
      revision++;
      feedback.textContent='';
      exit.hidden=!escaped(status.value);
      pin.hidden=status.value!=='death' || last<0;
      unpin.hidden=status.value!=='death' || !point;
      reference.hidden=status.value!=='death';
      reference.textContent=point?'约 '+coords(point)+' · 距结束 '+Math.ceil((raid.end-point.at)/1000)+' 秒':'位置未标';
      reset.hidden=!saved;
      save.disabled=!status.value;
      hint.textContent=status.value==='death'?'可选中阵亡前的截图标记近似位置。结算画面只能核对结果。':
        !saved && guess ? '末帧距结束 '+guess.seconds+' 秒，'+(guess.inside?'位于':'靠近')+guess.exit.name+
        '，距出口中心 '+Math.round(guess.distance)+' 米。请核对实际结果。' :
        '日志只确认战局起止。核对后才计数，再次保存会更新本局。';
    }
    status.onchange=exit.onchange=paint;
    const upload=el('input');
    upload.type='file'; upload.accept='image/png,image/jpeg'; upload.hidden=true;
    const manual=button('fr-ending-upload','导入结算图',()=>upload.click());
    const scan=button('fr-ending-scan','识别当前截图结果',()=>recognize());
    scan.hidden=last<0;
    async function recognize(file) {
      const index=currentIndex(), ticket=++revision;
      scan.disabled=manual.disabled=true;
      feedback.textContent='正在本机识别…';
      try {
        if (file && (!file.size || file.size>32*1024*1024)) throw Error();
        const request=file ? {bytes:new Uint8Array(await file.arrayBuffer())} : {index,at:raid.shots[index].at};
        if (!actions.isConnected || ticket!==revision) return;
        const result=await api.fieldOutcome({mode,raidId:raid.id,...request});
        if (!actions.isConnected || ticket!==revision || (!file && currentIndex()!==index)) return;
        if (!result) throw Error();
        const matches=options.filter(e=>e.name===result.exitName);
        const hasResult = result.status && Object.hasOwn(outcomeNames,result.status);
        status.value=hasResult ? result.status : '';
        exit.value=matches.length===1 ? matches[0].id : '';
        if (!hasResult && !matches.length && !saved && guess) exit.value=guess.exit.id;
        paint();
        const evidence=[outcomeNames[result.status],result.exitName].filter(Boolean).join(' · ');
        feedback.textContent=hasResult ? '识别提示 · '+evidence+'，请确认本局和结果。' :
          evidence ? '只读到出口「'+evidence+'」，请手动选择结果。' : '未读到明确的结算结果或出口，可手动选择。';
      } catch {
        if (ticket===revision) feedback.textContent='未能读取，请核对 OCR 引擎或使用 32 MB 以内的 PNG、JPEG。';
      } finally {
        if (feedback.textContent==='正在本机识别…') feedback.textContent='';
        scan.disabled=manual.disabled=false;
      }
    }
    upload.onchange=()=>{const file=upload.files[0];upload.value='';if(file) recognize(file);};
    actions.append(heading,status,exit,pin,reference,unpin,save,reset);
    const tools=el('div','fr-ending-actions');
    if (last>=0) tools.append(button('fr-ending-last','查看末帧',()=>showFrame(last)));
    tools.append(scan,manual,upload,feedback);
    editor.replaceChildren(actions,hint,tools);
    paint();
    frameChanged = () => { revision++; feedback.textContent=''; };
  }
  return {show, frameChanged:()=>frameChanged?.(), label:r=>r.transit ? '转移' : outcomeNames[book.entries.get(r.id)?.status] || '待核对'};
}
