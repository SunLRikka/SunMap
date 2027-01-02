import { answers, feedbackPoint, pointValidator, evidenceSummary, mergePoints, encodePoints, downloadPoints } from './field-review-points.js';
import { photoKey, photoBlob, readPhoto, writePhoto, updatePhoto, onPhotoChange, photoKeys, photoArchive } from './field-photos.js';
import { mountOutcomes } from './raid-outcomes-ui.js';
export { feedbackPoint };

export function attachReviewTasks(dump,tasks) {
  const maps = new Map(dump.maps.map(({detail})=>[detail.id,detail]));
  for (const detail of maps.values()) detail.reviewTasks = [];
  for (const task of tasks) for (const o of task.objectives || []) {
    for (const [i,p] of [...(o.zones||[]),...(o.spots||[])].entries()) {
      if (!pointValid(p)) continue;
      maps.get(p.map)?.reviewTasks.push({kind:'quest', key:'task-'+task.id+'-'+o.id+'-'+i,
        name:task.name+' · '+o.text, point:p, legend:'quest', taskId:task.id,
        part:i<(o.zones?.length||0)?'zone':'spot'});
    }
  }
  return dump;
}

const pointValid = p => p && [p.x, p.y, p.z].every(Number.isFinite);
const coordinates = p => [p.x, p.y, p.z].map(n => n.toFixed(1)).join(' / ');

// 离散截图之间不补轨迹。沿用 analyze-raid-trails 的近点条件，缺方向时只保留脚边的点。
export function reviewCandidates(raid, detail, legacy = true) {
  if (!detail || detail.id !== raid.mapId || !raid.shots?.length) return [];
  const targets = [...(detail.reviewTasks || [])];
  for (const d of detail.freeDoors || []) {
    const name = detail.reviewDoorNames?.[d.id] || d.room || '未命名';
    targets.push({kind:'door', key:'door-'+d.id, name:name+' · 无钥匙门', point:d, legend:'freeDoor', doorId:d.id, original:d.room || '未命名'});
  }
  for (const [i,d] of (detail.locks || []).entries()) targets.push({
    kind:'lock', key:'lock-'+i, name:d.key?.name || '未命名锁', point:d.position, legend:'lock',
  });
  for (const t of detail.fieldNotes || []) if (t.kind==='holiday') targets.push({
    key:'tree-'+t.id,kind:'holiday',name:t.name,point:t.position,legend:'fieldHoliday',hasImage:!!t.photo,radius:t.radius,
  });
  for (const p of detail.passDocuments || []) targets.push({
    key: 's2-' + p.uuid, kind: 'season2:' + p.type, name: p.kind.name, point: p, legend:'season2:'+p.type, hasImage:!!p.image,
  });
  if (legacy) for (const p of detail.passReferences || []) targets.push({
    key: 's1-' + p.uuid, kind: 'reference', legend:p.legacyItem?'season1:'+p.legacyItem.type:'passReference', hasImage:!!p.image, name: 'S1 文件参考点 · S2 待核实', point: p,
  });
  for (const c of detail.lootContainers || []) {
    if (!pointValid(c.position)) continue;
    targets.push({ key: 'box-' + coordinates(c.position), kind: 'container',
      name: c.lootContainer?.name || '容器', legend:'loot:'+(c.lootContainer?.normalizedName||c.lootContainer?.name), point: c.position });
  }
  const hits = [];
  for (const target of targets) {
    const p = target.point;
    if (!pointValid(p)) continue;
    const landmark = target.kind === 'holiday';
    const fixed = ['quest','door','lock'].includes(target.kind);
    const radius = landmark ? Math.max(25,Math.min(60,target.radius || 0)) : fixed ? 6 : 2.2;
    let count = 0, first = -1, last = -1, adjacentFirst = -1, distance = Infinity;
    const indices = [];
    for (const [index, shot] of raid.shots.entries()) {
      if (!pointValid(shot) || Math.abs(p.y - shot.y) > (landmark ? 6 : 1.8)) continue;
      const dx = p.x - shot.x, dz = p.z - shot.z;
      if (Math.abs(dx) > radius || Math.abs(dz) > radius) continue;
      const d = Math.hypot(dx, dz);
      if (d > radius || (!landmark && !fixed && d > (target.kind === 'container' ? .6 : 1) &&
          (!Number.isFinite(shot.yaw) || Math.cos(Math.atan2(dx, dz) - shot.yaw * Math.PI / 180) < Math.SQRT1_2))) continue;
      indices.push(index);
      if (!count) first = index;
      if (last >= 0 && index === last + 1) {
        const elapsed = shot.at - raid.shots[last].at;
        if (adjacentFirst < 0 && elapsed > 0 && elapsed <= 12000) adjacentFirst = last;
      }
      last = index;
      count++;
      distance = Math.min(d, distance);
    }
    if (count) hits.push({ ...target, first, count, adjacentFirst, adjacent:adjacentFirst >= 0, distance, indices });
  }
  return hits.sort((a,b) => Number(!!a.hasImage)-Number(!!b.hasImage) || Number(b.adjacent) - Number(a.adjacent) || b.count - a.count || a.distance - b.distance);
}

