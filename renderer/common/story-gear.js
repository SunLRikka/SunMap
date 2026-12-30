'use strict';

// 依据 storylines、storylines-branches 的攻略及 maps-dump 转移条件逐目标核对。
// items 混有搜寻目标、制作材料、奖励及入场物品，不能从名称或类型自动推断。
// 物品名随 ID 保存一份，任务专用品（如飞行记录仪）不一定能在经济快照里查到。
const groundZero = '653e6760052c01c1c805532f'; // 中心区
const factory = '55f2d3fd4bdc2d5f408b4567'; // 工厂
const streets = '5714dc692459777137212e12'; // 塔科夫街区
const labs = '5b0fc42d86f7744a585f9105'; // 实验室
const shoreline = '5704e554d2720bac5b8b456e'; // 海岸线
const woods = '5704e3c2d2720bac5b8b4567'; // 森林
const customs = '56f40101d2720b2a4d8b45d6'; // 海关
const interchange = '5714dbc024597771384a510d'; // 立交桥
const reserve = '5704e5fad2720bc05b8b4567'; // 储备站
const lighthouse = '5704e4dad2720bb55b8b4567'; // 灯塔
const labyrinth = '6733700029c367a3d40b02af'; // 迷宫
const icebreaker = '69af492a4819ea4ba10a69c5'; // 破冰船

