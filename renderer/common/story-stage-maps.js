// 中文 Wiki 的 maps 只记录有图钉的位置。撤离、击杀、跨图转移等目标也有地图归属。
// 顺序会随路线选择改变，同名阶段也可能各有 ID。只认 objId，不从标题或奖励解锁地图推测。
const mapIds = {
  中心区: '653e6760052c01c1c805532f',
  立交桥: '5714dbc024597771384a510d',
  海关: '56f40101d2720b2a4d8b45d6',
  工厂: '55f2d3fd4bdc2d5f408b4567',
  森林: '5704e3c2d2720bac5b8b4567',
  海岸线: '5704e554d2720bac5b8b456e',
  塔科夫街区: '5714dc692459777137212e12',
  实验室: '5b0fc42d86f7744a585f9105',
  灯塔: '5704e4dad2720bb55b8b4567',
  迷宫: '6733700029c367a3d40b02af',
  储备站: '5704e5fad2720bc05b8b4567',
  破冰船: '69af492a4819ea4ba10a69c5',
  码头: '65cc8f81a9aac3e77d0cfd3e',
};

const additions = {
  // 塔科夫之旅
  '6ab5d3cc1b4d3880e1783101': '中心区', // 逃离中心区
  '6ab60f8d2a7841b09f8d6e04': '立交桥', // 幸存并从立交桥撤离或进入立交桥3次
  '6ab60f8d5c5a6ff4abfe0c08': '海关', // 幸存并从海关撤离或进入海关3次
  '6ab60f8d9d953e1e2135450b': '工厂', // 幸存并从工厂撤离或进入工厂3次
  '6ab60f8d241a64361d01640d': '森林', // 在森林击杀任意目标 3 个
  '6ab60f8dd35fc0f3adb9340e': '森林', // 幸存并从森林撤离或进入森林3次
  '6ab60f8d42bf5777ca5aae15': '海岸线', // 幸存并从海岸线撤离或进入海岸线3次
  // 攻略写明可从工厂或塔科夫街区转移到实验室。地图解锁奖励不算任务目标。
  '6ab60f8d89276664fa4f2317': '工厂 塔科夫街区 实验室', // 前往 TerraGroup 秘密设施
  // 无名者
  '6ab790907b7fa8061572f901': '塔科夫街区', // 获取勒热夫斯基的个人物品
  '6ab78fa5db1205f8de371609': '海岸线', // 获取 A.P. 的个人物品
  '6ab78fa5030c688ce5879b0a': '海岸线', // 获得 A.P. 的数据存储设备
  // 公寓及隐藏房间内的文件同属街区，前段疗养院房间的钥匙与 U 盘在海岸线。
  '6ab78fa50183da157485c811': '塔科夫街区', // 调查 A.P. 的公寓
  '6ab78fa520b52098973d0112': '塔科夫街区', // 进入A.P.公寓里的隐藏房间
  '6ab78fa531c6f18d9c56f613': '塔科夫街区', // 研究 A.P.办公室里的 TerraGroup文件
  '6ab78fa582c515bda85ad714': '塔科夫街区', // 研究“蓝冰”催化剂在“无名者”的协议中扮演什么角色
  '6ab78fa5f2c3984e9d8af315': '塔科夫街区', // 深入了解“无名者”的协议
  '6ab78fa57d07442e9f85a916': '塔科夫街区', // 查出“无名者”与塔科夫之间的联系
  // 他们已经来了
  '6ab8324d9c718e340f9a3504': '灯塔', // 在行刑室里寻找邪教徒受害者的更多消息
  '6ab8324dab21830706a3ca06': '塔科夫街区', // 调查邪教受害者的公寓
  '6ab8324d53f291018e8ffc08': '工厂 森林 海关 海岸线', // 找到并消灭邪教徒祭司 1 名
  '6ab8324d14d4519d5614b30b': '海岸线', // 调查 Sordi 塔楼周围的区域
  '6ab8324daa6911233b71900c': '海岸线', // 修复 Sordi 通讯塔
  '6ab8324d39279ffb563f2c0e': '森林', // 调查标有“世界之眼”的邪教徒房屋
  '6ab8324dec0757b37811950f': '灯塔', // 调查被打砸一空的邪教徒房间
  // 14-4 KORD 站点的两次行动均从立交桥进入和撤离。
  '6ab8324dafbae3270a29c214': '立交桥', // 恢复站点的供电
  '6ab8324d0382811a08aada15': '立交桥', // 启动机房内的冷却系统
  '6ab8324de4b9ecd80df1b716': '立交桥', // 插入U盘以下载数据
  '6ab8324de48ccde5d1bd7d17': '立交桥', // 彻底调查代号 14-4 KORD 的 ARRS 站点
  '6ab8324d3e797844f63a9a18': '立交桥', // 以幸存状态撤离立交桥
  '6ab8324d9d8bf4c8088f5a19': '立交桥', // 想办法断开站点与外部代理之间的连接
  '6ab8324d9305acdd906e331a': '立交桥', // 将 ARRS 站点回滚至备用配置
  '6ab8324d4a2b854d5f2b261b': '立交桥', // 从 ARRS 站点回收 U 盘
  '6ab8324d2d3223d678ecff1c': '立交桥', // 以幸存状态撤离立交桥
  // 意外证人
  '6ab86f5379628da6aaae8502': '海关', // 搞清楚科兹洛夫到底被卷进什么麻烦里了
  '6ab86f5312d2817a0f526705': '塔科夫街区', // 了解 Skier 这位同伙的更多信息
  '6ab86f533ecd7ee17de05306': '塔科夫街区', // 阅读从 Skier 同伙的公寓里找到的文件
  '6ab86f53b65754a449562f0a': '塔科夫街区', // 调查阿纳斯塔西娅公寓的入口
  '6ab86f5311164f0140fc480b': '塔科夫街区', // 深入了解阿纳斯塔西娅
  '6ab86f532cfce8c452f0690d': '海关', // 捜索偷袭位置周围
  '6ab86f5349f44353498e7f10': '海关', // 调查 Reshala 的窝棚
  '6ab86f5309712ceb02a1a112': '海岸线', // 找到并获取科兹洛夫的证据
  // 探秘“迷宫”
  '6ab88f0eca4953da69d73f03': '海岸线', // 找到疗养院地下设施的入口通道
  '6ab88f0e513b875fb92e0b04': '海岸线 迷宫', // 进入设施
  '6ab88f0e42e8169093448008': '迷宫', // 收集小队的更多消息
  '6ab88f0e3b2393003232030a': '迷宫', // 调查科学家的尸体
  '6ab88f0e506eeeed4b40a80c': '迷宫', // 听办公室里的录音带
  // Batya
  // 鸟巢、旋转木马及档案在立交桥。花楸树和伏击地点在森林。
  '6ab8b193b5974b44a8a24501': '立交桥', // 调查 Bogatyr 小队的遭遇
  '6ab8b1935bd9b85bbd6f0102': '立交桥', // 收集 Bogatyr 小队的更多消息
  '6ab8b193fdcaf4a35e472904': '森林', // 找到 Bogatyr 小队的更多消息
  '6ab8b193bee266a56892bf06': '森林', // 检查 Moreman 的尸体
  '6ab8b193fa1e1da5c9df2008': '立交桥', // 深入了解 Taran
  '6ab8b1937a9a171afaf7d509': '立交桥', // 找到 Bogatyr 小队成员的个人档案
  '6ab8b193aa0f66de6c59a50a': '立交桥', // 深入了解 Voevoda
  '6ab8b1934bcbc5c1ce5a170b': '立交桥', // 深入了解 Strelets
  '6ab8b19318107a0fd01a6a0f': '灯塔', // 想办法接触 Lightkeeper
  '6ab8b193bb8dc3fc6b1ae710': '灯塔', // 把 Bogatyr 小队的物品交给Lightkeeper
  '6ab8b193173151bb3eb83411': '灯塔', // 将 Bogatyr 小队臂章交给 Lightkeeper
  '6ab8b193b9881c9325dfde12': '灯塔', // 将 Moreman 的狗牌交给 Lightkeeper
  '6ab8b1934bb1d76d9bf00113': '灯塔', // 将 Strelets 的护身符交给 Lightkeeper
  '6ab8b193c747f8eb3b9f3214': '灯塔', // 将 Taran 的明信片交给 Lightkeeper
  '6ab8b193a1ec0c0b9282b415': '灯塔', // 将 Voevoda 的录音机交给 Lightkeeper
  '6ab8b193c8beed2e02fc5b21': '灯塔', // 和 Lightkeeper 交谈
  '6ab8b193ceab28412f2cb523': '灯塔', // 收集 Lightkeeper 的文件
  // Boreas
  '6ab8c58e3e241c10fd066202': '森林', // 在森林找到通讯基站下的设备
  '6ab8c6a5c9a885b5deed2c01': '储备站', // 在储备站击杀 30名 任意目标
  // 本章两次找 BTR 司机的攻略均列出三张图。司机交付沿用相同范围。
  '6ab8c6a5f886b549a26f1e04': '森林 灯塔 塔科夫街区', // 想办法找到其他登船方式
  '6ab8c6a5e3e48ab1b7eb9706': '森林 灯塔 塔科夫街区', // 上交 7.62x54R 7BT1 弹药给 BTR 司机 200 发
  // 原图钉只覆盖海岸线，两个阶段的攻略都明确还可在立交桥完成。
  '6ab8c6a54c750025a9b92009': '立交桥', // 在走私者营地范围内消灭任意目标 15 名
  '6ab8c6a50d5ea40142cab80a': '立交桥', // 在走私者营地范围内消灭任意目标 10 名
  '6ab8c6a5788a13e53f050d0b': '森林 灯塔 塔科夫街区', // 返回 BTR 司机处报告进展
  '6ab8c6a585be5e65eff9c80e': '破冰船', // 登上破冰船
  '6ab8c6a523b9bcc3ce963214': '海岸线', // 在海岸线登上走私者的气垫船
  '6ab8c7bcdb45c8b5b0210701': '破冰船', // 登上破冰船
  '6ab8c7bc4cb7f9757e93d602': '破冰船', // 抵达轮机舱顶部那扇损坏的门
  '6ab8c7bcac2c68470d2c7703': '破冰船', // 使用 SZ-1 炸药破坏轮机舱顶部密闭门的锁链
  '6ab8c7bcb241bf45d9a34d04': '破冰船', // 从轮机舱顶部的门进入破冰船上层舱室
  '6ab8c7bcf3c27056cc16f605': '破冰船', // 想办法进入破冰船上层舱室的上甲板
  '6ab8c7bcaa04995ff2361006': '破冰船', // 询问幸存的科学家如何打开第 6 层的密码锁
  '6ab8c7bcc855d97b976f850a': '海岸线', // 在海岸线登上走私者的气垫船
  '6ab8c7bc58ade882f661cb0b': '破冰船', // 登上破冰船
  '6ab8c7bc58a3473e79df520c': '破冰船', // 抵达破冰船的轮机舱
  '6ab8c7bc306ea6f54e3f0b0d': '破冰船', // 抵达轮机舱顶部那扇损坏的门
  '6ab8c7bce5c5f5e5aa63470e': '破冰船', // 使用 SZ-1 炸药破坏轮机舱顶部密闭门的锁链
  '6ab8c7bc9afb2295ef60d50f': '破冰船', // 抵达密码锁旁
  '6ab8c7bcd357ba187669fc10': '破冰船', // 使用正确的密码开锁
  '6ab8c7bcd606b5cb6d11a711': '破冰船', // 进入破冰船上层甲板
  '6ab8c7bc826d71b0044bbf12': '破冰船', // 找到 C-1 舱窒
  '6ab8c7bc89e7c7bc80f31a13': '破冰船', // 抵达上层甲板
  '6ab8c7bc6fbd8d8a63a50214': '破冰船', // 营救破冰船船长
  '6ab8c7bcc2ae12d410043e15': '破冰船', // 解冻舰桥顶部的舱口
  '6ab8c7bcbcf37d34a924c316': '破冰船', // 进入 C-1 舱窒
  '6ab8c7bc5611b32cdc0c3e17': '破冰船', // 在 C-1 舱室的服务器周边寻找有情报价值的东西
  '6ab8c7bc9e38e011482ccc18': '破冰船', // 在 C-1 舱室中的工作台周围寻找有情报价值的东西
  '6ab8c7bc260ee0a74053f619': '破冰船', // 在 C-1 舱室的架子上寻找有情报价值的东西
  '6ab8c7bcb81a988ebe404c1f': '破冰船', // 将船长的死讯通知科学家
  '6ab8c7bcb60133931c523a20': '森林 灯塔 塔科夫街区', // 询问 BTR 司机能否协助从船上撤离科学家
  '6ab8c7bc1fba43e22ae69b22': '破冰船', // 在破冰船上消灭任意目标 20 名
  '6ab8c7bc74f2d14e49495223': '森林 灯塔 塔科夫街区', // 上交 Kirasa-N（胸甲-N）防弹衣给 BTR 司机 1 个
  '6ab8c7bcf4d3c06786f7d224': '森林 灯塔 塔科夫街区', // 将 5 级及以上的防弹插板上交给 BTR 司机 2 个
  '6ab8c7bc62523ebd50043025': '森林 灯塔 塔科夫街区', // 上交呼吸面罩给 BTR 司机 5 个
  '6ab8c7bc38be4508c4af5226': '森林 灯塔 塔科夫街区', // 向 BTR 司机询问接下来的行动
  '6ab8c7bcecc5c3ed81997627': '破冰船', // 通知科学家，救援行动已经一切就绪
  '6ab8c7bc2e275ed40341cd28': '森林 灯塔 塔科夫街区', // 向 BTR 司机询问救援行动的进展
  // 门票
  // 码头入口与刷卡器在海岸线。到达港口终点站之后才进入码头地图。
  '6aba0b9e394dfc1d5dac3c02': '海岸线', // 抵达港口码头的入口通道
  '6aea5f5be53ca10802b1c002': '海岸线', // 将钥匙卡插入对讲机读卡器
  '6aea5f5b7fc5bcf192780e03': '码头', // 到达港口终点站
  '6aea5f5b990b5db4dfffe904': '码头', // 通过安检
  '6aea6a28fcfae9356c451b02': '码头', // 找到装有罚没装备的军械库
  '6aea6a284a281257dc0d6703': '码头', // 找到钥匙卡以开启检修通道
  '6aea6a282426423cc4b22504': '码头', // 打开港口大楼内检修通道的门锁
  '6aea6a282d5d81975fa43505': '码头', // 找到进入港口油库的路线
  '6aea6a28fbc46c5b3c808906': '码头', // 设法恢复泵站的供电
  '6aea6a287a0fa690c1f8f307': '码头', // 排干泵站内的积水
  '6aea6a28881856b90758fd08': '码头', // 获得前往码头区域大门的钥匙
  '6aea6a28b25fdd5a46681909': '码头', // 找到通往码头的出口
  '6aea6a28cce1ce20ecdff20a': '码头', // 逃离塔科夫
  '6aba0b9e8f7de6d27c8a7003': '海岸线', // 将钥匙卡插入对讲机读卡器
  // 本阶段攻略要求在实验室累计存活 30 分钟，后续取装置另有街区图钉。
  '6aba06cec469d563f9c88504': '实验室', // 想办法获得 RFID 钥匙卡加密装置
  '6aba5133a6d7b34d412c4608': '储备站', // 在不击杀Scav的情况下从储备站的 Scav之地（合作撤离点）撤离
  '6aba5133ab7bbb4d633eb609': '森林', // 在不击杀Scav的情况下从森林的 友谊之桥（合作撤离点）撤离
  '6aba5133436f41905203a80a': '立交桥', // 在不击杀Scav的情况下单场战局中在立交桥消灭 PMC 5 名
  '6aba5133f181916386a05b0b': '海岸线', // 在不击杀Scav的情况下单场战局中在海岸线消灭 PMC 5 名
  '6aba513388dcab8367be0a0e': '海岸线', // 抵达港口码头的入库通道
  '6aba0b9e2f00e58fb67da60c': '海岸线', // 抵达港口码头的入库通道
  '6aba1a8cc1c8aeb3c49bf604': '海岸线', // 抵达港口码头的入库通道
  '6aba34cbaab0d6a3b1cff402': '灯塔', // 询问 Lightkeeper 该如何离开塔科夫
  '6aba365a262ef12b8fcd5905': '工厂', // 获得工厂的地形情报文件夹
  '6aba365a90de27d56d72a707': '灯塔', // 将装有编译数据的军用闪存交给 Lightkeeper
  '6aba365a61afef3225e12008': '森林', // 在森林击杀PMC 30 名
  '6aba365a6bb29d42f6415b0a': '灯塔', // 将PMC狗牌交给 Lightkeeper 100 个
  '6aba47f29d0dc1cfb02cd501': '灯塔', // 向 Lightkeeper 报告
  '6aba47f2297b665ed6839902': '灯塔', // 从 Lightkeeper 处获得 RFID钥匙卡
  '6aba47f219138d9d4b759503': '海岸线', // 抵达港口码头的入库通道
};