export function networkSummary(network) {
  const value = (n, unit = '') => Number.isFinite(n) ? n + unit : '—';
  return network ? [
    '往返 ' + value(network.rtt, ' ms'), '丢包原值 ' + value(network.lose),
    '发送 ' + value(network.sent), '接收 ' + value(network.received), '超时 ' + value(network.timeouts, ' 次'),
  ].join('　') : '本局没有网络统计';
}

// 实际使用中可能数百局只有几局有定位。筛选后始终以原数组索引打开战局，避免把反馈记到另一局。
export function raidFilters(raids, review, network) {
  const indices = raids.map((_,i) => i);
  const groups = [['全部', indices]];
  if (review) groups.push(['有定位截图', indices.filter(i => raids[i].shots?.length)]);
  if (network) {
    groups.push(['有网络记录', indices.filter(i => raids[i].network)]);
    groups.push(['出现超时', indices.filter(i => raids[i].network?.timeouts > 0)]);
  }
  return groups.filter(([, group]) => group.length);
}

export function recentNetwork(raids) {
  const samples = raids.slice(0,30).map(r => r.network).filter(Boolean);
  const rtts = samples.map(n => n.rtt).filter(Number.isFinite).sort((a,b)=>a-b);
  if (rtts.length < 3) return '';
  const mid = Math.floor(rtts.length/2);
  const median = (rtts[mid]+rtts[Math.floor((rtts.length-1)/2)])/2;
  return '近期 ' + Math.min(30,raids.length) + ' 局中，' + rtts.length + ' 局有延迟记录，中位数 ' + median.toFixed(1) +
    ' ms。共 ' + samples.filter(n => n.timeouts>0).length + ' 局记录到超时。';
}

function node(tag, text, className) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (className) n.className = className;
  return n;
}
function button(text, action) {
  const el = node('button', text);
  el.type = 'button';
  el.onclick = action;
  return el;
}