const labsCard = ['5c94bbff86f7747ee735c08f', 'TerraGroup实验室访问钥匙卡'];
const recorder = ['67bde22566ca1d79a202462f', '坠毁飞机的飞行记录仪'];
const warehouse = ['66acd6702b17692df20144c0', 'TerraGroup 仓库钥匙卡'];
const apartment = ['67ee7680562d5057e60ccc3a', 'TerraGroup 集团公寓钥匙'];
const recoded = ['68c14b734a7e0bada00f8fd4', '重新编码后的 A.P. 公寓门锁钥匙卡 (绿)'];
const mysterious = ['64ccc25f95763a1ae376e447', '神秘房间符号钥匙'];
const dealership = ['63a397d3af870e651d58e65b', '车行封闭区域钥匙'];
const hacker = ['68e63a53371639e1e4004b6e', '本地网络黑客入侵装置'];
const labOffice = ['658199aa38c79576a2569e13', 'TerraGroup科学家办公室钥匙'];
const dorm314 = ['5780cf7f2459777de4559322', '宿舍楼 314 房间符号钥匙'];
const vo = ['5d80c62a86f7744036212b3f', 'RB-VO 符号钥匙'];
const bk = ['5d80c60f86f77440373c4ece', 'RB-BK 符号钥匙'];
const pkpm = ['5ede7a8229445733cb4c18e2', 'RB-PKPM 符号钥匙'];
const abandoned = ['63a3a93f8a56922e82001f5d', '废弃工厂符号钥匙'];
const victim = ['68e96180901b9b10270f1eed', '邪教受害者公寓钥匙'];
const tools = ['590c2e1186f77425357b6124', '一套工具'];
const kord = ['68cc09872bdcc15c010c2668', '14-4 KORD 站点 K.Arshavin 钥匙卡 (修复)'];
const usb = ['590c621186f774138d11ea29', '加密U盘'];
const dorm110 = ['59136e1e86f774432f15d133', '宿舍110房间钥匙'];
const zmeisky = ['68e960db934bf7b02d005dab', 'Zmeisky 巷 3 号公寓钥匙'];
const shack = ['68e95f4fa4a577e907015787', 'Reshala 窝棚钥匙'];
const knossos = ['679b9716597ba2ed120c3d3f', 'Knossos LLC 设施钥匙'];
const labrys = ['679b9819a2f2dd4da9023512', 'Labrys 访问钥匙卡'];
const dspt = ['62e910aaf957f2915e0a5e36', 'Digital secure DSP无线电收发器'];
const armband = ['68dbc04cd700686fbf0d77bd', 'Bogatyr 小队臂章'];
const dogtag = ['68da4fa81ddecb1cc0077aee', 'Moreman 的狗牌'];
const amulet = ['68da4fe6f0e86677fe06bfe4', 'Strelets 护身符'];
const postcard = ['68da51d8f0e86677fe06c9b7', 'Taran 的明信片'];
const audio = ['68d152b9915f131d4e05ee6c', 'Voevoda 的录音机'];
const yellow = ['624c0b3340357b5f566e8766', 'RSP-30 反应式信号弹（黄色）'];
const ammo = ['5e023d34e8a400319a28ed44', '7.62x54R 7BT1'];
const shipKit = ['6a8c4c7999baf8bd5802f7fe', 'Sudak-Tudak 船用维修工具包'];
const explosive = ['69a0174087a75d2cbd0842e8', 'SZ-1 炸药'];
const kirasa = ['5b44d22286f774172b0c9de8', 'BNTI Kirasa-N（胸甲-N）防弹衣'];
const mask = ['59e7715586f7742ee5789605', '呼吸面罩'];
const kruglov = ['67bdea8667098e658f064695', '克鲁格洛夫的钥匙卡'];
const black = ['5c1d0f4986f7744bb01837fa', '实验室钥匙卡·黑'];
const elektronik = ['68e95d71a3d110355b03e529', 'Elektronik 的钥匙'];
const activated = ['67bdf04d66ca1d79a2024637', '已激活的克鲁格洛夫钥匙卡'];
const kerman = ['67c033fd0610e91bea056998', '以 Kerman 提供的哈希代码重新编码的钥匙卡'];
const evidence = ['67c033719dacd7c19f0f9f46', '装有 TerraGroup 罪证的 Alpha-1 安全箱'];
const letter = ['68f213f8ea61d1803707cf7a', 'Prapor 给港口检查点的信'];
const pkpts = ['68e9654d72488961110dbf69', 'RB-PKPTS 钥匙'];
const prapor = ['67c04a6f9152fbdfa306cc66', '以 Prapor 提供的哈希代码重新编码的钥匙卡'];
const director = ['6761a6f90575f25e020816a4', '公司主管办公室钥匙'];
const dataDrive = ['67c04b8de7a5da1e070f6dec', '地形情报军用闪存'];
const stash = ['6a8d581fe74010bf70069d83', '灯塔岛藏匿点钥匙'];
const voAmulet = ['6908ef28e594d0dd30029936', 'RB-VO 房间的神圣护身符'];
const pkpmAmulet = ['6908ef2f7dbe02178d0c110b', 'RB-PKPM 房间的神圣护身符'];
const bkAmulet = ['6908ef62000c157bfb0a3b85', 'RB-BK 房间的神圣护身符'];
const factoryAmulet = ['6908edf0a99bfa6b670f825f', '废弃工厂的神圣护身符'];
const mysteriousAmulet = ['6908ef18d3e8386fcc04ac77', '神秘房间的神圣护身符'];
const dormAmulet = ['6908ef2267e0b25ac409e8a9', '宿舍 314 房间的神圣护身符'];
const unknown = ['67c04dac9320f644db06f45c', '未知名称钥匙卡'];

// 白卡、Labrys 和结局票据由本人使用，不能由队友替代。白卡按单次入场、
// 收发器按单次上岛、黑客装置按同一次安放计数，多个章节同时追踪也只需一件。
const uniqueUses = new Set([labsCard[0], dspt[0], hacker[0]]);
const rules = new Map();
function add(objectives, maps, gear) {
  for (const id of objectives) {
    if (!rules.has(id)) rules.set(id, []);
    rules.get(id).push({ maps, ...gear });
  }
}

// 塔科夫之旅走两处转移点之一。陨落星辰的记录仪在森林取得，海岸线才要带。
add(['6ab60f8d89276664fa4f2317'], [factory, streets, labs], {
  items: [labsCard], notes: ['从工厂或塔科夫街区转移至实验室，任选一处。'],
});
add(['6ab60f8d57a1e9da28e85218', '6ab6295c4798e6539452ad01', '6ab60f8dde6b106c9704c519'], [labs], { items: [labsCard] });
add(['6ab719d91ce69c31b166cf08'], [shoreline], { items: [recorder] });

