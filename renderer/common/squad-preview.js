// 预选图还可能更改。只读「本图要带」的需求，既不切图也不沿用当前地图的已带标记。
export function previewLines({ keys, members }) {
  const lines = keys.map(item => '共用钥匙 · ' + item.names.join(' 或 ') + (item.neededBy ? ' · 需' + item.neededBy : ''));
  for (const { name, bring, badge } of members) {
    for (const item of bring.items) lines.push((badge || '') + name + ' · ' + item.name + ' ×' + (item.count || 1));
  }
  return lines;
}

export function mountSquadPreview(box, getList) {
  let shown, dismissed, timer;
  const hide = () => {
    clearTimeout(timer);
    box.hidden = true;
    delete box.dataset.mapId;
    box.replaceChildren();
    shown = null;
  };
  return (s, invalidate = false) => {
    const p = s?.squadPreview;
    if (!p || p.id === dismissed || p.until <= Date.now() || p.mode !== s.gameMode ||
        s.raidActive || s.preflight?.until > Date.now() ||
        s.config?.squadPreview === false || s.config?.carryReminder === false) {
      if (shown) hide();
      return;
    }
    if (shown === p.id && box.dataset.mapId === p.mapId && !invalidate) return;
    const list = getList(p.mapId);
    if (!list) return hide();
    const lines = previewLines(list);
    const doc = box.ownerDocument;
    const el = (tag, text) => {
      const node = doc.createElement(tag);
      if (text) node.textContent = text;
      return node;
    };
    const close = el('button', '收起');
    close.type = 'button';
    close.onclick = () => { dismissed = p.id; hide(); };
    const ul = el('ul');
    for (const text of lines) ul.append(el('li', text));
    box.replaceChildren(close, el('strong', '组队预选 · ' + p.name),
      el('p', '按「本图要带」所选成员预览，最终以进图为准。'),
      lines.length ? ul : el('p', '当前勾选的任务暂无携带需求。'));
    box.dataset.mapId = p.mapId;
    box.hidden = false;
    shown = p.id;
    clearTimeout(timer);
    timer = setTimeout(hide, Math.max(0, p.until - Date.now()));
  };
}
