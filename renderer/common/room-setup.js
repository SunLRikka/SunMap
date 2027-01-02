// 转发使用握手成功的服务器。只序列化主机和实际端口，不复制原始 URL 的路径、参数或凭据。
export function loopbackHost(host) {
  return /^(?:127\.|localhost$|\[::1\]$)/i.test(host || '');
}
function validHost(value) {
  if (!value || value.length > 253 || loopbackHost(value)) return false;
  if (/^[\d.]+$/.test(value)) {
    const octets=value.split('.');
    return octets.length===4 && octets.every(s=>/^(0|[1-9]\d{0,2})$/.test(s) && Number(s)<256) &&
      !/^(?:0\.|169\.254\.)/.test(value) && +octets[0]<224;
  }
  if (/^\[[\da-f:]+\]$/i.test(value)) {
    try {
      const host = new URL('ws://' + value).hostname;
      return !/^\[(?:::|::1|::ffff:.*|fe[89ab].*|ff.*)\]$/i.test(host);
    } catch { return false; }
  }
  if (!value.split('.').every(s=>/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(s))) return false;
  // URL 解析会把某些数字或十六进制短写重新解释成 IPv4，邀请中拒绝歧义写法。
  try { return new URL('ws://' + value).hostname === value.toLowerCase(); }
  catch { return false; }
}
function validRoom(value) {
  return typeof value==='string' && value.trim() && value.length<=128 && !/[\u0000-\u001f\u007f]/.test(value);
}
export function inviteText(address,port,roomId) {
  if (typeof address !== 'string' || !validHost(address.replace(/^wss:\/\//,'')) ||
      !Number.isInteger(port) || port<=0 || port>65535 || !validRoom(roomId)) return '';
  return 'SunMap 邀请 '+address+':'+port+' / '+roomId.trim();
}
export function joinedInvite(room, roomId, local, adapter) {
  const server=room?.server;
  if (room?.status!=='online' || !server?.host) return '';
  if (loopbackHost(server.host)) {
    if (!local?.running || server.port!==local.port || server.secure || !/^[\d.]+$/.test(adapter)) return '';
    return inviteText(adapter,server.port,roomId);
  }
  return inviteText((server.secure?'wss://':'') + server.host,server.port,roomId);
}
export function parseInvite(text) {
  const match=/^SunMap 邀请 ((?:wss:\/\/)?(?:[a-zA-Z\d.-]+|\[[\da-fA-F:]+\])):(\d{1,5}) \/ (.+)$/u.exec(String(text).trim());
  if (!match || !inviteText(match[1],+match[2],match[3])) return null;
  return {url:match[1],port:+match[2],roomId:match[3].trim()};
}

export function diagnose(probe,room,active,hasRoom) {
  const connected=active && room?.status==='online';
  const reached=!!(probe?.server && (probe.ok || probe.status)) || connected;
  const valid=probe ? probe.ok && probe.serviceOk!==false : connected;
  const compatible=probe ? valid && probe.protoOk : connected;
  const peers=connected && room.peers || [];
  return [
    ['地址',reached?'已响应':probe?.error || '待测试'],
    ['服务',valid?'SunMap 房间服务':probe?.ok?'服务身份不符':reached?probe?.error:'待检查'],
    ['协议',compatible?'兼容 · 服务端 '+(probe?.ver || room?.serverVersion || '版本未知'):valid?probe.error:'待检查'],
    ['房间',!hasRoom?'请填房间号':connected?'握手成功 · 共 '+(peers.length+1)+' 人':
      active && room?.error || (active && ['connecting','reconnecting'].includes(room?.status)?'正在握手':'点击加入后检查')],
    ['共享',!connected?'加入后检查':!peers.length?'未见队友，请双方核对地址、房间号和口令':
      peers.some(p=>p.pos || room.quests?.[p.id]?.length)?'已收到队友数据':'等待队友共享位置或勾选任务'],
  ];
}

export function memberSharing(room, member, cfg, map) {
  const self=member.self;
  const p=self ? room.self : room.peers?.find(p=>p.id===member.id);
  const active=room.caps?.includes('share-status');
  const flags=self ? {position:cfg.room?.sharePos!==false,tasks:cfg.room?.shareQuests!==false && !cfg.privateQuests}
    : active ? p?.sharing : null;
  const quests=self ? room.selfQuests : room.quests?.[member.id];
  const hasTasks=!!quests?.length;
  const unknown=flags ? '未共享' : '状态未知';
  const position=self ? (flags.position?'已开启':'已关闭') : p?.pos?'已收到':flags?.position?'等待定位':unknown;
  const tasks=hasTasks ? '已共享 '+quests.length+' 项' : flags?.tasks?'无已共享任务':unknown;
  const carry=!room.caps?.includes('quest-plan')?'旧服不支持':!hasTasks?'需共享任务':
    self ? '随本图任务同步' : !p?.plan?'未收到':p.plan.map!==map?'其他地图':p.plan.carried?.length?'已收到':'暂无勾选';
  const leader=room.leaderId===member.id;
  const callouts=room.hostId===member.id ? (room.callouts?.length?'已共享':'可报点'):'队长管理';
  const route=!leader ? (self && room.followLeader===false ? '已暂停跟随' : !room.squadRoute ? '等待队长开路线' : self ? '跟随队长' : '队员') : room.squadRoute ? (room.squadRoute.mapId===map ? '已共享':'其他地图') :
    flags && (!flags.position || !flags.tasks) ? '需共享位置与任务' : '未共享';
  return ['位置 '+position,'任务 '+tasks,'携带 '+carry,'报点 '+callouts,'顺路 '+route].join(' · ');
}