// 无名者：公寓钥匙在疗养院取得，进入街区公寓才使用。密室还需要改写过的绿卡。
add(['6ab76409697273bc82a91301', '6ab78fa591bc873c6e978a05', '6ab78fa54dde9d2663120506', '6ab78fa5e68f7f1633c8f307'], [labs], { items: [labsCard] });
add(['6ab78fa54d57c01e02ecb804', '6aba365a262ef12b8fcd5905'], [factory], { keys: [[warehouse]] });
add(['6ab78fa5fc84db541ca59c10', '6ab78fa50183da157485c811'], [streets], { keys: [[apartment]] });
add(['6ab78fa520b52098973d0112', '6ab78fa531c6f18d9c56f613', '6ab78fa582c515bda85ad714', '6ab78fa5f2c3984e9d8af315', '6ab78fa57d07442e9f85a916'], [streets], {
  keys: [[apartment], [recoded]],
});

// 神秘蓝焰：同一组里任选一把，不同组则都需要。机房安放也是 Boreas 的共用目标。
add(['6ab8263996b4a9d781e80902'], [streets], { keys: [[mysterious, dealership]] });
add(['6ab82745cd01a68c334d3801', '6ab8c7bc34ae73b018150308'], [labs], { items: [labsCard, hacker] });
// 中心区和邮政车的取物路线另参 TarkovKit 英文剧情指南。
add(['6ab8281682f2e1ffa6409702'], [groundZero], {
  keys: [[labOffice]], notes: ['走中心区科学家办公室路线才需此钥匙，也可去灯塔或实验室。'],
});
add(['6ab8281682f2e1ffa6409702'], [labs], {
  items: [labsCard], notes: ['三个地点任选一处。'],
});
add(['6ab82ae066cd03d6031a8601'], [streets], {
  notes: ['建议带录音机 ×1，在局内听完三盘磁带，再取蓝图。'],
});
add(['6ab82ae0baf8e913e3c8f702'], [streets], { notes: ['邮政快递车钥匙可在蓝色邮车右后轮旁取得。'] });

// 他们已经来了：两次阅读的备选地图不同，不能把全部符号钥匙合并到一张图。
// 英文 Wiki 署名转载：eftbuddy.app/storyline/they-are-already-here。
add(['6ab8324d0a5297ec69539b02', '6ab8324d1a6630e431226909'], [customs], { keys: [[dorm314]] });
add(['6ab8324d0a5297ec69539b02', '6ab8324d1a6630e431226909'], [reserve], { keys: [[vo, bk, pkpm]] });
add(['6ab8324d1a6630e431226909'], [streets], { keys: [[abandoned]] });
add(['6ab8324d7e11fd987cd75905', '6ab8324dab21830706a3ca06'], [streets], { keys: [[victim]] });
add(['6ab8324daa6911233b71900c'], [shoreline], { items: [tools] });
add(['6ab8324dd1ab1e914305ee13', '6ab8324dafbae3270a29c214', '6ab8324d0382811a08aada15', '6ab8324de4b9ecd80df1b716'], [interchange], {
  keys: [[kord]], items: [usb], notes: ['建议带录音机 ×1，在局内播放保险箱里的磁带。'],
});
// 第二次进站是取回已经插入的 U 盘。
add(['6ab8324de48ccde5d1bd7d17', '6ab8324d9d8bf4c8088f5a19', '6ab8324d9305acdd906e331a', '6ab8324d4a2b854d5f2b261b'], [interchange], {
  keys: [[kord]],
});

// 意外证人与探秘“迷宫”。观察室钥匙在迷宫内的尸体上取得。
add(['6ab86f5379628da6aaae8502'], [customs], { keys: [[dorm110]], notes: ['也可在海关 17 号仓库一层更衣柜寻找钥匙。'] });
add(['6ab86f5332a3d10ff98ee104', '6ab86f5312d2817a0f526705', '6ab86f533ecd7ee17de05306'], [streets], { keys: [[zmeisky]] });
add(['6ab86f530c37fe587e65e30f', '6ab86f5349f44353498e7f10'], [customs], { keys: [[shack]] });
add(['6ab88f0eca4953da69d73f03'], [shoreline], { keys: [[knossos]] });
add(['6ab88f0e513b875fb92e0b04'], [shoreline, labyrinth], { keys: [[knossos]], items: [labrys] });

