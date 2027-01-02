'use strict';

// 中文 Wiki 地图的「开关」和底图里的可交互对象并不一一对应。
// 按地图、用途、位置核对，只把攻略挂到相应操作点，英文名和 ID 仍用于连线。
const bindings = {
  'the-lab': {
    '污水管道撤离闸': 'Sewage Conduit Pump Button',
    '停车场大门撤离闸': 'Parking Gate Switch',
    '库房大门撤离闸': 'Hangar Gate Switch',
    '主电梯撤离闸': 'Main Elevator Power Button',
    '医疗电梯撤离闸': 'Med Elevator Power Button',
    '货运电梯撤离闸': 'Cargo Elevator Power Button',
    '生活区实验室开门': 'Containment Block Power Switch',
    '关灯': null,
  },
  customs: { 'ZB-013撤离点开关': 'ZB-013 Power Switch' },
  reserve: { 'D-2撤离点闸': 'D-2 Power Switch', '地堡密闭门撤离点闸': 'Bunker Hermetic Door Power Switch' },
  interchange: { '通电': 'Mall Main Power Switch', '打开集装箱': 'Object 14 Container Switch',
    'Object #11SR 钥匙卡': 'Saferoom Exfil Unlock Switch' },
  terminal: { '排水': null },
};

const names = {
  'Sewage Conduit Pump Button': '污水管道撤离闸（水泵）',
  'Parking Gate Switch': '停车场大门撤离闸', 'Hangar Gate Switch': '库房大门撤离闸',
  'Containment Block Power Switch': '生活区实验室开门',
  'ZB-013 Power Switch': 'ZB-013 撤离闸', 'D-2 Power Switch': 'D-2 供电闸',
  'D-2 Door Switch': 'D-2 开门按钮', 'Bunker Hermetic Door Power Switch': '地堡密闭门撤离闸',
  'Mall Main Power Switch': '发电站总闸', 'Object 14 Container Switch': '14 号集装箱开门',
  'Saferoom Exfil Unlock Switch': '安全屋刷卡处（#11SR）', 'Saferoom Exfil Switch': '安全屋内关门按钮',
  'Non-Kiba Alarms Switch': '商场警报开关（不含 KIBA）', 'Alarms Switch': '警报开关',
  'Lightkeeper Switch': '灯塔商人开关', 'Sealed Door': '密封门',
  'Fire Trap Switch': '火焰陷阱开关', 'Steam Trap Switch': '蒸汽陷阱开关',
  'Toxic Pool Trap Switch': '毒池陷阱开关', 'Toxic Puddle Trap Switch': '毒液陷阱开关',
  'Shotgun Trap Switch': '霰弹枪陷阱开关',
};
for (const [prefix, lift] of Object.entries({ Main:'主电梯', Med:'医疗电梯', Cargo:'货运电梯' })) {
  names[prefix + ' Elevator Power Button'] = lift + '供电闸';
  names[prefix + ' Elevator Call Button'] = lift + '呼叫按钮';
  names[prefix + ' Elevator Extract Button'] = lift + '撤离按钮';
}

function prepareSwitches(detail) {
  if (!detail.switches) return;
  const lab = detail.key === 'the-lab';
  detail.switches = detail.switches.filter(sw => {
    if (!lab) return true;
    // 水位和停车场警报是上游标记的联动结果，玩家不需要去水下再按一次。
    if (sw.name === 'Water Level Switch' || (sw.name === 'Alarm Switch' &&
        sw.activatedBy?.name === 'Parking Gate Switch')) return false;
    // 电梯口的两步已在撤离卡内说明。仅折叠同一台电梯旁已明确关联的按钮，保留远处电源。
    if (!/ Elevator (Call|Extract) Button$/.test(sw.name)) return true;
    return !(detail.extracts || []).some(e => e.condition?.includes('呼叫') &&
      e.switches?.some(s => s.id && s.id === sw.id) && e.position && sw.position &&
      Math.abs(e.position.y - sw.position.y) < 2 && Math.hypot(e.position.x - sw.position.x, e.position.z - sw.position.z) < 4);
  });
  for (const sw of detail.switches) {
    delete sw.sameMarker;
    sw.displayName = sw.name === 'Alarm Switch'
      ? (detail.key === 'the-labyrinth' ? '关闭中心区警报' : '警报开关')
      : names[sw.name] || sw.name;
  }
  // 灯塔两件对象间隔不足一米，中文 Wiki 没有说明各自用途。保留两组坐标和 ID，仅共用图标。
  if (detail.key === 'lighthouse') {
    const pair = detail.switches.filter(s => s.name === 'Lightkeeper Switch' && s.position);
    if (pair.length === 2) {
      const [a,b] = pair.map(s => s.position);
      if (Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z) < 1) {
        pair[0].displayName += '（相邻 2 处）';
        pair[1].sameMarker = pair[0].id;
      }
    }
  }
}

function attachSwitchGuide(detail, guide) {
  const table = bindings[detail.key];
  if (guide.kind !== 'other' || !table || !Object.hasOwn(table, guide.name)) return false;
  const raw = table[guide.name];
  const name = raw || guide.name;
  const switches = detail.switches ??= [];
  let sw = switches.find(s => s.name === name);
  if (!raw && !sw) {
    sw = { id:'wiki:' + guide.id, name, displayName:name, position:guide.position };
    switches.push(sw);
  }
  if (!sw?.position || Math.abs(sw.position.y - guide.position.y) > 3 ||
      Math.hypot(sw.position.x - guide.position.x, sw.position.z - guide.position.z) > 4) return false;
  sw.wikiDetails = { ...guide, kind:'switch', wikiEn:detail.wiki };
  return true;
}

module.exports = { prepareSwitches, attachSwitchGuide };
