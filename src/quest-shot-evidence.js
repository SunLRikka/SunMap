'use strict';

// 收集目录在识别结束后释放。只把实际命中的任务列表带回核对页，重复命中同一张图只解码一次。
async function taskEvidence(files, matched, numbers, mode, read, budget = 24 * 1024 * 1024) {
  const result = {};
  for (const i of new Set(matched.map(m => m.sourceIndex))) {
    if (!Number.isSafeInteger(i) || !files[i]) continue;
    const f = files[i];
    const source = result[i] = { number: numbers?.[i] || i + 1, image: f.thumb || '', preview: true };
    if (budget <= 0) continue;
    try {
      const img = await read(f.path);
      if (img.isEmpty()) continue;
      const { width, height } = img.getSize();
      // 角色任务左侧同时保留任务名和地图。商人页的选中行要看右侧状态徽标。
      const area = mode === 'character' ? img.crop({ x: 0, y: 0, width: Math.ceil(width * .62), height }) : img;
      const cap = mode === 'character' ? 1280 : 1920;
      const bytes = (area.getSize().width > cap ? area.resize({ width: cap }) : area).toJPEG(88);
      if (bytes.length && bytes.length <= budget) {
        budget -= bytes.length;
        source.image = 'data:image/jpeg;base64,' + bytes.toString('base64');
        source.preview = false;
      }
    } catch { /* 原图读取失败时仍可对照收集缩略图和识别文字。 */ }
  }
  return result;
}

module.exports = { taskEvidence };