export function mountFieldReview({ api, loadMapsDump, modeLabel, standalone = false, copyPoint = text => navigator.clipboard.writeText(text),
  exportPoints = downloadPoints }) {
  const entry = document.querySelector('#btn-field-review');
  if (api.openReview && !standalone) {
    entry.onclick = () => api.openReview();
    window.addEventListener('sunmap-open-review',entry.onclick);
    return { update(config,mode) {
      entry.hidden = !['regular','pve','pvps'].includes(mode) || config?.raidReview === false && config?.raidNetwork === false;
      entry.textContent = config?.raidReview === false ? '战局网络':'战局回顾';
    }};
  }
  const dialog = node('dialog');
  dialog.id = 'field-review';
  dialog.setAttribute('aria-labelledby', 'field-title');
  dialog.innerHTML = `
    <header><strong id="field-title">战局回顾</strong><span class="fr-mode"></span>
      <button type="button" class="fr-refresh">刷新</button><button type="button" class="fr-close">关闭</button></header>
    <main><div class="fr-picker">已结束的战局<select class="fr-filter" aria-label="战局筛选"></select>
        <select class="fr-raid" aria-label="已结束的战局"></select></div>
      <div class="fr-history" hidden></div>
      <details class="fr-batch" hidden>
        <summary>点位反馈</summary>
        <p><b>合并仅更新本机核对清单。</b> 同一位置的重复记录合并，相反结论标为冲突。朋友提供的点保留为待核实，不计入本人反馈，不会修改地图或上传。</p>
        <div class="fr-actions"><button class="fr-copy">复制本人反馈</button><button class="fr-export">导出 JSON</button>
          <button class="fr-clear">清除本模式反馈</button></div>
        <textarea rows="2" maxlength="524288" aria-label="粘贴朋友的点位反馈" placeholder="粘贴朋友发来的单点或整批 JSON"></textarea>
        <button class="fr-merge">合并到本机</button>
        <div class="fr-evidence"></div>
      </details>
      <div class="fr-report"></div></main>
    <footer><span role="status"></span></footer>`;
  document.body.append(dialog);
  const get = selector => dialog.querySelector(selector);
  const report = get('.fr-report'), picker = get('.fr-raid'), filter = get('.fr-filter'), status = get('[role=status]');
  let role = '', settings;
  let mode, review, network, legacy, personal, generation = 0, records, details;
  const hint = '核对结果自动加入本机清单。复制反馈只带地图、类别、坐标、位置来源和结果。';
  const batch = get('.fr-batch'), input = get('textarea'), reset = get('.fr-clear');
  const prefix = () => 'sunmap.review.v1.' + mode + '.';
  const importsKey = () => 'sunmap.imports.v1.' + mode;
  let validate, own, imported, summary, doorNames, outcomes;
  const photos = new Set();
  const selected = new Map();
  const sendBar = node('div',null,'fr-send');
  const shareLabel = node('span');
  let packed = [];
  let exporting = false;
  if (standalone) onPhotoChange(({key,available})=>{
    if (!key.startsWith(mode+'/') || !dialog.open || !review || !records || !details) return;
    if (available) photos.add(key); else photos.delete(key);
    selected.delete(key);
    packed=packed.filter(x=>x.key!==key);
    syncShare();
    render();
  });
  const confirmSent = button('已发给作者 · 标记待处理',async()=>{
    try {
      const ticket = generation;
      let total=0;
      for (const {key,revision} of packed) {
        const changed=await updatePhoto(key,row=>row.revision===revision ? {...row,submitted:true} : null);
        if (ticket!==generation) return;
        if (changed) { total++; selected.delete(key); }
      }
      packed=[];
      syncShare();
      render();
      status.textContent = '已标记 '+total+' 项为已提交待处理。标记保存在本机，已换图的点位不受影响。';
    } catch { status.textContent='无法保存提交状态'; }
  });
  const pack = button('导出截图包',async()=>{
    const keys=[...selected.keys()];
    const ticket=generation;
    exporting=pack.disabled=true;
    try {
      const rows=[];
      for (const key of keys) {
        const row = await readPhoto(key);
        if (!row?.image) throw Error('本地截图已移除，请重新选择');
        rows.push(row);
      }
      const zip=await photoArchive(rows);
      if (ticket!==generation) return;
      const link=node('a');
      link.href=URL.createObjectURL(zip);
      link.download='SunMap-'+mode+'-screenshots.zip';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      packed=keys.map((key,i)=>({key,revision:rows[i].revision}));
      status.textContent='请核对下载的 ZIP，自行发给作者后再标记。导出不会自动提交。';
    } catch(e) {status.textContent=e.message;}
    finally {exporting=false;syncShare();}
  });
  const syncShare=()=>{
    shareLabel.textContent='已选 '+selected.size+' 项 · 包含画面与点位，请检查昵称和聊天等隐私';
    pack.disabled=exporting || !selected.size;
    confirmSent.hidden=!packed.length;
  };
  sendBar.append(shareLabel,pack,confirmSent);
  if (standalone) get('footer').before(sendBar);
  syncShare();

  function paintSummary() {
    const { rows, local } = summary = evidenceSummary([...own.values()].flatMap(saved=>Object.values(saved).map(validate).filter(Boolean)), imported);
    get('.fr-copy').disabled = get('.fr-export').disabled = !local.length;
    reset.textContent = '清除本模式反馈';
    get('.fr-batch summary').textContent = '点位反馈 · ' + rows.length + ' 处　' +
      ['本机已确认','待核实','冲突'].map(s=>s+' '+rows.filter(r=>r.status===s).length).join('　');
    const list = get('.fr-evidence');
    list.replaceChildren();
    if (!batch.open) return;
    for (const {point:p, findings, status} of rows) {
      const detail = details.get(p.mapId);
      const kind = {document:'文件',container:'容器',door:'无钥匙门',lock:'钥匙锁',reference:'S1 参考点',holiday:'圣诞树',quest:'任务地点'}[p.kind] ||
        detail.passDocuments.find(d=>'season2:'+d.type===p.kind)?.kind.name;
      const line = node('div', null, 'fr-row');
      line.append(node('span', [detail.name,kind,coordinates(p),p.source==='player-position'?'玩家站位':'地图点'].join(' · ')),
        node('b', findings.map(f=>answers[f]).join(' / ') + ' · ' + status));
      list.append(line);
    }
  }
  function loadSummary() {
    own = new Map();
    imported = [];
    validate = pointValidator(details);
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(prefix())) {
        const data = JSON.parse(localStorage.getItem(key));
        if (data && typeof data==='object' && !Array.isArray(data)) own.set(key,data);
      }
      const data = JSON.parse(localStorage.getItem(importsKey()));
      if (Array.isArray(data)) imported = data.map(validate).filter(Boolean);
    } catch { status.textContent = '本机反馈读取不完整，请检查存储空间。'; }
    batch.hidden = false;
    paintSummary();
  }
  batch.ontoggle = () => { if (!batch.hidden) paintSummary(); };
  const share = async action => {
    const request = generation;
    try {
      const text = encodePoints(summary.local,validate);
      await (action==='copy' ? copyPoint(text) : exportPoints(text));
      if (request===generation) status.textContent = action==='copy' ? '已复制本人的脱敏反馈。' : '已发起本人的脱敏反馈导出。';
    } catch { status.textContent = '未能分享，请检查系统权限和反馈数量。每批最多 2000 条。'; }
  };
  get('.fr-copy').onclick = () => share('copy');
  get('.fr-export').onclick = () => share('export');
  get('.fr-merge').onclick = () => {
    try {
      const merged = mergePoints(imported,input.value,validate);
      localStorage.setItem(importsKey(),JSON.stringify(merged));
      imported = merged;
      input.value = '';
      paintSummary();
      status.textContent = '已合并并去重。朋友提供的点仍需核实，不会计作本人确认。';
    } catch { status.textContent = '未合并。请检查格式、点位、存储空间和数量上限（2000 条）。'; }
  };
  reset.onclick = () => {
    if (reset.textContent !== '确认清除') {
      reset.textContent = '确认清除';
      status.textContent = '再次点击将清除本模式所有战局的本人核对和导入反馈。';
      return;
    }
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(prefix()) || key===importsKey()) localStorage.removeItem(key);
      input.value = '';
      loadSummary();
      if (records.raids.length) render();
      status.textContent = '已清除本模式的反馈记录。本机留图与原始截图保留。';
    } catch { status.textContent = '未能完整清除，请检查本机存储。'; }
  };

  function paintRaids(selected) {
    const groups = raidFilters(records.raids, review, network);
    const previous = filter.value;
    filter.replaceChildren();
    for (const [name, indices] of groups) filter.add(new Option(name+' · '+indices.length,name));
    if (groups.some(([name]) => name === previous)) filter.value = previous;
    const indices = groups[filter.selectedIndex][1];
    picker.replaceChildren();
    for (const index of indices) {
      const r = records.raids[index];
      const time = new Date(r.start).toLocaleString('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
      const label = [time, details.get(r.mapId)?.name || '未知地图', r.role?.toUpperCase(),
        review && r.shots?.length ? r.shots.length+' 张' : '', network && r.network?.timeouts ? '超时' : ''].filter(Boolean).join(' · ');
      const option = new Option(label, String(index));
      option.dataset.label = label;
      if (outcomes) option.textContent += ' · ' + outcomes.label(r);
      picker.add(option);
    }
    picker.selectedIndex = Math.max(0, indices.findIndex(i => records.raids[i].id === selected));
    get('.fr-picker').hidden = false;
    render();
  }
  function selectedRaid() {
    return picker.selectedIndex < 0 ? null : records?.raids[Number(picker.value)];
  }
  function render() {
    const raid = selectedRaid();
    if (!raid) return;
    const detail = details.get(raid.mapId);
    report.replaceChildren();
    if (records.partial) report.append(node('p', '部分本机记录读取失败，以下内容可能不完整。', 'fr-muted'));
    status.textContent = review ? hint : '整局统计来自本机日志，无法判断某张截图时的网络状态。';
    if (network) {
      report.append(node('h3', '整局网络'), node('p', networkSummary(raid.network), 'fr-network'));
      const history = recentNetwork(records.raids);
      if (history) report.append(node('p', history, 'fr-muted'));
    }
    if (!review) return;
    const shots = raid.shots || [];
    const summary = ['定位截图 ' + shots.length + ' 张'];
    if (personal && records.profile?.samples && Number.isFinite(records.profile.speed)) {
      const p = records.profile;
      summary.push('PMC 赶路中位 ' + p.speed.toFixed(1) + ' 米/秒 · ' + p.games + ' 局 ' + p.samples + ' 段');
    }
    report.append(node('h3', summary.join('　')), node('p', '坐标按 X / Y / Z 排列。靠近点位不能证明拾取或撤离。', 'fr-muted'));
    let showFrame,frameIndex=0;
    outcomes?.show(raid,()=>frameIndex,i=>showFrame?.(i));
    if (shots.length) {
      const gallery = node('div', null, 'fr-gallery');
      const photo = node('img'), caption = node('span'), pick = node('select');
      photo.alt = '战局定位截图';
      photo.hidden = true;
      pick.setAttribute('aria-label', '回看截图');
      shots.forEach((point,i) => pick.add(new Option('第 ' + (i+1) + ' 张 · ' + new Date(point.at).toLocaleTimeString() + ' · ' + coordinates(point),i)));
      const prev = button('上一张', () => viewFrame(pick.selectedIndex-1));
      const next = button('下一张', () => viewFrame(pick.selectedIndex+1));
      const zoom = button('放大', () => {
        const full = node('dialog',null,'fr-zoom');
        const image = photo.cloneNode();
        full.append(image,button('关闭', () => full.close()));
        full.onclose = () => full.remove();
        gallery.append(full);
        full.showModal();
      });
      let sequence = 0;
      const analyze = button('分析交互提示',async()=>{
        const index=pick.selectedIndex, token=sequence;
        analyze.disabled=true;
        caption.textContent='正在本机识别画面中央的文字…';
        const text=await api.fieldFrame({mode,raidId:raid.id,index,at:shots[index].at,analyze:true}).catch(()=>null);
        if (token!==sequence || !gallery.isConnected) return;
        caption.textContent=text ? 'OCR · '+text+'（仅供核对）' : '无法读取此帧';
        analyze.disabled=false;
      });
      async function viewFrame(index) {
        const ticket = ++sequence;
        if (frameIndex !== index) outcomes?.frameChanged();
        frameIndex = pick.selectedIndex = index;
        prev.disabled = !index;
        next.disabled = index === shots.length - 1;
        analyze.disabled = zoom.disabled = photo.hidden = true;
        caption.textContent = '正在读取截图…';
        const url = await api.fieldFrame({ mode, raidId:raid.id, index, at:shots[index].at }).catch(() => null);
        if (ticket !== sequence || !gallery.isConnected) return;
        caption.textContent = url ? '' : '截图已移走或无法读取。';
        if (url) {
          photo.src = url;
          analyze.disabled = zoom.disabled = photo.hidden = false;
        }
      }
      pick.onchange = () => viewFrame(pick.selectedIndex);
      showFrame=i=>{ viewFrame(i); gallery.scrollIntoView({block:'nearest'}); };
      gallery.append(photo,caption,prev,pick,next,zoom,analyze);
      report.append(gallery);
      viewFrame(0);
    }
    if (!shots.length || !detail) {
      report.append(node('p', !shots.length ? '本局没有可定位的截图。' : '本局地图暂未收录。'));
      return;
    }
    const key = prefix() + raid.id;
    const saved = own.get(key) || {};

    function row({ name, point, kind, key, evidence, first, indices, legend, hasImage, doorId, taskId, part, adjacentFirst, original }, unlisted = false) {
      const line = node('div', null, 'fr-row');
      const label = node('div');
      label.append(node('b', name), node('small', evidence), node('small', coordinates(point)));
      if (doorId) Object.assign(label.firstElementChild.dataset, {door:doorId, map:detail.id, original});
      const controls = node('div', null, 'fr-actions');
      const actions = [];
      let syncPhoto;
      const value = () => saved[key]?.finding || saved[key];
      const feedback = () => validate(feedbackPoint(detail.id, kind, point, value(), unlisted));
      const copy = button('复制反馈', async () => {
        const safe = feedback();
        if (!safe) return;
        try {
          await copyPoint(JSON.stringify(safe));
          status.textContent = '已复制一个点的脱敏反馈，未发送给任何人。';
        } catch { status.textContent = '剪贴板不可用，未复制。'; }
      });
      const sync = () => {
        for (const [id, b] of actions) b.setAttribute('aria-pressed', String(value() === id));
        copy.disabled = !feedback();
      };
      for (const [id, text] of Object.entries(answers)) {
        if ((unlisted || kind === 'reference' || kind.startsWith('season2:')) && id === 'absent') continue;
        if (['door','lock','holiday','quest'].includes(kind) && id==='taken') continue;
        const b = button(text, () => {
          if (value() === id) delete saved[key];
          else {
            const safe = validate(feedbackPoint(detail.id, kind, point, id, unlisted));
            if (!safe) { status.textContent = '此点坐标或类别无法核实。'; return; }
            saved[key] = safe;
          }
          sync();
          save();
          syncPhoto?.();
        });
        actions.push([id,b]);
        controls.append(b);
      }
      sync();
      copy.className = "fr-copy-point";

      const start = adjacentFirst >= 0 ? adjacentFirst : first;
      if (Number.isInteger(start)) controls.prepend(button((adjacentFirst >= 0 ? '相邻首张 · ' : '')+'第 '+(start+1)+' 张',()=>showFrame(start)));
      if (legend) controls.append(button('定位图例',()=>api.gotoMap({id:detail.id,x:point.x,z:point.z,legend,doorId,taskId,part})));
      controls.append(copy);
      if (standalone) {
        const fallback=validate(feedbackPoint(detail.id,kind,point,'seen',unlisted));
        if (!fallback) {line.prepend(label,controls); return line;}
        const k=photoKey(mode,fallback), ticket=generation;
        const mark=node('small',hasImage?'已有示意图':'缺少示意图');
        const box=node('input'); box.type='checkbox'; box.checked=selected.has(k);
        const choice=node('label'); choice.append(box,' 打包');
        const preview=node('img',null,'fr-local');
        preview.alt='本地示意图';
        preview.hidden=box.disabled=true;
        const remove=button('移除本地图',async()=>{
          try {
            await writePhoto(k,null);
            if (ticket!==generation) return;
            photos.delete(k); selected.delete(k); packed=packed.filter(x=>x.key!==k);
            syncShare(); display(null); regroup(line);
          } catch { status.textContent='本地图移除失败'; }
        });
        remove.hidden=true;
        function display(row) {
          if (ticket!==generation) return;
          box.disabled=remove.hidden=preview.hidden=!row;
          box.checked=selected.has(k);
          mark.textContent=row ? (row.submitted?'已提交待处理':'本机已留图') : hasImage?'已有示意图':'缺少示意图';
          if (!row) return;
          const url=URL.createObjectURL(row.image);
          preview.onload=preview.onerror=()=>URL.revokeObjectURL(url);
          preview.src=url;
          preview.onclick=()=>{
            const pop=node('dialog',null,'fr-zoom'), full=node('img'), url=URL.createObjectURL(row.image);
            full.src=url;
            pop.append(full,button('关闭',()=>pop.close()));
            pop.onclose=()=>{ URL.revokeObjectURL(url); pop.remove(); };
            line.append(pop); pop.showModal();
          };
        }
        syncPhoto=async()=>{
          if (!photos.has(k)) return;
          const point=feedback() || {...fallback,finding:'reference-photo'};
          try {
            const record=await updatePhoto(k,row=>({...row,point,revision:crypto.randomUUID(),submitted:false}));
            if (ticket!==generation) return;
            packed=packed.filter(x=>x.key!==k);
            syncShare();
            if (record) display(record);
          } catch {status.textContent='图片的核对结果未保存，请重新选择';}
        };
        if (photos.has(k)) readPhoto(k).then(display).catch(()=>mark.textContent='本地图读取失败');
        async function keep(file) {
          try {
            const image=await photoBlob(file);
            if(ticket!==generation)return;
            const record={image, point:feedback() || {...fallback,finding:'reference-photo'}, submitted:false};
            await writePhoto(k,record);
            if(ticket!==generation)return;
            photos.add(k); packed=packed.filter(x=>x.key!==k); syncShare(); display(record); regroup(line);
            status.textContent='已保留本地副本，原图不变。勾选后可打包。';
          } catch { status.textContent='无法留图，请检查图片和本机存储空间'; }
        }
        box.onchange=()=>{ if(box.checked)selected.set(k,true);else selected.delete(k);syncShare(); };
        const upload=node('input'); upload.type='file'; upload.accept='image/png,image/jpeg,image/webp'; upload.hidden=true;
        upload.onchange=()=>{if(upload.files[0])void keep(upload.files[0]);upload.value='';};
        const take=button('留当前截图',async()=>{
          const index=unlisted ? shots.indexOf(point) : frameIndex;
          if (indices && !indices.includes(index)) {
            showFrame(start);
            status.textContent='已切换到附近截图的起始帧，确认画面后再次点击留图。'; return;
          }
          const url=await api.fieldFrame({mode,raidId:raid.id,index,at:shots[index].at}).catch(()=>null);
          if(url)await keep(url);else status.textContent='截图无法读取';
        });
        const extras=node('div',null,'fr-actions fr-photos');
        extras.append(mark,preview,take,button('选本地图',()=>upload.click()),upload,remove,choice);
        line.append(extras);
      }
      line.prepend(label, controls);
      return line;
    }
    function save() {
      own.set(key,saved);
      paintSummary();
      try {
        if (Object.keys(saved).length) localStorage.setItem(key, JSON.stringify(saved));
        else localStorage.removeItem(key);
        status.textContent = '本机记录已更新。再次点击选中项可以撤销。';
      } catch { status.textContent = '无法保存到本机，关闭后此次修改会丢失。'; }
    }
    const missing = node('details');
    missing.append(node('summary', '补记未收录的文件或容器'),
      node('p', '选择一张截图记录当时的站位。它只代表搜索范围，物品的精确位置仍需核实。', 'fr-muted'));
    const frames = node('select'), kind = node('select'), pending = node('div');
    frames.setAttribute('aria-label', '截图站位');
    kind.setAttribute('aria-label', '未收录类别');
    for (const [i,p] of shots.entries()) if (pointValid(p)) frames.add(new Option('第 ' + (i+1) + ' 张 · ' + coordinates(p), i));
    kind.add(new Option('通行证文件', 'document'));
    kind.add(new Option('容器', 'container'));
    const choose = () => {
      const point = shots[frames.value];
      const gallery = report.querySelector('.fr-gallery select');
      if (gallery && gallery.value !== frames.value) { gallery.value = frames.value; gallery.onchange(); }
      if (point) pending.replaceChildren(row({ name: '未收录' + kind.selectedOptions[0].text, point, kind: kind.value,
        key: 'new-' + kind.value + '-' + point.at, evidence: '玩家站位 · 待核实' }, true));
    };
    frames.onchange = kind.onchange = choose;
    choose();
    missing.append(frames,kind,pending);
    report.append(missing);
    const candidates = reviewCandidates(raid, detail, legacy);
    report.append(node('h3', '附近待核对 · ' + candidates.length));
    report.append(node('p','文件与容器查水平 2.2 米、高差 1.8 米内，超过 1 米（容器 0.6 米）需朝向目标 ±45°。门锁及任务中心查 6 米内，圣诞树查 25 米或攻略圈内（最多 60 米），高差放宽到 6 米。连续两张间隔不超过 12 秒算相邻。','fr-muted'));
    if (!candidates.length) report.append(node('p', '附近没有匹配点，仍可补记未收录点。', 'fr-muted'));
    // 留图时只移动对应行，保留正在看的帧、折叠状态与已选择的其他点位。
    const groups = new Map();
    const rows = new Map();
    function regroup(changed) {
      if (changed && !report.contains(changed)) return;
      for (const c of candidates) {
        const point = feedbackPoint(detail.id,c.kind,c.point,'seen');
        const local = point && photos.has(photoKey(mode,point));
        const title = (!c.hasImage && !local?'缺图 · ':'已有图片 · ')+({door:'无钥匙门',lock:'钥匙锁',quest:'任务点',holiday:'圣诞树',container:'容器',reference:'S1 参考点'}[c.kind]||'S2 文件');
        let group = groups.get(title);
        if (!group) {
          group = node('details');
          group.append(node('summary'));
          groups.set(title,group);
          const after = title.startsWith('缺图') && [...groups].find(([name])=>name.startsWith('已有图片'))?.[1];
          report.insertBefore(group,after || null);
        }
        if (!rows.has(c)) {
          const evidence = (c.adjacent ? '相邻截图 · ' : '') + '第 ' + (c.first+1) + ' 张起共 ' + c.count + ' 张 · 最近 ' + c.distance.toFixed(1) + ' 米';
          rows.set(c,row({ ...c, evidence }));
        }
        const line = rows.get(c);
        if (line.parentNode !== group) group.append(line);
        if (line === changed) group.open = true;
      }
      for (const [title,group] of groups) {
        if (group.childElementCount===1) { group.remove(); groups.delete(title); }
        else group.firstChild.textContent = title+' · '+(group.childElementCount-1);
      }
    }
    regroup();
  }

  function clear(text) {
    get('.fr-picker').hidden = true;
    get('.fr-history').hidden = true;
    get('.fr-history').replaceChildren();
    outcomes = null;
    picker.replaceChildren();
    report.replaceChildren(node('p', text));
    status.textContent = '只读取当前模式的本机记录，不会开启自动截图。';
  }
  async function open(refresh = false) {
    if (entry.hidden) return;
    const request = ++generation;
    if (!dialog.open) dialog.showModal();
    const selected = records?.mode === mode ? selectedRaid()?.id : null;
    if (records?.mode !== mode) filter.replaceChildren();
    batch.hidden = true;
    if (records?.mode !== mode || !review) { batch.open = false; input.value = ''; }
    get('.fr-mode').textContent = modeLabel(mode);
    clear('正在读取已结束的战局…');
    try {
      const [response, dump] = await Promise.all([
        api.fieldNotes({mode, refresh, section:'raids'}), loadMapsDump(mode,settings),
      ]);
      if (!dialog.open || request !== generation || response.mode !== mode) return;
      records = response;
      details = new Map(dump.maps.map(m => [m.detail.id, m.detail]));
      if (review) {
        for (const [id,d] of details) d.reviewDoorNames = doorNames?.[id];
        photos.clear();
        if (standalone) {
          const keys = await photoKeys().catch(()=>[]);
          if (request!==generation || !dialog.open) return;
          for (const key of keys) photos.add(key);
        }
        loadSummary();
      }
      sendBar.hidden = !review;
      if (records.partial && !records.raids.length) return clear('本机记录读取不完整，请检查日志及截图目录后刷新。');
      if (!records.raids.length) clear(records.available ? '当前模式暂无已结束的战局。' : '未找到本机游戏日志，请在设置中检查日志目录。');
      if (review) outcomes = mountOutcomes(get('.fr-history'), {records,maps:details,api,
        updated(id) {
          const option = picker.selectedOptions[0];
          if (option && selectedRaid()?.id===id) option.textContent=option.dataset.label+' · '+outcomes.label(selectedRaid());
        },
        selectRaid(id) {
          filter.value='全部';
          paintRaids(id);
          get('.fr-ending')?.scrollIntoView({block:'nearest'});
        },
      });
      if (records.raids.length) paintRaids(selected);
    } catch {
      if (generation === request) clear('读取失败，请检查日志目录后刷新。');
    }
  }
  filter.onchange = () => paintRaids(selectedRaid()?.id);
  picker.onchange = render;
  get('.fr-refresh').onclick = () => open(true);
  get('.fr-close').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (standalone) return window.close();
    generation++;
    batch.hidden = true;
    input.value = '';
    get('.fr-evidence').replaceChildren();
    validate = own = imported = summary = records = details = null;
    clear('');
  };
  dialog.addEventListener('keydown', e => e.stopPropagation());
  entry.onclick = () => open();
  window.addEventListener('sunmap-open-review', () => open());
  return {
    update(config, gameMode) {
      settings=config;
      const character = JSON.stringify([config?.gameEdition, config?.pveFaction, config?.pvpFaction]);
      const namesChanged = JSON.stringify(doorNames) !== JSON.stringify(config?.freeDoorNames);
      doorNames=config?.freeDoorNames;
      const next = [gameMode, config?.raidReview !== false, config?.raidNetwork !== false,
        config?.legacyPassPoints !== false, config?.personalEta !== false];
      if (character===role && next.every((v,i) => v === [mode,review,network,legacy,personal][i])) {
        if (namesChanged && details) {
          for (const [id,d] of details) d.reviewDoorNames = doorNames?.[id];
          for (const el of report.querySelectorAll('[data-door]')) el.textContent = (doorNames?.[el.dataset.map]?.[el.dataset.door] || el.dataset.original)+' · 无钥匙门';
        }
        return;
      }
      role=character;
      if (gameMode!==mode || !next[1]) {selected.clear(); packed=[]; syncShare();}
      [mode,review,network,legacy,personal] = next;
      entry.hidden = !['regular','pve','pvps'].includes(mode) || (!review && !network);
      entry.textContent = get('#field-title').textContent = review ? '战局回顾' : '战局网络';
      if (entry.hidden && dialog.open) dialog.close();
      else if (dialog.open) open();
    },
  };
}