// Batya：灯塔商人需在战局内当面交付。总目标列出整组，分目标仅列相关物品。
const island = { items: [dspt], notes: ['前往灯塔岛需使用已编码的收发器。'] };
add(['6ab8b19318107a0fd01a6a0f', '6ab8b193c8beed2e02fc5b21', '6ab8b193ceab28412f2cb523', '6aba34cbaab0d6a3b1cff402', '6aba47f29d0dc1cfb02cd501', '6aba47f2297b665ed6839902'], [lighthouse], island);
const squad = [armband, dogtag, amulet, postcard, audio];
add(['6ab8b193bb8dc3fc6b1ae710'], [lighthouse], { ...island, items: [dspt, ...squad] });
['6ab8b193173151bb3eb83411', '6ab8b193b9881c9325dfde12', '6ab8b1934bb1d76d9bf00113', '6ab8b193c747f8eb3b9f3214', '6ab8b193a1ec0c0b9282b415'].forEach((id, index) => {
  add([id], [lighthouse], { ...island, items: [dspt, squad[index]] });
});

// Boreas：司机收货在战局内。普通商人交货、制造和船上拾取的门卡不计。
add(['6ab8c58ecbb0946790f09f03'], [woods], { items: [tools] });
add(['6ab8c6a563b6a06cdb644c02'], [reserve], { items: [yellow] });
const btrMaps = [woods, lighthouse, streets];
add(['6ab8c6a5e3e48ab1b7eb9706'], btrMaps, { items: [[...ammo, 200]] });
add(['6ab8c7bc74f2d14e49495223'], btrMaps, { items: [kirasa] });
add(['6ab8c7bcf4d3c06786f7d224'], btrMaps, { notes: ['携带可装入 Kirasa-N 的 5 级及以上防弹插板 ×2，交给 BTR 司机。'] });
add(['6ab8c7bc62523ebd50043025'], btrMaps, { items: [[...mask, 5]] });
const evacuation = ['如从直升机撤离，备绿色信号棒 ×1 和 2,500 欧元。'];
add(['6ab8c6a5c2498a7f4c332a0d'], [shoreline], { items: [shipKit], notes: evacuation });
add(['6ab8c6a585be5e65eff9c80e'], [icebreaker], { items: [shipKit], notes: evacuation });
add(['6ab8c6a523b9bcc3ce963214', '6ab8c7bcc855d97b976f850a'], [shoreline], { items: [shipKit, explosive], notes: evacuation });
add(['6ab8c7bcdb45c8b5b0210701', '6ab8c7bc58ade882f661cb0b'], [icebreaker], {
  items: [explosive], notes: ['从海岸线或灯塔转移另需船用维修工具包 ×1。', ...evacuation],
});
add(['6ab8c7bc4cb7f9757e93d602', '6ab8c7bcac2c68470d2c7703', '6ab8c7bc306ea6f54e3f0b0d', '6ab8c7bce5c5f5e5aa63470e'], [icebreaker], { items: [explosive] });

// 门票：主卡、加密装置和危险货物都是进图去拿的，黑卡是开门用的。
add(['6ab9a0c35b1e8f639d76a603', '6aba06cec469d563f9c88504'], [labs], { items: [labsCard] });
add(['6aba06ceea65fd1474203f02'], [labs], { keys: [[black]], items: [labsCard] });
add(['6aba07dcc0e63a7021082c01'], [streets], { keys: [[elektronik]] });
add(['6aba1844df2180b49568850b'], [reserve], { keys: [[pkpts]] });
add(['6aba365aafc837f32b7b8e03'], [customs], { keys: [[director]] });
add(['6aba365a90de27d56d72a707'], [lighthouse], { ...island, items: [dspt, dataDrive] });
add(['6aba365a6bb29d42f6415b0a'], [lighthouse], { items: [dspt], notes: [...island.notes, '携带 PMC 狗牌 ×100，等级和阵营不限。'] });
add(['6aba3f565c68017c8ee07601'], [reserve], { keys: [[vo]] });
add(['6aba3f568bfeba029b95f202'], [reserve], { keys: [[pkpm]] });
add(['6aba3f561138111ee0b40403'], [reserve], { keys: [[bk]] });
add(['6aba3f56f65bbde72420f104'], [streets], { keys: [[abandoned]] });
add(['6aba3f562a854bb391899d05'], [streets], { keys: [[mysterious]] });
add(['6aba3f568d1c5710b5ca9706'], [customs], { keys: [[dorm314]] });
add(['6aba3f56fe14e6b936c46e0c'], [lighthouse], {
  ...island, keys: [[stash]],
  items: [dspt, voAmulet, pkpmAmulet, bkAmulet, factoryAmulet, mysteriousAmulet, dormAmulet],
});

