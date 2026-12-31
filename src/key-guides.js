'use strict';

// 街区 X 光检查室钥匙。SPT 5.0.1 同一生成组的六个独立点与攻略编号逐一配对。
// 截图坐标是玩家的视点。保留攻略楼层和配图，物品本身的高度取自物品坐标。
// 现场 #2 有“拿 / X光”提示，其他提示仅用作寻找附近地标。
const streetXray = {
  '6ad5269e08010a4323240001': {
    ordinal: 1,
    position: {
      x: 213.289,
      y: 1.289,
      z: 172.9142
    },
    locationHint: '宠物诊所一楼，进门后靠墙的木柜，白色宠物箱旁'
  },
  '6ad526ed4bc86e3225b6f001': {
    ordinal: 2,
    position: {
      x: 219.362,
      y: 1.7529,
      z: 171.8531
    },
    locationHint: '宠物诊所一楼前台桌上，鱼缸和摊开的本子之间'
  },
  '6ad52727cb17b9eb61b67601': {
    ordinal: 3,
    position: {
      x: 230.1688,
      y: 4.862,
      z: 176.043
    },
    locationHint: '宠物诊所二楼'
  },
  '6ad52770eb1867dbf1bc8201': {
    ordinal: 4,
    position: {
      x: 182.48,
      y: 0.022,
      z: 118.344
    },
    locationHint: '儿童诊所一楼，红色双开门旁的窗口附近'
  },
  '6ad527aa7b9acc3d7be49901': {
    ordinal: 5,
    position: {
      x: 182.718,
      y: 3.064,
      z: 123.868
    },
    locationHint: '儿童诊所二楼，窗边的文件柜，石膏头像旁'
  },
  '6ad527dee1b1553efb693e01': {
    ordinal: 6,
    position: {
      x: 190.2513,
      y: 1.79,
      z: 101.259
    },
    locationHint: '儿童诊所二楼走廊，靠墙的候诊椅下方'
  }
};

function alignKeyGuide(guide, mapId) {
  if (mapId !== '5714dc692459777137212e12' || guide.kind !== 'key' ||
      !guide.items?.some(item => item.id === '64ccc246ff54fb38131acf29')) return guide;
  const fix = streetXray[guide.id];
  if (!fix) return guide;
  return { ...guide, ...fix, position:{ ...fix.position }, description:fix.locationHint };
}
module.exports = { alignKeyGuide };
