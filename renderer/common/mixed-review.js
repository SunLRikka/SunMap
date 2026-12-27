// 在同一个核对页中复用原有业务面板。保留原节点和事件，关闭时归位。
export function mixedReview(container, update) {
  const doc = container.ownerDocument;
  const groups = [], restore = [];
  const selected = () => groups.filter(group => group.check.checked && !group.done);
  function add(title, names, panel) {
    const section = doc.createElement('section');
    section.className = 'mixed-group';
    const label = doc.createElement('label');
    const check = doc.createElement('input');
    check.type = 'checkbox';
    label.append(check, ' 同步' + title + ' · ' + names.length + ' 张');
    const source = doc.createElement('small');
    source.textContent = names.join('、');
    const body = doc.createElement('div');
    section.append(label, source, body);
    container.append(section);
    if (panel) {
      const placeholder = doc.createComment(panel.id);
      panel.before(placeholder);
      body.append(panel);
      panel.hidden = false;
      restore.push(() => { panel.hidden = true; placeholder.replaceWith(panel); });
    }
    check.addEventListener('change', update);
    const group = { check, body, title, valid: () => true };
    groups.push(group);
    return group;
  }
  function reason() {
    const pending = selected();
    if (!pending.length) return '请勾选要同步的分类或商人条目';
    const invalid = pending.find(group => !group.apply || !group.valid());
    return invalid ? '请检查' + invalid.title + '的勾选和输入' : '';
  }
  return {
    add, reason,
    canApply: () => !reason(),
    async apply(verify) {
      // 各类保存接口独立，失败后只重试尚未成功的组。
      if (container.inert) throw new Error('正在同步所选分类');
      const pending = selected();
      const problem = reason();
      if (problem) throw new Error(problem);
      container.inert = true;
      try {
        for (const group of pending) {
          verify();
          if (await group.apply() === false) throw new Error('请检查' + group.title + '的勾选和输入');
          group.done = true;
          group.check.disabled = true;
          group.body.hidden = true;
          group.check.parentElement.append(' · 已同步');
        }
      } finally { container.inert = false; update(); }
    },
    release() { restore.splice(0).forEach(fn => fn()); },
  };
}
