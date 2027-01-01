// 用钥匙编号选择数据后，还要按原门坐标区分同图的多扇门。抽象图居中的图标不能用作索引。
export function containersAt(info, mapId, point) {
  return info?.roomContents?.find(r => r.mapId === mapId && r.x === point.x && r.z === point.z)?.containers || [];
}

export function roomLootLines(boxes) {
  return boxes.map(({name,count,examples}) => name + ' ×' + count +
    (examples.length ? '　可能有' + examples.join('、') + '等' : ''));
}

export const roomLootNote = '按场景房间范围和同图容器物资池核对，实际刷新可能不同。';
