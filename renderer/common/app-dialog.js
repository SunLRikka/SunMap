// 在两个页面绑定快捷键前加载，避免 Esc 同时关闭下层设置、任务等窗口。
(() => {
  'use strict';
  let active;
  let handledEscape = false;
  const notices = new Set();

  function show(message, { title = '确认操作', accept = '确认', notice = false } = {}) {
    if (active) {
      // 重复点击不能共享同一个「同意」结果，更不能排队执行过期操作。
      if (notice && message !== active.message) notices.add(message);
      return Promise.resolve(false);
    }
    const owner = document.activeElement?.closest('dialog[open]');
    const dialog = document.createElement('dialog');
    dialog.id = 'app-dialog';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-labelledby', 'app-dialog-title');
    dialog.setAttribute('aria-describedby', 'app-dialog-message');
    const heading = document.createElement('h2');
    heading.id = 'app-dialog-title';
    heading.textContent = title;
    const body = document.createElement('p');
    body.id = 'app-dialog-message';
    body.textContent = message;
    const actions = document.createElement('div');
    dialog.append(heading, body, actions);
    document.body.append(dialog);
    return new Promise(resolve => {
      function finish(approved) {
        if (active?.dialog !== dialog) return;
        if (dialog.open) dialog.close();
        dialog.remove();
        active = null;
        resolve(approved && (!owner || (owner.isConnected && owner.open)));
        if (notices.size) {
          const [next] = notices;
          notices.delete(next);
          alertMessage(next);
        }
      }
      function button(label, approved, autofocus) {
        const node = document.createElement('button');
        node.type = 'button';
        node.dataset.action = approved ? 'accept' : 'cancel';
        node.textContent = label;
        node.autofocus = autofocus;
        node.addEventListener('click', () => finish(approved));
        actions.append(node);
      }
      if (!notice) button('取消', false, true);
      button(accept, true, notice);
      active = { dialog, message };
      dialog.addEventListener('cancel', event => { event.preventDefault(); finish(false); });
      dialog.addEventListener('close', () => finish(false));
      try { dialog.showModal(); }
      catch { finish(false); }
    });
  }

  function alertMessage(message) {
    return show(message, { title: '提示', accept: '知道了', notice: true });
  }
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.repeat) handledEscape = false;
    if (event.key === 'Escape' && handledEscape) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!active?.dialog.open) return;
    event.stopImmediatePropagation();
    // Chromium 可能将同一次用户激活中打开的多个 dialog 归入同一关闭组。
    if (event.key === 'Escape') {
      handledEscape = true;
      event.preventDefault();
      active.dialog.close();
    } else if (event.repeat && ['Enter', ' '].includes(event.key)) event.preventDefault();
  }, true);
  window.appDialog = Object.freeze({ confirm: show, alert: alertMessage });
})();
