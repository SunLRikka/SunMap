// 对话框使用浏览器原生双向缩放。恢复旧显示器的尺寸时先受 CSS 限制，再约束标题栏位置。
export function bindDialogGeometry(dialog, handle, key) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  function move(x, y) {
    dialog.style.left = Math.max(0,Math.min(x,innerWidth-dialog.offsetWidth)) + 'px';
    dialog.style.top = Math.max(0,Math.min(y,innerHeight-dialog.offsetHeight)) + 'px';
  }
  function position() {
    if (!dialog.open) return;
    move(dialog.offsetLeft,dialog.offsetTop);
    saved = [dialog.offsetLeft,dialog.offsetTop,dialog.offsetWidth,dialog.offsetHeight];
  }
  handle.onpointerdown = event => {
    if (event.button || event.target.closest('button,input,select,a')) return;
    const x = event.clientX-dialog.offsetLeft, y = event.clientY-dialog.offsetTop;
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = e => move(e.clientX-x,e.clientY-y);
    handle.onlostpointercapture = () => { handle.onpointermove = null; position(); };
  };
  const restore = () => {
    if (Array.isArray(saved) && saved.length===4 && saved.every(Number.isFinite)) {
      dialog.style.width = saved[2]+'px';
      dialog.style.height = saved[3]+'px';
      move(saved[0],saved[1]);
    } else {
      dialog.style.width = dialog.style.height = '';
      move((innerWidth-dialog.offsetWidth)/2,(innerHeight-dialog.offsetHeight)/2);
    }
    position();
  };
  handle.ondblclick = e => { if (!e.target.closest('button')) { saved = null; restore(); } };
  new ResizeObserver(position).observe(dialog);
  window.addEventListener('resize',position);
  dialog.addEventListener('close',() => { if (saved) localStorage.setItem(key,JSON.stringify(saved)); });
  return restore;
}
