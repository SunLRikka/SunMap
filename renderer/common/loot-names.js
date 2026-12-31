// 获取渠道、顺路与大地图图例使用同一套容器名。
const names = {
  'shturmans-stash': '施图尔曼的储藏箱', medbag: 'SMU06 医疗包', 'civilian-body': '平民尸体',
  'lab-technician-body': '实验室技术员尸体', 'bank-cash-register': '银行收银柜', 'scav-body': 'Scav尸体',
  safe: '保险箱', 'bank-safe': '银行保险箱', jacket: '夹克衫', 'dead-scav': 'Scav尸体', 'dead-civilian': '平民尸体',
  drawer: '抽屉', 'duffle-bag': '旅行包', 'medbag-smu06': '医疗物资', medcase: '医疗箱', crate: '物资箱',
  'weapon-box': '武器箱', toolbox: '工具箱', 'plastic-suitcase': '塑料手提箱', 'cash-register': '收银机',
  'grenade-box': '手雷箱', 'pc-block': '电脑机箱', 'buried-barrel-cache': '掩埋桶藏点', 'ground-cache': '地面藏点',
  'wooden-crate': '木箱', 'wooden-ammo-box': '木弹药箱', 'pmc-body': 'PMC尸体', 'technical-supply-crate': '技术物资箱',
  'medical-supply-crate': '医疗物资箱', 'ration-supply-crate': '口粮物资箱', 'metal-crate': '金属箱', 'safe-2': '保险箱',
  'rusty-box': '锈铁箱', 'plastic-crate': '塑料箱', 'bodily-cache': '藏匿点', 'сache': '掩埋桶', 'medcase-2': '医疗箱',
};

export function lootContainerName(raw, fallback = raw) {
  const key = String(raw).toLowerCase().trim().replace(/\s+/g, '-');
  return names[key] || names[String(raw).toLowerCase()] || fallback;
}