// 同一读卡器在首次尝试和最终入场各用一次。按所选路线中出现的目标区分票据，
// 不按本地化结局名判断，也不在尚未选择结局时把四条路线的物品同时列出。
const firstChecks = ['6aba0b9e394dfc1d5dac3c02', '6aba0b9e8f7de6d27c8a7003'];
const finalCheck = '6aea5f5be53ca10802b1c002';
const activation = '6aba0b9ea9ff29804f16ac01';
const tickets = new Map([
  ['6aba513388dcab8367be0a0e', { items: [kerman, evidence] }],
  ['6aba0b9e2f00e58fb67da60c', { items: [letter] }],
  ['6aba1a8cc1c8aeb3c49bf604', { items: [prapor] }],
  ['6aba47f219138d9d4b759503', { items: [unknown] }],
]);
const repair = '建议带一套工具 ×1 修理泵站面板，也可在码头内拾取。';
for (const [id, ticket] of tickets) add([id], [shoreline], { ...ticket, notes: [repair] });
add([...firstChecks, finalCheck], [shoreline], { check: true });

function ticketGear(id, steps) {
  const route = new Set((steps || []).map(step => step.objId));
  const ticket = [...tickets.keys()].find(key => route.has(key));
  if (!ticket) return { notes: ['根据所选结局准备对应的通行凭证。'] };
  if (id === finalCheck) return { ...tickets.get(ticket), notes: [repair] };
  return { items: [route.has(activation) ? activated : kruglov] };
}

// 未选地图时也要表达跨图任选关系，不能把海关和储备站的钥匙列成两组必带。
const alternatives = new Map([
  ['6ab8281682f2e1ffa6409702', '三处任选其一，中心区用办公室钥匙，实验室用白卡，灯塔无需钥匙。'],
  ['6ab8324d0a5297ec69539b02', '任选一处阅读，森林和海岸线无需钥匙。'],
  ['6ab8324d1a6630e431226909', '任选一处阅读，带对应房间的钥匙即可。'],
]);

export function storyGearMapIds(step) {
  return [...new Set((rules.get(step?.objId) || []).flatMap(rule => rule.maps))];
}

export function storyGearForStep(step, mapId = null, steps = []) {
  const keys = [], items = [], notes = [];
  for (const rule of rules.get(step?.objId) || []) {
    if (mapId && !rule.maps.includes(mapId)) continue;
    const gear = rule.check ? ticketGear(step.objId, steps) : rule;
    for (const group of gear.keys || []) {
      const ids = group.map(([id]) => id);
      if (!keys.some(k => k.ids.join() === ids.join())) keys.push({ ids, names: group.map(([, name]) => name) });
    }
    for (const [id, name, count = 1] of gear.items || []) {
      if (items.some(it => it.id === id)) continue;
      const item = { id, name, count, total: count };
      if (uniqueUses.has(id)) item.uniqueUse = true;
      items.push(item);
    }
    for (const note of gear.notes || []) if (!notes.includes(note)) notes.push(note);
  }
  if (!mapId && alternatives.has(step?.objId)) {
    const group = { ids: keys.flatMap(k => k.ids), names: keys.flatMap(k => k.names) };
    keys.splice(0, keys.length, group);
    notes.splice(0, notes.length, alternatives.get(step.objId));
  }
  return { mapId, empty: !keys.length && !items.length && !notes.length, keys, items, notes };
}
