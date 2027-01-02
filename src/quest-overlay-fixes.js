'use strict';

// 旧网页补录对击杀、上交和放置一律填 1。只取带单位的明确数量，避免把宿舍号、口径、等级当成件数。
function overlayObjectiveCount(text) {
  const amount = /(?:^|[^\d.,，])([1-9]\d{0,2}(?:[,，]\d{3})+|[1-9]\d*)\s*(?:名|个|只|次|把|美元|卢布|欧元)\s*(?:而不死亡)?\s*$/.exec(text)
    || /(?:击杀|消灭)\s*([1-9]\d*)\s*(?:名|只)/.exec(text);
  if (!amount) return 1;
  const count = Number(amount[1].replace(/[,，]/g, ''));
  return Number.isSafeInteger(count) && count > 0 ? count : 1;
}

function overlayAnyMap(text) {
  return /^\s*在?任意地图/.test(text);
}

// 中文攻略按标记 ID 编号，物资表按场景组顺序排列。用标记对应说明，不能按数组下标配图。
const folderSpots = new Map([
  ['6aa71c8c456c0cb8376c0f01','左侧打包石料下方'],
  ['6aa71ca7de6dbef5ef51d001','右侧箱子下方'],
  ['6aa71cbcab4d9ab64da86101','右侧箱子与车厢的缝隙'],
]);

const markedRooms = require('./marked-room-zones.json');

// 「撤退失败」攻略要求靠近森林转移点、走到两间营房中央。对应储备站转移点 19 和
// SPT level139 的 IndoorTrigger 110、113。室内中心可用于指路，无法据此推断任务判定范围。
const retreatVisits = new Map([
  ['6afff81825e7cd0e1237ebb5-0', [206.99, -216.86, 215.99, -6.34, -202.36]],
  ['6afff81825e7cd0e1237ebb5-1', [189.45, -217.35, 190.63, -6.1, -215.35]],
  ['6afff81825e7cd0e1237ebb5-2', [156.11, -234.74, 159.31, -6.13, -236.05]],
]);

function retreatVisit(o) {
  const fix = retreatVisits.get(o.id);
  if (!fix || o.type !== 'visit' || o.zones?.length !== 1) return;
  const [oldX, oldZ, x, y, z] = fix;
  const p = o.zones[0];
  // 仅替换旧补录统一生成的 24 米方框。将来有实测轮廓或新位置时沿用新数据。
  if (p.map !== '5704e5fad2720bc05b8b4567' || p.x !== oldX || p.z !== oldZ || p.y !== 0 ||
      p.top !== 2 || p.bottom !== -2 || p.outline?.length !== 4 ||
      !p.outline.every(([a,b]) => Math.abs(a-oldX) === 12 && Math.abs(b-oldZ) === 12)) return;
  Object.assign(p, {x,y,z,outline:[]});
  delete p.top;
  delete p.bottom;
}

function markedRoomZone(o) {
  // 旧补录把放置目标记作访问，储备站的高度甚至取了 -10000 和天花板的中点。
  // 保留同图一个目标、多个判定区的关系。新版已有真实点或改过任务时不能覆盖。
  const record = markedRooms[o.id];
  if (!record || o.type !== 'visit' || !o.text.includes('蓝色文件夹') ||
      o.maps?.length !== 1 || o.maps[0] !== record.map || o.zones?.length !== record.original.length ||
      o.zones.some((p,i)=>p.map!==record.map || [p.x,p.y,p.z].some((v,j)=>v!==record.original[i][j]))) return;
  o.type = 'plantItem';
  o.itemIds = [record.item];
  o.itemTotal = o.count = 1;
  o.zones = record.zones.map(({x,y,z,top,bottom,outline})=>({map:record.map,x,y,z,top,bottom,outline:structuredClone(outline)}));
}

