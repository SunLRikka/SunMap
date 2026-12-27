(function (publish) {
  if (typeof module !== 'undefined' && module.exports) module.exports = publish();
  else globalThis.AquaImplicitCarry = publish();
})(function () {
  /** 文案里"顺带提到"的携带物：数据里既没有 item 也没有 itemIds，只能从文字认。
   *
   *  两条不同的规则，别合并：
   *  - **MS2000 指示器是工具**，不是货物。所以只要文案提到就要带，除非这个目标的结构化
   *    物品里已经把它算进去了（"将MS200指示器放在医疗物资箱上" 那种 itemIds 就是它）。
   *    覆盖三种写法：73 条 `mark` 目标（item 全是 null）、"使用 MS2000 标记器标记 BTR 备用路轮"
   *    （plantItem，货物是路轮）、"将一个 MS2000 标记器带入战局"（findItem 次要目标，连地图都没有）。
   *  - **WIFI 摄像头是货物**，只有"这个目标没有别的结构化物品"时才按文案补。否则
   *    "在森林 Prapor 安放 WI-FI 摄像头的地点藏匿金公鸡雕像" 会被误判成要带摄像头（实际带雕像）。
   *    热成像摄像头是枪口配件，不算。
   */
  const MARK_TOOL_ID = '5991b51486f77447b112d44f';
  const CAMERA_ID = '5b4391a586f7745321235ab2';
  const MARK_TOOL_RE = /MS2000|MS200|指示器|标记器/;
  const CAMERA_RE = /摄像头/;

  function implicitCarryIds(o) {
    const text = String(o.text || '');
    const ids = [];
    if (MARK_TOOL_RE.test(text) || (o.type === 'mark' && /标记/.test(text))) ids.push(MARK_TOOL_ID);
    if (!o.item && !o.itemIds?.length && CAMERA_RE.test(text) && !/热成像/.test(text)) ids.push(CAMERA_ID);
    return ids;
  }
  return { implicitCarryIds };
});