// 核实过的同场景引用。按来源阶段 ID 和目标阶段 ID 查找，顺序调整或分支缺少来源时不向相邻步骤猜点。
const locationLinks = [
  ['定位', '6ab8c58ecbb0946790f09f03', '6ab8c58e3e241c10fd066202'], // 通讯基站设备
  ['定位', '6ab8c6a5c2498a7f4c332a0d', '6ab8c6a523b9bcc3ce963214', '6ab8c7bcc855d97b976f850a'], // 气垫船
  ['定位', '6ab8c6a53f419611d2d35e0f', '6ab8c7bcaa04995ff2361006', '6ab8c7bcb81a988ebe404c1f', '6ab8c7bcecc5c3ed81997627'], // 返回医务室找幸存者
  ['入口', '6ab8c6a5c521a4bfe1ceac10', '6ab8c7bc58a3473e79df520c'], // 轮机舱
  ['配图', '6ab8c7bcac2c68470d2c7703', '6ab8c7bc4cb7f9757e93d602', '6ab8c7bc306ea6f54e3f0b0d', '6ab8c7bce5c5f5e5aa63470e'], // 炸药门近景
  ['入口', '6ab8c6a5d7dc301a6776da11', '6ab8c7bc4cb7f9757e93d602', '6ab8c7bcac2c68470d2c7703', '6ab8c7bcb241bf45d9a34d04', '6ab8c7bc306ea6f54e3f0b0d', '6ab8c7bce5c5f5e5aa63470e'], // 上层建筑入口，与 SZ-1 开门标记相距不到 1 米
  ['配图', '6ab8c7bcd357ba187669fc10', '6ab8c7bc9afb2295ef60d50f'], // 密码锁
  ['配图', '6ab8c7bcd606b5cb6d11a711', '6ab8c7bc89e7c7bc80f31a13'], // 上层甲板
  ['配图', '6ab8c6a585be5e65eff9c80e', '6ab8c7bcdb45c8b5b0210701', '6ab8c7bc58ade882f661cb0b'], // 登船
  ['入口', '6ab8c7bcbcf37d34a924c316', '6ab8c7bc5611b32cdc0c3e17', '6ab8c7bc9e38e011482ccc18', '6ab8c7bc260ee0a74053f619'], // C-1 舱室
  ['附近', '6ab78fa57e00e39f80251d02', '6ab790907b7fa8061572f901'], // 勒热夫斯基的车
  ['附近', '6ab78fa59cde102948f6da08', '6ab78fa5db1205f8de371609', '6ab78fa5030c688ce5879b0a'], // 疗养院 A.P. 房间
  ['入口', '6ab78fa5fc84db541ca59c10', '6ab78fa50183da157485c811'], // A.P. 公寓
  ['入口', '6ab78fa520b52098973d0112', '6ab78fa531c6f18d9c56f613', '6ab78fa582c515bda85ad714', '6ab78fa5f2c3984e9d8af315', '6ab78fa57d07442e9f85a916'], // A.P. 隐藏办公室
  ['附近', '6ab8324d14472450b8c4b70a', '6ab8324d14d4519d5614b30b', '6ab8324daa6911233b71900c'], // Sordi 塔楼
  ['附近', '6ab8324d313969d71433960d', '6ab8324d39279ffb563f2c0e'], // 森林世界之眼
  ['附近', '6ab864062dedb687c5e59901', '6ab8324dec0757b37811950f'], // 灯塔世界之眼
  ['入口', '6ab86f5332a3d10ff98ee104', '6ab86f5312d2817a0f526705'], // 同伙的公寓
  ['入口', '6ab86f53ac22c5bcfbf37209', '6ab86f53b65754a449562f0a'], // 阿纳斯塔西娅的公寓
  ['附近', '6ab86f530c37fe587e65e30f', '6ab86f5349f44353498e7f10'], // Reshala 的窝棚
  ['候选', '6ab88f0efe034d2473ae1f09', '6ab88f0e3b2393003232030a'], // 白大褂附近的六个候选地点，仅供查看
  ['入口', '6ab88f0e39ce25826cc0be0b', '6ab88f0e506eeeed4b40a80c'], // 上锁的办公室
];

