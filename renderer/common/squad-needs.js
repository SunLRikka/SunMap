import { peerLabel } from './room.js';
import { carryRequests } from './carry-request.js';

// 只读取当前房间与模式下的实时或离线共享。空快照不能推断设施已满级。
// api.squadNeeds() → { mode, peers:[{id, name, levels:null|{[module]:number}, hideout:null|[{itemId,module,level,count,fir,known}]}] }
export function bindNeedOwner(select, peers, selected, change) {
  const options = [new Option('我', '')];
  const names = peers.map(p => ({id:p.id,nick:p.name}));
  for (const peer of names) options.push(new Option(peerLabel(peer,names), peer.id));
  select.replaceChildren(...options);
  select.value = selected || '';
  select.onchange = () => change(select.value);
  select.disabled = !peers.length;
}

// 本局备货只绑定到当前房间和玩家自己的携带清单，不参与任务缺口计算。
export function localPreparations(records, scope) {
  if (!scope) return [];
  const result = [];
  for (const record of records || []) {
    if (!record.startsWith('i:prep|' + scope + '|')) continue;
    const [, , peerId, source, itemId, n, ...extra] = record.split('|');
    if (extra.length || !peerId || !['task','hideout'].includes(source)
        || !/^[a-f0-9]{24}$/.test(itemId) || !/^[1-9]\d{0,3}$/.test(n)) continue;
    result.push({record,key:record.slice(0,record.lastIndexOf('|')),peerId,source,itemId,count:Number(n)});
  }
  return result;
}

// 本图明确提出的需求覆盖同类推算数量，不能让普通请求覆盖同一物品的带勾要求。
export function mergePeerRequests(rows, records, itemName) {
  const result = rows.slice();
  for (const request of carryRequests(records)) {
    if (request.fir) continue;
    const {source,itemId,count} = request;
    const index = result.findIndex(r => r.source === source && r.itemId === itemId && !r.fir);
    const row = result[index];
    const merged = {source,itemId,missing:count,known:true,fir:false,request,
      name:row?.name || itemName(itemId),label:row ? '已提出需求 · '+row.label : '已提出需求'};
    if (index < 0) result.push(merged);
    else result[index] = merged;
  }
  return result;
}

// 资料库点击普通材料后在主图打开该队友的藏身处清单。主图再核实队友和最新需求。
export function openSquadCarry(api, peer, row) {
  if (!peer || !row?.itemId || row.fir) return Promise.resolve(false);
  return api.openSquadCarry({ peerId:peer.id, itemId:row.itemId });
}
