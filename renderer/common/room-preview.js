import { roomMemberBadges } from './quest-members.js';
import { normalizeMemberMark } from './settings-live.js';

export function previewMember(room, {nick, mark, shareTasks}) {
  const clean = normalizeMemberMark(mark);
  const wanted = clean === '@' ? normalizeMemberMark([...nick][0]) : clean;
  const online = room?.status === 'online';
  const canShare = shareTasks && (!online || room?.caps?.includes('member-mark'));
  const preferred = canShare && wanted !== '@' ? wanted : null;
  const self = room?.self?.id;
  const badge = online && self && room.peers?.length
    ? roomMemberBadges(self, room.peers, preferred).get(self) : preferred || '①';
  return {name:nick.trim() || '玩家', badge, auto:!preferred || badge !== preferred};
}

export function roomFieldError(fields, creating, testOnly = false) {
  if (!creating) {
    if (!fields.url.trim()) return ['url', '请填写服务器地址，或粘贴队友的邀请'];
    if (fields.port && (!Number.isInteger(+fields.port) || +fields.port < 1 || +fields.port > 65535))
      return ['port', '端口范围为 1 到 65535'];
  }
  if (!testOnly && !fields.roomId.trim()) return ['id', '请填写房间号'];
  return null;
}

export function paintMemberPreview(doc, room, privateTasks) {
  const get = id => doc.getElementById(id);
  const {name, badge, auto} = previewMember(room, {
    nick:get('set-room-nick').value, mark:get('set-member-mark').value,
    shareTasks:get('set-room-quests').checked && !privateTasks,
  });
  const color = get('set-member-color').value;
  const pos = get('set-room-pos').checked;
  const anno = get('set-room-anno').checked;
  const text = (id, value) => { if (get(id).textContent !== value) get(id).textContent = value; };
  get('room-identity').style.setProperty('--identity-color', color);
  get('room-sample-pos').style.display = pos ? '' : 'none';
  get('room-sample-anno').style.display = anno ? '' : 'none';
  const [r,g,b] = color.slice(1).match(/../g).map(v => parseInt(v,16));
  get('room-sample-mark').setAttribute('fill', r*.299+g*.587+b*.114 > 145 ? '#06191f' : '#fff');
  text('room-sample-mark', badge);
  text('room-sample-name', name);
  text('room-sample-status', pos ? auto ? '自动编号示例' : '自定队号' : '位置已隐藏');
  get('room-private-note').hidden = !privateTasks;
}