const originalMaps = step => step?.maps?.length ? step.maps : step?.map ? [step.map] : [];

export function linkStoryLocations(steps, doors = {}) {
  const byId = new Map(steps.map(s => [s.objId, s]));
  for (const step of steps) {
    delete step.relatedMaps;
    delete step.relatedImages;
    const door = doors[step.objId];
    if (!door || originalMaps(step).length) continue;
    const map = stageMaps(step).find(m => m.mapId === door.mapId);
    if (map) step.relatedMaps = [{ ...door, mapName: map.mapName, reference: '入口' }];
  }
  for (const [kind, sourceId, ...targets] of locationLinks) {
    const source = byId.get(sourceId);
    if (!source) continue;
    const locations = stageMaps(source);
    for (const id of targets) {
      const step = byId.get(id);
      if (!step || step.kind === 'choice' || originalMaps(step).length) continue;
      const maps = new Set(stageMaps(step).map(m => m.mapId));
      const shared = locations.filter(p => maps.has(p.mapId));
      if (!shared.length) continue;
      // 仅关联现场图，不能把后一步的携带物、攻略正文、分支或进度带到当前步骤。
      if (!step.images?.length && !step.relatedImages && source.images?.length) {
        const images = source.images.filter(path => /^storyline-images\/[\w.-]+$/.test(path));
        if (images.length) step.relatedImages = images;
      }
      if (kind === '配图' || step.relatedMaps) continue;
      const points = shared.filter(m => !m.mapOnly && Number.isFinite(m.worldX) && Number.isFinite(m.worldZ));
      if (points.length) step.relatedMaps = points.map(p => ({ ...p, reference: kind }));
    }
  }
}

// 候选地点只在详情中展示。不能把随机刷新的多个位置都当成必走路线。
export function stageMaps(step, includeCandidates = false) {
  const original = originalMaps(step);
  const points = original.length || !step?.relatedMaps ? original
    : step.relatedMaps.filter(p => includeCandidates || p.reference !== '候选');
  const names = additions[step?.objId];
  if (typeof names !== 'string') return points;
  const extra = names.split(' ')
    .map(mapName => ({ mapId: mapIds[mapName], mapName, mapOnly: true }))
    .filter(m => !points.some(p => p.mapId === m.mapId));
  return extra.length ? [...points, ...extra] : points;
}
