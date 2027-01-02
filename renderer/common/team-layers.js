import { questRowParents } from './quest-legend.js';

const layerNames = {pos:'位置', player:'位置', trail:'轨迹', anno:'标注'};
const playerIds = new Set(['g-player','g-anno','g-room-pos','g-room-trail','g-room-anno','g-quest']);
export const teamTitle = name => name || '默认队';
const canGroup = room => room?.status==='online' && room.caps?.includes('room-team');

// 全房间的稳定成员编号由地图层计算，本地筛选只影响展示，不改变勾选与队号。
export function otherTeamIds(room, only) {
  if (!only || !canGroup(room)) return [];
  return room.peers.filter(p=>teamTitle(p.teamName)!==teamTitle(room.self?.teamName)).map(p=>p.id);
}

export function teamLayers(legend,room,only) {
  const exclude=new Set(otherTeamIds(room,only));
  const people=new Map();
  const byId=new Map((room?.peers || []).map(p=>[p.id,p]));
  const own=room?.self;
  const person = (id,name) => {
    if (!people.has(id)) {
      const peer=id ? byId.get(id) : own;
      const title=id ? name || peer?.nick || id : own?.nick || '我';
      people.set(id,{ id, name:title, team:teamTitle(peer?.teamName), tasks:[], layers:[] });
    }
    return people.get(id);
  };
  person(null);
  for (const group of legend) {
    if (!playerIds.has(group.id)) continue;
    for (const item of group.items) {
      const task=group.id==='g-quest';
      const m=!task && /^peer:(pos|trail|anno):(.+)$/.exec(item.id);
      const pid=task ? item.ownerId || null : m?.[2] || null;
      if(exclude.has(pid)) continue;
      const p=person(pid,task ? item.ownerName : item.label);
      if(task) p.tasks.push(item);
      else p.layers.push({...item,subtitle:layerNames[m?.[1] || item.id] || item.label});
    }
  }
  const teams=new Map();
  for (const p of people.values()) {
    if (!p.tasks.length && !p.layers.length) continue;
    p.layers.sort((a,b)=>['轨迹','标注','位置'].indexOf(a.subtitle)-['轨迹','标注','位置'].indexOf(b.subtitle));
    if (!teams.has(p.team)) teams.set(p.team,[]);
    teams.get(p.team).push(p);
  }
  const members=[...teams.values()].flat();
  const groups=legend.filter(g=>!playerIds.has(g.id));
  if (members.length) groups.unshift({
    id:'g-quest', label:members.length>1?'玩家 · '+members.length+' 人':'玩家',
    items:members.flatMap(p=>[...p.tasks,...p.layers]), text:true, teams,
  });
  return {groups,count:members.length};
}

function disclosure(host, cls, label, folds, owner, kind) {
  const node=document.createElement('details'), head=document.createElement('summary');
  node.className=cls;
  head.textContent=label;
  node.open=!folds.isClosed(owner,kind);
  head.onclick=event=>{ event.preventDefault(); node.open=folds.toggle(owner,kind); };
  node.append(head);
  host.append(node);
  return node;
}
export function teamSection(count,open,title='默认队') {
  const section=document.createElement('details');
  section.className='team-layers';
  section.open=!!open;
  const summary=document.createElement('summary');
  summary.textContent=title+' · '+count+' 人';
  section.append(summary);
  return section;
}
export function playerRows(host,teams,folds,room,only,toggle) {
  const parents=new Map();
  if(canGroup(room)) {
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='legend-my-team';
    btn.textContent='只看我的队伍';
    btn.setAttribute('aria-pressed',String(only));
    btn.title='只显示主地图上的本队位置、轨迹、标注和任务标记';
    btn.onclick=toggle;
    host.append(btn);
  }
  for (const [name,members] of teams) {
    let parent=host;
    if (teams.size>1 || canGroup(room) || members.length>1) {
      parent=teamSection(members.length,!folds.isClosed(name,'team'),name);
      parent.querySelector('summary').onclick=e=>{
        e.preventDefault();
        parent.open=folds.toggle(name,'team');
      };
      host.append(parent);
    }
    for (const p of members) {
      const player=disclosure(parent,'legend-quest-player',p.name,folds,p.id,null);
      player.dataset.owner=p.id || 'self';
      if (p.tasks.length) {
        const task=disclosure(player,'legend-person-tasks','任务标记',folds,p.id,'tasks');
        for (const [key,node] of questRowParents(task,p.tasks,folds,true)) parents.set(key,node);
      }
      for (const item of p.layers) parents.set(item.id,player);
    }
  }
  return parents;
}

export function syncTeamPicker(root,room,send) {
  root.hidden=!canGroup(room);
  if(root.hidden){ delete root.dataset.key; root.querySelector('input').value=''; return; }
  const current=room.self?.teamName || '';
  const names=Array.from(new Set(['',current,...room.peers.map(p=>p.teamName||'')]));
  const key=JSON.stringify([current,names]);
  if(root.dataset.key===key) return;
  root.dataset.key=key;
  const select=root.querySelector('select'), input=root.querySelector('input');
  const btn=root.querySelector('button'), error=root.querySelector('[role=status]');
  select.replaceChildren(...names.map(name=>new Option(teamTitle(name),name)));
  select.value=current;
  error.textContent='';
  async function change(value) {
    error.textContent='';
    const ok=await send(value || null).catch(()=>false);
    if(ok) input.value='';
    else {
      select.value=current;
      error.textContent='请检查连接和队名，可用汉字、字母、数字、空格、短横线或下划线。';
    }
  }
  select.onchange=()=>change(select.value);
  btn.onclick=()=>input.value.trim() ? change(input.value.trim()) : input.focus();
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();btn.click();}};
}