function chemicalEvidence(o) {
  const folder = '5939e5a786f77461f11c0098', key = '5780cfa52459777dfb276eb1';
  if (o.id === '5979fc2686f77426d702a0f2' && o.type === 'findQuestItem' && o.item === folder) {
    // 220 钥匙是另一项收集、上交目标。0013 在海关货运车厢，真正的开门任务是「化学品 - 2」。
    o.requiredKeys = (o.requiredKeys || []).map(group=>group.filter(id=>id!==key)).filter(g=>g.length);
    o.text = '在海关货运车厢找到 0013 号保险文件夹（三处随机刷新一处）';
    if (o.spots?.length === folderSpots.size && new Set(o.spots.map(p=>p.markerId)).size === folderSpots.size &&
        o.spots.every(p=>folderSpots.has(p.markerId))) {
      const byId = new Map(o.spots.map(p=>[p.markerId,p]));
      o.spots = [...folderSpots].map(([id,label])=>({...byId.get(id),label,locationHint:label}));
    }
  }
  if (o.id === '5979fc7e86f77426d702a0f4' && o.type === 'giveQuestItem' && o.item === folder)
    o.text = '上交 0013 号保险文件夹';
  if (o.itemIds?.length !== 1 || o.itemIds[0] !== key) return;
  if (o.id === '5979fc5386f77426d702a0f3' && o.type === 'findItem') o.text = '找到宿舍 220 房间钥匙';
  if (o.id === '5979fc9286f77426d702a0f5' && o.type === 'giveItem') o.text = '上交宿舍 220 房间钥匙';
}

function correctQuestObjectives(task) {
  for (const o of task.objectives || []) {
    if (!o?.text) continue;
    if (task.id === '5979f9ba86f7740f6c3fe9f2') {
      // 攻略细化为具体钥匙，截图仍显示「上交物品」。只给同一目标 ID 保留游戏原文。
      const text = o.text;
      chemicalEvidence(o);
      if (text && o.text !== text) o.gameText ??= text;
    }
    if (task.id === '6a88255e8636c03a2d09ba37') markedRoomZone(o);
    if (task.id === '6afff81825e7cd0e1237ebb5') retreatVisit(o);
    // 「金色失物」普通打火机也放在 303 室桌边，旧版拖车停车场工棚在五百米外。
    if (task.id === '5979eee086f774311955e614' && o.id === '5979ef7986f77431307dc514' &&
        o.type === 'plantItem' && o.text.includes('303') && o.zones?.some(p=>p.x===180.56 && p.z===149.34) &&
        o.requiredKeys?.length===1 && o.requiredKeys[0].length===1 && o.requiredKeys[0][0]==='5913611c86f77479e0084092') {
      o.requiredKeys = [['593aa4be86f77457f56379f8']];
    }
    if (task._eftarkov) {
      if (o.count === 1) o.count = overlayObjectiveCount(o.text);
      // 分阶段任务还包含指定地图的撤离、转移目标。它们的地图不能限制另一个任意图击杀目标。
      if (o.maps?.length && overlayAnyMap(o.text)) o.maps = [];
    }
    // 「成功的关键」第二本的取得和上交绑定相同任务道具，只有上交的中文序号重复。
    if (task.id === '5ae4498786f7744bde357695' && o.id === '5ae9c10686f774703201f146' &&
        o.item === '5ae9a4fc86f7746e381e1753' && o.text === '上交服装设计手册（一）') {
      o.text = '上交服装设计手册（二）';
    }
    // 「情报之源」的北方载具属于海岸线，灯塔对应另一项通往军事基地的路。
    if (task.id === '63966faeea19ac7ed845db2c' && o.id === '6a87327649a8cc114421ca8c' &&
        o.maps?.length === 1 && o.maps[0] === '5704e554d2720bac5b8b456e' &&
        o.text === '在灯塔幸存，并通过“通往北方的路”载具撤离点撤离') o.text = '在海岸线幸存，并通过“通往北方的路”载具撤离点撤离';
  }
}

module.exports = { overlayObjectiveCount, overlayAnyMap, correctQuestObjectives };
