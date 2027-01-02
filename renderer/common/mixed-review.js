// 坐标、旋转等只在展开时显示。编号按收集顺序固定，方便跨分类对照。
export function shortShotName(name) {
  const date = /^\d{4}-(\d{2}-\d{2})\[(\d{2})-(\d{2})\]/.exec(name);
  return date ? date[1] + ' ' + date[2] + ':' + date[3] : name;
}

function sourceList(parent, names, files) {
  const doc = parent.ownerDocument;
  const grid = doc.createElement('div');
  grid.className = 'mixed-shots';
  const preview = doc.createElement('button');
  preview.className = 'mixed-preview';
  preview.type = 'button';
  preview.hidden = true;
  let active;
  function close() {
    active?.setAttribute('aria-expanded', 'false');
    active = null;
    preview.hidden = true;
    preview.replaceChildren();
  }
  preview.addEventListener('click', () => { active?.focus({ preventScroll: true }); close(); });
  const labels = names.map((name, i) => {
    const file = files.get(name);
    const label = '#' + (file?.index ?? i + 1) + ' · ' + shortShotName(name);
    const tile = doc.createElement('button');
    tile.type = 'button';
    tile.className = 'mixed-shot';
    tile.title = name;
    tile.setAttribute('aria-expanded', 'false');
    const image = doc.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    const hasImage = /^data:image\/(?:jpeg|png|webp);base64,/.test(file?.thumb);
    if (hasImage) image.src = file.thumb;
    const caption = doc.createElement('span');
    caption.textContent = label;
    tile.append(hasImage ? image : '暂无预览', caption);
    tile.addEventListener('click', () => {
      const collapse = active === tile;
      close();
      if (collapse) return;
      active = tile;
      tile.setAttribute('aria-expanded', 'true');
      if (hasImage) preview.append(image.cloneNode());
      preview.append(name, doc.createElement('br'), '点击收起');
      preview.hidden = false;
      preview.scrollIntoView({ block: 'nearest' });
    });
    grid.append(tile);
    return label;
  });
  parent.append(grid);
  if (names.length > 5) {
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'mixed-more';
    const expand = open => {
      grid.classList.toggle('expanded', open);
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? '收起截图' : '展开其余 ' + (names.length - 5) + ' 张';
    };
    expand(false);
    more.addEventListener('click', () => { close(); expand(!grid.classList.contains('expanded')); });
    parent.append(more);
  }
  parent.append(preview);
  return labels;
}

// 在同一个核对页中复用原有业务面板。保留原节点和事件，关闭时归位。
export function mixedReview(container, update, shots = []) {
  const doc = container.ownerDocument;
  const files = new Map(shots.map(({ name, thumb }, i) => [name, { thumb, index: i + 1 }]));
  const groups = [], restore = [];
  const selected = () => groups.filter(group => group.check.checked && !group.check.disabled && !group.done);
  let highlighted;
  function clear() {
    if (!highlighted) return;
    highlighted.group.alert.hidden = true;
    highlighted.target.classList.remove('mixed-invalid');
    highlighted = null;
  }
  function reveal(problem) {
    if (!problem?.target) return false;
    clear();
    highlighted = problem;
    const { group, target, message } = problem;
    group.alert.hidden = false;
    group.alert.textContent = '待核对 · ' + message;
    target.classList.add('mixed-invalid');
    for (let el = target.parentElement; el && el !== container; el = el.parentElement) {
      if (el.tagName === 'DETAILS') el.open = true;
    }
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    return true;
  }
  function add(title, names, panel) {
    const section = doc.createElement('details');
    section.className = 'mixed-group';
    section.open = false;
    const label = doc.createElement('label');
    const check = doc.createElement('input');
    check.type = 'checkbox';
    label.append(check, ' 同步' + title + ' · ' + names.length + ' 张');
    const alert = doc.createElement('div');
    alert.className = 'mixed-alert';
    alert.setAttribute('role', 'alert');
    alert.hidden = true;
    const header = doc.createElement('summary');
    header.className = 'mixed-header';
    const status = doc.createElement('span');
    status.className = 'mixed-count';
    header.append(label, status, alert);
    section.append(header);
    const sources = doc.createElement('details');
    sources.className = 'mixed-sources';
    const caption = doc.createElement('summary');
    caption.textContent = '原始截图 · ' + names.length + ' 张';
    sources.append(caption);
    section.append(sources);
    const labels = sourceList(sources, names, files);
    const body = doc.createElement('div');
    section.append(body);
    container.append(section);
    if (panel) {
      const placeholder = doc.createComment(panel.id);
      panel.before(placeholder);
      body.append(panel);
      panel.hidden = false;
      restore.push(() => { panel.hidden = true; placeholder.replaceWith(panel); });
    }
    check.addEventListener('change', () => {
      group.selectAll?.(check.checked);
      update();
    });
    const group = { check, body, title, alert, labels, valid: () => true,
      selection(count, hint, edited = false) {
        status.textContent = count ? '已选 ' + count + ' 步' : hint;
        check.disabled = !count && !group.selectAll;
        if (!count || edited) check.checked = !!count;
        if (!count && !edited) section.open = false;
      } };
    groups.push(group);
    return group;
  }
  function issue() {
    const pending = selected();
    if (!pending.length) {
      const group = groups.find(g => !g.done && !g.check.disabled);
      return { group, target: group?.check, message: group ? '请勾选要同步的分类或商人条目' : '没有可同步的条目' };
    }
    for (const group of pending) {
      const problem = group.issue?.();
      if (problem || !group.apply || !group.valid()) {
        return { group, target: problem?.target || group.check,
          message: group.title + ' · ' + (problem?.message || '请检查勾选和输入') };
      }
    }
  }
  function options() {
    const problem = issue();
    // 重新渲染底栏只清理已修正的提示。只有明确点击才移动焦点。
    if (highlighted && !highlighted.failed &&
        (highlighted.target !== problem?.target || highlighted.message !== problem?.message)) clear();
    if (highlighted?.failed && !highlighted.group.check.checked) clear();
    return { canApply: !problem, canLocate: !!problem?.target, reviewHint: problem?.message || '' };
  }
  return {
    add, options, reason: () => issue()?.message || '', canApply: () => !issue(),
    revealIssue: () => reveal(issue()),
    skipped(names, reason) {
      const section = doc.createElement('details');
      section.className = 'mixed-skipped';
      const caption = doc.createElement('summary');
      caption.textContent = '已跳过 ' + names.length + ' 张 · ' + reason;
      section.append(caption);
      sourceList(section, names, files);
      container.append(section);
    },
    async apply(verify) {
      // 任何分类落盘前检查整批。保存接口独立，失败后只重试尚未成功的组。
      if (container.inert) throw new Error('正在同步所选分类');
      const problem = issue();
      if (problem) throw new Error(problem.message);
      clear();
      container.inert = true;
      let saving;
      try {
        for (const group of selected()) {
          verify();
          saving = group;
          if (await group.apply() === false) throw new Error('请检查' + group.title + '的勾选和输入');
          saving = null;
          group.done = true;
          group.check.disabled = true;
          group.body.hidden = true;
          group.check.parentElement.append(' · 已同步');
        }
      } catch (error) {
        if (saving) {
          container.inert = false;
          const message = error.message || String(error);
          reveal({ group: saving, target: saving.check, message: saving.title + ' · ' + message, failed: true });
          throw Object.assign(new Error(message), { located: true });
        }
        throw error;
      } finally { container.inert = false; update(); }
    },
    release() { clear(); files.clear(); restore.splice(0).forEach(fn => fn()); },
  };
}
