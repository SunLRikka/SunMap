import { peerLabel, sortPeers } from './room.js';
import { sharingPeers, roomMemberBadges } from './quest-members.js';

// 设置入口始终保留。业务层仍控制地图模式、联机和教程的可用性。
export const toolbarButtons = {
  'room-chip':'房间状态', 'quest-shot-add':'截图识别', 'tutorial-entry':'教程',
  'rm-sat':'卫星图', 'rm-svg':'抽象图', 'rm-3d':'3D', 'rm-atlas-2d':'2D 分层图',
  'btn-mini':'小地图雷达', 'btn-legend':'图例', 'btn-quests':'任务栏',
  'btn-measure':'尺子', 'btn-draw':'画板', 'btn-route':'规划顺路路线', 'route-leader':'队长与跟随',
  'btn-import':'导入截图', 'btn-map-callout':'自定义地名', 'btn-stash':'仓库',
  'btn-library':'资料库', 'btn-bigmap':'大地图', 'btn-field-review':'战局回顾与网络', 'btn-about':'关于',
};

export function mountToolbar(root, initial, save) {
  const inputs = new Map();
  const paint = hidden => {
    const skip = new Set(Array.isArray(hidden) ? hidden : []);
    for (const [id, input] of inputs) {
      input.checked = !skip.has(id);
      document.getElementById(id).toggleAttribute('data-toolbar-hidden', !input.checked);
    }
    document.getElementById('ruler-mode').toggleAttribute('data-toolbar-hidden', skip.has('btn-measure'));
  };
  for (const [id, name] of Object.entries(toolbarButtons)) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = id;
    inputs.set(id, input);
    label.append(input, name);
    root.append(label);
  }
  const commit = hidden => { paint(hidden); save(hidden); };
  root.onchange = () => commit([...inputs].filter(([, input]) => !input.checked).map(([id]) => id));
  document.getElementById('toolbar-reset').onclick = () => commit([]);
  paint(initial);
  return paint;
}

export function roomRoster(room) {
  if (room?.status !== 'online' || !room.self?.id) return [];
  const unified = room.caps?.includes('room-leader');
  const sharing = new Set(sharingPeers(room).map(p => p.id));
  const badges = roomMemberBadges(room.self.id, room.peers, room.self.memberMark);
  const members = [room.self, ...sortPeers(room.peers).filter(p => p.id !== room.self.id)];
  const requests = room.caps?.includes('leader-request') && unified && room.leaderId;
  return members.map(p => ({
    ...(room.caps?.includes('room-team') && {team:p.teamName || '默认队'}),
    id:p.id, name:peerLabel(p,members), badge:badges.get(p.id), self:p.id === room.self.id, sharing:sharing.has(p.id),
    role:unified ? (p.id === room.leaderId ? '队长' : '') :
      [p.id === room.hostId && '报点管理',p.id === room.leaderId && '路线队长'].filter(Boolean).join(' · '),
    transfer:!!(unified && room.self.id === room.leaderId && p.id !== room.self.id && p.routeCap),
    preferred:!!requests && room.defaultLeaderId === p.id,
    pending:!!requests && room.leaderRequests?.includes(p.id),
    canRequest:!!requests && p.id === room.self.id && room.leaderId !== p.id,
  }));
}

export function renderRoster(root, room, transfer, describe, control) {
  const members = roomRoster(room);
  const unified = !!room?.caps?.includes('room-leader');
  for (const member of members) member.status=describe?.(member);
  const signature = JSON.stringify([unified,room?.squadName,members]);
  if (root.dataset.signature === signature) return;
  root.dataset.signature = signature;
  root.hidden = !members.length;
  root.replaceChildren();
  if (!members.length) return;
  const heading = document.createElement('strong');
  heading.textContent = (room.squadName ? '小队 · ' + room.squadName : '当前房间玩家') + ' · ' + members.length + ' 人';
  root.append(heading);
  for (const p of members) {
    const row = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = p.name + (p.self ? '（我）' : '');
    if (p.badge) name.dataset.badge = p.badge;
    name.title = p.self ? '我的角色' : p.sharing ? '已共享任务，可在队友筛选中选择' : '暂无共享任务';
    row.append(name);
    if (p.team) {
      const team = document.createElement('small');
      team.className='member-team';
      team.textContent=p.team;
      row.append(team);
    }
    if (p.role || p.preferred || p.pending) {
      const role = document.createElement('b');
      role.textContent = [p.role, p.preferred && '默认队长', p.pending && '申请中'].filter(Boolean).join(' · ');
      row.append(role);
    }
    function action(label, title, click) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = title;
      button.onclick = click;
      row.append(button);
    }
    if (p.transfer) {
      action(p.pending ? '同意移交' : '移交队长','将报点和路线管理交给 ' + p.name + '，并撤回我共享的路线和报点',() => transfer(p.id));
      if (p.pending) action('拒绝','拒绝 ' + p.name + ' 的申请',() => control('decline',p.id));
    }
    if (p.canRequest) action(p.pending ? '撤回申请' : '申请队长','由当前队长决定是否移交',() => control(p.pending ? 'cancel' : 'request'));
    root.append(row);
    if (p.status) {
      const status=document.createElement('p');
      status.className='room-member-status';
      for (const part of p.status.split(' · ')) {
        const [kind, ...rest] = part.split(' ');
        const chip = document.createElement('span');
        chip.title = part;
        chip.textContent = kind + ' ' + rest.join(' ').replace(/^已共享 (\d+) 项$/, '$1').replace(/^已收到$/, '✓').replace(/^已开启$/, '✓');
        if (['位置','任务','顺路'].includes(kind)) status.append(chip);
        else name.title += '\n' + part;
      }
      root.append(status);
    }
  }
  heading.title = unified ? '队长管理报点和路线，离房后自动移交。' : '旧服务端按现有权限显示。';
}
