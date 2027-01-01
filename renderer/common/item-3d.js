const dependency = '请安装标准版 Python 3.11，然后运行 py -3.11 -m pip install UnityPy==1.25.4，完成后重新检测。';
const byId = id => document.getElementById(id);

export function paintItemModelSettings(root, mode, status) {
  const select = byId('set-item-inspect-mode');
  if (mode) select.value = mode;
  select.disabled = !root || status === 'dependency';
  byId('set-item-model-clear').disabled = !root;
  byId('set-item-model-check').disabled = !root;
  byId('item-model-status').textContent = {
    folder: '未找到完整的 SPT 数据库与游戏资源，请重新选择根目录。',
    dependency,
    ready: '目录与读取组件已就绪。可选择优先查看 3D 模型。'
  }[status] || (root ? '本机目录已连接。' : '尚未选择目录。需要本机 Python 与 UnityPy。');
  if (root) byId('item-model-status').append(' ', root);
}

export function bindItemModelSettings() {
  const container = byId('item-model-options');
  container.addEventListener('click', async event => {
    const action = event.target.id?.match(/^set-item-model-(pick|check|clear)$/)?.[1];
    if (!action || container.hasAttribute('aria-busy')) return;
    const label = byId('item-model-status'), previous = label.textContent;
    container.setAttribute('aria-busy', 'true');
    label.textContent = '正在检测本机目录与读取组件…';
    try {
      const result = await window.api.setupItemModels(action);
      if (result) paintItemModelSettings(result.root, result.mode, result.status);
      else label.textContent = previous;
    } catch { label.textContent = '未能检测物品模型，请重新选择目录。'; }
    finally { container.removeAttribute('aria-busy'); }
  });
}

// 与物品大图共用对话框。关闭或切换物品时，异步加载结果须随原对话框失效。
export function mountItem3D(host, { id, name }) {
  if (!window.api?.readItemModel || !/^[a-f0-9]{24}$/.test(id)) return () => {};
  const hint = host.querySelector('.shot-viewer-hint'), original = hint.textContent;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'item-3d-switch';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', name + ' · 3D 检视');
  let closed = false, pending = true, renderer;
  const waiting = setTimeout(() => { hint.textContent = '正在读取本机 3D 模型…'; }, 120);
  function show(active) {
    host.classList.toggle('item-3d-active', active);
    canvas.hidden = !active;
    button.textContent = active ? '看大图' : '看 3D';
    hint.textContent = active ? '拖动旋转 · 滚轮缩放 · 双击复位 · Esc 关闭' : original;
    if (active) renderer.draw();
  }
  function fallback(message) {
    show(false);
    button.remove();
    canvas.remove();
    renderer?.dispose();
    renderer = null;
    if (message) hint.textContent = message;
  }
  (async () => {
    try {
      const result = await window.api.readItemModel(id);
      pending = false;
      if (closed) return;
      if (!result?.bytes) {
        hint.textContent = !result ? original : result.status === 'dependency'
          ? '请到设置重新检测模型读取组件，已显示大图' : '此物品暂无可用的本机模型，已显示大图';
        return;
      }
      const { createItemRenderer } = await import('./item-3d-renderer.js');
      if (closed) return;
      const view = await createItemRenderer(canvas, result.bytes);
      if (closed) { view.dispose(); return; }
      renderer = view;
      canvas.addEventListener('webglcontextlost', () => {
        if (!closed && renderer) fallback('3D 渲染已中断，已显示大图');
      }, { once: true });
      host.prepend(canvas);
      button.onclick = () => show(canvas.hidden);
      hint.before(button);
      show(true);
    } catch {
      if (!closed) fallback('3D 检视不可用，已显示大图');
    } finally {
      clearTimeout(waiting);
    }
  })();
  return () => {
    closed = true;
    clearTimeout(waiting);
    if (pending) window.api.cancelItemModel();
    fallback();
  };
}
