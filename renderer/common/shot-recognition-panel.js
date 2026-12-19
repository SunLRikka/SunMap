(function (root) {
  'use strict';
  function empty(grid, text = '按游戏截图键，或导入本地截图。') {
    const node = grid.ownerDocument.createElement('div');
    node.className = 'qs-empty';
    node.textContent = text;
    grid.replaceChildren(node);
  }

  root.SunMapShotPanel = { empty };
})(globalThis);
