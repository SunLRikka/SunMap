'use strict';

// 2026-12-28 Cultist Circle Calculator（https://cultistcircle.com/faq）。
// 已对照该站实际代码 43zog366c1878.js 的 35597 / 55608 两组 Set，LedX* 按本地完整品名匹配。
// 一项可对应多个模板。只保存匹配规则，不把社区清单当成游戏官方白名单。
// 每行依次为显示名、FAQ 名、已核对的物品 ID。两种圣诞礼物在当前快照里暂无 ID。
(function () {
  const ordinary = {
    "货币": [
      ["卢布", "Roubles", "5449016a4bdc2d6f028b456f"],
      ["美元", "Dollars", "5696686a4bdc2da3298b456a"],
      ["欧元", "Euros", "569668774bdc2da2298b4568"],
      ["GP币", "GP coin", "5d235b4d86f7742e017bc88a"],
    ],
    "信号弹与信号弹药": [
      ["26×75 毫米信号弹弹药", "26x75 mm flares cartridges", "62389aaba63f32501b1b444f", "62389ba9a63f32501b1b4451", "62389bc9423ed1685422dc57", "62389be94d5d474bf712e709",
        "635267f063651329f75a4ee8"],
      ["RSP-30 反应式信号弹（蓝色）", "RSP-30 reactive signal cartridge (Blue)", "66d98233302686954b0c6f81"],
      ["RSP-30 反应式信号弹（特种黄）", "RSP-30 reactive signal cartridge (Special Yellow)", "66d9f1abb16d9aacf5068468"],
      ["RSP-30 反应式信号弹（烟花）", "RSP-30 reactive signal cartridge (Firework)", "675ea3d6312c0a5c4e04e317"],
    ],
    "燃料": [
      ["金属燃料桶", "Metal fuel tank", "5d1b36a186f7742523398433"],
      ["野营燃料桶", "Expeditionary fuel tank", "5d1b371186f774253763a656"],
    ],
    "工具与设备": [
      ["绊线布设装置", "Tripwire installation kit", "666b11055a706400b717cfa5"],
      ["Vortex Ranger 1500测距仪", "Vortex Ranger 1500 rangefinder", "61605e13ffa6e502ac5e7eef"],
      ["Digital secure DSP无线电收发器", "Digital secure DSP radio transmitter", "62e910aaf957f2915e0a5e36"],
      ["“明眼”迫击炮袭告警装置", "\"The Eye\" mortar strike signaling device", "6655e35b6bc645cb7b059912"],
      ["无名者之声", "Mark of the unheard", "65ddcc9cfa85b9f17d0dfb07"],
      ["雷达站备用零件", "Radar station spare parts", "66d9f7256916142b3b02276e"],
      ["GARY ZONT “保护伞”便携式电子战装置", "GARY ZONT portable electronic warfare device", "66d9f8744827a77e870ecaf1"],
      ["信号干扰器", "Signal Jammer", "5ac78a9b86f7741cca0bbd8d"],
      ["KOSA无人机电子反制装置", "KOSA UAV electronic jamming device", "66d9f7e7099cf6adcc07a369"],
      ["Bushhell ExfilTrack Portable GPS Navigator", "Bushhell ExfilTrack Portable GPS Navigator", "6b0c1d4a64f2b83e5e03d3f8"],
      ["UNTAR radio", "UNTAR radio", "6b1ee1fec5f32a044908fe95"],
      ["神圣护身符", "Sacred Amulet", "64d0b40fbe2eed70e254e2d4", "67d2c2aec4d4d19af00f9ba8"],
    ],
    "背包": [
      ["Hazard 4 Takedown 单肩背包（复合迷彩）", "Takedown sling backpack (MultiCam)", "6038d614d10cbf667352dd44"],
      ["Hazard 4 Takedown 单肩背包（黑色）", "Takedown sling backpack (Black)", "6034d103ca006d2dca39b3f0"],
      ["Mystery Ranch Blackjack 50 背包（复合迷彩）", "Blackjack 50", "5c0e774286f77468413cc5b2"],
      ["Pilgrim旅行包", "Pilgrim", "59e763f286f7742ee57895da"],
      ["SSO Attack 2 突击背包（卡其色）", "SSO Attack 2 raid backpack (Khaki)", "5ab8ebf186f7742d8b372e80"],
      ["6Sh118 突击背包（数码丛林迷彩）", "6SH118 raid backpack", "5df8a4d786f77412672a1e3b"],
      ["Mystery Ranch SATL Bridger突击背包（叶绿色）", "Mystery Ranch SATL", "656e0436d44a1bb4220303a0"],
      ["Eberlestock F4 终结者 承重背包（虎纹迷彩）", "F4 Terminator", "5f5e46b96bdad616ad46d613"],
      ["Eberlestock G2 Gunslinger II 背包（干土色）", "Gunslinger II", "6034d2d697633951dc245ea6"],
      ["5.11 Tactical RUSH 100 背包（黑色）", "RUSH 100", "67458730df3c1da90b0b052b"],
      ["圣诞老人的背包", "Santa's Bag", "61b9e1aaef9a1b5d6a79899a"],
    ],
    "箱子与盒子": [
      ["密封的盒子", "Sealed box", "67409848d0b2f8eb9b034db9"],
      ["违禁品盒子", "Contraband box", "67408903268737ef6908d432"],
      ["锁住的箱子", "Locked case", "6740987b89d5e1ddc603f4f0"],
      ["箱子钥匙", "Case key", "67449b6c89d5e1ddc603f504"],
      ["已密封的武器箱", "Sealed weapon case", "64897ffc3656831810043165", "64898e9db18e646e992aba47", "648990314b4d2b31b63a46fc", "648996987063b903ff4b8561",
        "6489981f7063b903ff4b8565", "64899a35fc093676bb0f57e3", "64899ec0a236de328b12db52", "64899f4189de40533661a0c0",
        "6489a0a4fc493c59d15fec05", "6489a233a236de328b12db56", "6489a344fc493c59d15fec0f", "6489a7d87063b903ff4b85cc",
        "6489a97645f9ca4ba51c4dd0", "6489aa584b6fc03d00374e59", "6489ab9645f9ca4ba51c4dd7", "6489b2b131a2135f0d7d0fcb",
        "6489b73cebac5a4a1b73cab7", "6489b88bcf0cd80b7e749069", "6489b91dd0c36c0a4925c4b4", "6489b99eebac5a4a1b73cabc",
        "6489ba157c07471efa3e03b4", "6489ba92a74e43447b64d5e2", "6489bbd6d0c36c0a4925c4b8", "6489bd7b79295b4f753d486a",
        "6489bed4a53c8c047c3dc361", "6489bfa844d98e01bc4c420e", "6489c03c8bc5233fdc78e788", "6489c0508bc5233fdc78e78c",
        "6489c0df7c07471efa3e03b8", "6489c0f731a2135f0d7d0fd5", "6489c12f8bc5233fdc78e790", "6489c164a53c8c047c3dc365",
        "6489c200cf0cd80b7e74906d", "6489c2aad0c36c0a4925c4bc", "6489c30331a2135f0d7d0fd9", "6489c46eebac5a4a1b73cac0",
        "6489c5cb44d98e01bc4c4212", "6489c65cd0c36c0a4925c4c0", "6489c753a74e43447b64d5e6", "6489c80e7c07471efa3e03bc",
        "6489c8a1a53c8c047c3dc369", "6489c8dba53c8c047c3dc36d", "6489c99f7c07471efa3e03c0", "6489ca66d0c36c0a4925c4c4",
        "6489cad98bc5233fdc78e794", "6489cb4fa74e43447b64d5ea", "6489cc4379295b4f753d486e", "6489cca131a2135f0d7d0fdd",
        "6489d812cf0cd80b7e749071", "6489d89debac5a4a1b73caf7"],
      ["钥匙箱", "Key case", "67d3ed3271c17ff82e0a5b0b"],
      ["装有前体的容器", "Precursor container", "6ac4d528d8aa0d51df01995c"],
    ],
    "钥匙、文件与任务物品": [
      ["一号房钥匙", "Key 01", "679baa2c61f588ae2b062a24"],
      ["二号房钥匙", "Key 02", "679baa4f59b8961f370dd683"],
      ["三号房钥匙", "Key 03", "679baa5a59b8961f370dd685"],
      ["四号房钥匙", "Key 04", "679baa9091966fe40408f149"],
      ["Reshala 窝棚钥匙", "Reshala's bunkhouse key", "68e95f4fa4a577e907015787"],
      ["Zmeisky 巷 3 号公寓钥匙", "Zmeisky 3 apartment key", "68e960db934bf7b02d005dab"],
      ["俄罗斯邮政快递车钥匙", "Rus Post car key", "68e63b56ad8cba49190ea529"],
      ["RB-PKPTS 钥匙", "RB-PKPTS key", "68e9654d72488961110dbf69"],
      ["TerraGroup 集团公寓钥匙", "TerraGroup corporate apartment key", "67ee7680562d5057e60ccc3a"],
      ["Elektronik 的钥匙", "Elektronik's key", "68e95d71a3d110355b03e529"],
      ["空白 RFID 钥匙卡", "Blank RFID keycard", "67c031b79320f644db06f456"],
      ["Labrys 研发记录", "Labrys research notes", "679b992329acd1f2f60985a5"],
      ["立交桥地下设施平面图", "Interchange underground utility plan", "6900a54ae85e475e590c96be"],
      ["军用数据随身碟", "Thumb drive with military data", "6889e4cd3ff7e9cfbc0c507c"],
      ["录音机", "Audio recorder", "6526909b539ee574cb624991"],
      ["灾厄的智能手机", "Scourge's smartphone", "6ac4cfbc99bdd7779608792f"],
      ["SZ-1 炸药", "SZ-1 explosive charge", "6819f8df28294ec0730db6b4", "69a0174087a75d2cbd0842e8"],
      ["“最后时刻”海报", "Final Moment poster", "679b946f90622daf9708da6d"],
      ["“陶鲁斯”海报", "Taurus poster", "679b94734e9ca6b3d80586a7"],
      ["塔科夫之魂海报", "Tark Souls poster", "679b9477708cfcb2060b9ade"],
      ["“最后一息”海报", "Last Breath poster", "679b944d597ba2ed120c3d3c"],
      ["Mei Mei海报", "Mei Mei poster", "6ad9d46e5301ed3de9046687"],
    ],
    "节日物品": [
      ["圣诞礼物", "Christmas gift"],
      ["小型圣诞礼物", "Small Christmas gift"],
      ["螺母罐", "Nut can", "693bfb50d5c25889e701d444"],
    ],
    "其他物品": [
      ["感染者组织样本", "Infected tissue sample", "6acc4af5ada0d6309902b049"],
    ],
  };
  const sixHourRewards = [
    ["直流变压器", "Advanced current converter", "6389c85357baa773a825b356"],
    ["GPS信号放大单元", "Far-forward GPS Signal Amplifier Unit", "6389c7f115805221fb410466"],
    ["LEDX皮肤透照仪", "LedX", "5c0530ee86f774697952d952"],
  ];
  const api = { ordinary, sixHourRewards };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.AquaRitualExclusions = api;
})();
