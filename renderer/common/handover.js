'use strict';

(() => {
  const labels = { give: '可优先交', spare: '低价备选', keep: '建议保留', review: '待核对' };
  const priceSources = { manual: '自定', stable: '稳定', flea: '跳蚤', trader: '商人' };
  function add(parent, tag, value) {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    parent.append(el);
    return el;
  }
  function append(host, result, caption = '') {
    const panel = add(host, 'section');
    panel.className = 'handover-result';
    const mode = result.mode === 'pve' ? 'PVE' : 'PVP';
    if (!result.rows.length) {
      add(panel, 'strong', caption + ' · 未识别到完整的商人上交框，请保留弹窗边框和物品格。');
      return;
    }
    const groups = new Map();
    for (const row of result.rows) {
      const key = [row.itemId, row.fir, row.advice, row.reason].join('|');
      if (!groups.has(key)) groups.set(key, { ...row, cells: [] });
      groups.get(key).cells.push(row.row + '行' + row.col + '列');
    }
    add(panel, 'strong', [caption, mode, '本页 ' + result.rows.length + ' 件', '按整件比价 · 只作建议'].filter(Boolean).join('　'));
    add(panel, 'small', '√ 战局中获取　·　位置按完整格从左上数　·　任务需求可能包含本次上交');
    for (const { advice, name, fir, cells, price, priceSource, reason } of groups.values()) {
      const item = add(panel, 'div');
      item.dataset.advice = advice;
      add(item, 'b', labels[advice]);
      add(item, 'span', name + (fir ? ' √' : '') + (cells.length > 1 ? ' ×' + cells.length : ''));
      add(item, 'em', price ? (priceSources[priceSource] || '') + ' ₽' + price.toLocaleString('zh-CN') : '暂无价格');
      add(item, 'small', reason + '　·　' + cells.join('、'));
    }
  }
  window.SunMapHandover = { append };
})();
