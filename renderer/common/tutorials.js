export function directoryError(kind, path) {
  const dir = String(path || '').trim().replace(/[\\/]+$/, '');
  if (kind === 'shots') return /(?:^|[\\/])Screenshots$/i.test(dir) ? ''
    : '请选择 Screenshots 子目录，不能停在上一级。示例：文档\\Escape from Tarkov\\Screenshots';
  return /(?:^|[\\/])Logs$/i.test(dir) ? ''
    : '请选择 Logs 目录，不要选游戏根目录或单次战局文件夹。Steam 示例：…\\Escape from Tarkov\\build\\Logs';
}

// 图解和跟做共用同一组步骤。所有写操作交给原控件和原有的确认、离开守卫。
const step = (title, text, target, event = 'click', ready = '') => ({ title, text, target, event, ready });
const scan = '#quest-shot-dialog ';
const openScan = step('打开截图识别', '在地图顶栏点「截图识别」。需要批量录入时，可把不同页面的截图放在一起。', '#quest-shot-add', 'click', '#quest-shot-dialog[open]');
const review = step('核对后再决定', '按分类逐组核对，检查数量和漏识别项。仓库会全量覆盖记录，没拍全请取消。是否应用由你决定。', scan + '[data-action="apply"]', 'read');
export const lessons = [
  ['setup', '定位与房间联机', 'room', '找到你的位置，再和队友会合', [
    step('核对两个目录', '日志决定进局切到哪张图，截图文件名提供坐标。要选 Logs 和 Screenshots 本身。目录错误时点「选择」更换。', '#setup-directories', 'directories-ready'),
    step('用游戏里的截图键', '默认 PrintScreen，改过就点「捕获」再按实际按键。要保留局内截图，请取消自动删除。', '#setup-keys', 'key-captured'),
    step('按需开启房间共享', '展开房间联机，核对是否分享位置与轨迹。仅和信任的队友共用房间；单人可跳过。', '#setup-network', 'toggle'),
    step('保存后进局验证', '确认两项可读取，保存后进局按游戏截图键。等底栏显示监听中，新截图会更新箭头和朝向。', '#setup-confirm', 'setup-saved'),
    step('打开小地图雷达', '点顶栏「小地图雷达」查看周围和路线。位置随新截图刷新，游戏内移动后再截一张。', '#btn-mini', 'click', '#btn-mini.active'),
  ]],
  ['tasks', '录入任务', 'tasks', '从任务名找到地图上的目标', [
    step('搜索正在做的任务', '在任务栏输入任务名，例如「油料快车」。若只显示已勾选的任务，下一步打开「搜索全部」。', '#quest-q', 'input'),
    step('找不到？搜索全部', '保留关键词，勾选「搜索全部」暂时绕过地图、等级和商人筛选。', '#quest-search-all', 'change', '#quest-search-all:checked'),
    step('勾选目标任务', '在搜索结果中勾选你接取的任务。海关「油料快车」有多个备选油罐车，只需要标记其中一辆。', '.quest-row:not(.checked) .quest-check-hit input', 'change'),
    step('展开目标', '点击已勾选的任务名，查看目标与地点。切到对应地图即可看到任务区域，点击标记查看攻略。', '.quest-row.checked .quest-row-name'),
    step('完成后再标记', '游戏内交付后再点完成。这里只需认清按钮，不要为了练习改动进度。', '.quest-row.checked .quest-row-done', 'read'),
  ]],
  ['scan', '截图识别', 'camera', '多张收集，逐组核对', [
    openScan,
    step('选自动分类或单项', '混合截图选「自动分类」。只识别任务时选「任务」，截全任务名称和左侧列表。', '#qs-tab-auto', 'click', '#qs-tab-auto[aria-selected="true"]'),
    step('连续截图或导入', '开始收集后，在游戏中逐页截图，或用「导入截图」多选本地图片。手动导入无需开启目录监听。', scan + '[data-action="import"]', 'click'),
    step('检查缩略图再识别', '收集完成后点「开始识别」，等待处理完成。没有图片时可先看图解。', scan + '[data-action="scan"]'),
    review,
  ]],
  ['carry', '本图要带', 'pack', '进局前核对钥匙和任务物资', [
    step('切到任务地图', '先勾选一项需要物资的任务，例如「油料快车」，再从地图下拉框选择海关。', '#map-select', 'change'),
    step('看清单和缺口', '在任务栏底部找到「本图要带」，点「放大详情」。缺少清单时检查地图、勾选和是否已经完成。', '#qcarry-details-open', 'click', '#qcarry-details[open]'),
    step('查钥匙或物品', '点名称可复制，点图标看资料。核对所需数量、钥匙与队友已带情况，缺的再准备。', '#qcarry-details-body .carry-name'),
    step('装包后标记', '确认物品在背包里再点「我已带齐」。多件物品可按实际填写数量，误点可撤销。', '#qcarry-details-body', 'read'),
  ]],
  ['story', '剧情进度', 'story', '按章节核对分支与前置条件', [
    step('进入剧情页', '在任务栏上方打开「剧情」。先核对当前游戏模式，避免记到另一份进度。', '#story-open', 'click', '#story-dialog[open]'),
    step('选章节，核对分支', '点击你在做的章节，核对当前分支和未完成的主要目标。没有把握的步骤先留空。', '.story-card', 'click', '#story-detail:not(.hidden)'),
    step('识别剧情截图', '在游戏中让章节名和未完成目标同屏。在剧情页点「截图识别」，选「剧情进度」收集或导入。', '#story-scan', 'click', '#qs-tab-story[aria-selected="true"]'),
    step('确认补记范围', '识别器可能推断已完成的前置步骤。先取消不确定的项目，再自行确认补记。', scan + '[data-action="apply"]', 'read'),
  ]],
  ['price', '查价与库存', 'gear', '看价格、任务需求与带勾数量', [
    step('打开设置', '点「设置」进入「常用」，检查识物功能。', '#btn-settings', 'click', '#settings-dialog[open]'),
    step('检查识物和快捷键', '开启「识物与资料库刷新」。在游戏中指向物品按查价键（默认 F3），核对跳蚤等级、价格时间和任务需求。', '#set-ocr-enabled', 'change', '#set-ocr-enabled:checked'),
    step('回到地图', '改动即时保存。关闭设置，准备从截图同步库存。', '#settings-close'),
    openScan,
    step('切到仓库物品', '打开仓库和容器，逐屏截全要保留的物品，或手动导入。重复和漏拍都可能影响总数。', '#qs-tab-stash', 'click', '#qs-tab-stash[aria-selected="true"]'),
    step('核对库存', '确认总数和带√数量。确认库存会全量覆盖，未拍到的物品会被视为已消耗，漏拍时请补齐或取消。', scan + '[data-action="apply"]', 'read'),
  ]],
];

export function tutorialProgress(saved, action) {
  const ids = lessons.map(([id]) => id);
  const done = ids.filter(id => action === 'skip-all' || id === action || (Array.isArray(saved) && saved.includes(id)));
  return { done, complete: done.length === ids.length, label: '教程 ' + done.length + '/' + ids.length };
}

export function tutorialStep(saved, id) {
  const course = lessons.find(c => c[0] === id);
  const value = saved?.[id];
  return course && Number.isInteger(value) && value >= 0 && value < course[4].length ? value : 0;
}

export function mountTutorials(config, openSetup) {
  const get = id => document.getElementById(id);
  const dialog = get('tutorial-dialog'), entry = get('tutorial-entry'), list = get('tutorial-list');
  const key = 'sunmap.tutorials', resumeKey = key + '.steps';
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  const saved = read(resumeKey);
  const cursors = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  let progress = tutorialProgress(read(key), config.gameInputSetupDone && config.gameScreenshotKey ? 'setup' : null);
  let active, index, stopTour;
  const make = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function button(title, perform, cls) {
    const el = make('button', title, cls);
    el.type = 'button';
    el.onclick = perform;
    return el;
  }
  function render() {
    entry.textContent = progress.label;
    entry.hidden = progress.complete;
    list.replaceChildren();
    for (const course of lessons) {
      const [id, title, avatar, caption, steps] = course;
      const status = Number.isInteger(cursors[id]) ? '继续 ' + (tutorialStep(cursors, id) + 1) + '/' + steps.length
        : progress.done.includes(id) ? '✓ 已学' : steps.length + ' 步';
      const card = button('', () => lesson(course, tutorialStep(cursors, id)), 'learn-card');
      card.id = 'lesson-' + id;
      const art = make('img');
      art.src = './guides/' + avatar + '.png';
      art.alt = '';
      const body = make('span');
      body.append(make('strong', title), make('small', caption));
      card.append(art, body, make('small', status));
      list.append(card);
    }
    get('tutorial-skip').hidden = progress.complete;
  }
  function complete(id) {
    progress = tutorialProgress(progress.done, id);
    if (id === 'skip-all') {
      for (const [k] of lessons) delete cursors[k];
    } else if (!stopTour || id !== 'setup') delete cursors[id];
    write(resumeKey, cursors);
    write(key, progress.done);
    render();
    if (progress.complete && dialog.open) dialog.close();
  }
  function catalog() {
    stopTour?.();
    get('tutorial-detail').replaceChildren();
    list.hidden = false;
    render();
    if (!dialog.open) dialog.showModal();
  }
  function remember(course, n) {
    active = course;
    index = n;
    cursors[course[0]] = n;
    write(resumeKey, cursors);
  }
  function lesson(course, n) {
    stopTour?.();
    remember(course, n);
    const [id, title, , , steps] = course, current = steps[n];
    list.hidden = true;
    get('tutorial-skip').hidden = true;
    const picture = make('img', '', 'learn-shot');
    picture.src = './guides/lesson-' + id + '-' + (n + 1) + '.webp';
    picture.alt = title + ' · ' + current.title + '操作示例';
    const actions = make('div', '', 'learn-buttons');
    actions.append(button('全部课程', catalog), button('带我操作', () => tour(course, n), 'learn-primary'));
    if (n) actions.append(button('上一步', () => lesson(course, n - 1)));
    actions.append(button(n + 1 === steps.length ? '学完本节' : '下一步', () => {
      if (n + 1 < steps.length) return lesson(course, n + 1);
      complete(id);
      if (dialog.open) catalog();
    }));
    get('tutorial-detail').replaceChildren(make('small', title + '　' + (n + 1) + ' / ' + steps.length),
      make('h3', current.title), picture, make('p', current.text), actions);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  // 使用当前模态框的顶层。跨窗口切换只观察控件，绝不代点或关闭识别批次。
  function tour(course, n) {
    stopTour?.();
    remember(course, n);
    if (dialog.open) dialog.close();
    const [id, title, , , steps] = course, current = steps[n];
    if (id === 'setup' && n < 4 && !get('game-input-setup').open) openSetup();
    const tip = make('aside', '', 'learn-tip'), ring = make('div', '', 'learn-ring');
    tip.setAttribute('aria-label', '跟做引导');
    tip.dataset.lesson = id;
    tip.dataset.step = n;
    let target, pending, timer, ended = false;
    const reason = make('small');
    const buttons = make('div', '', 'learn-buttons');
    const pause = () => { stopTour?.(); render(); entry.hidden = false; entry.textContent = '继续教程'; };
    const advance = () => {
      if (ended) return;
      stopTour();
      if (n + 1 < steps.length) tour(course, n + 1);
      else complete(id);
    };
    if (n) buttons.append(button('上一步', () => tour(course, n - 1)));
    buttons.append(button('暂停', pause), button('图解', () => lesson(course, n)),
      button(n + 1 === steps.length ? '学完本节' : '下一步', advance, 'learn-primary'));
    tip.append(make('small', title + '　' + (n + 1) + '/' + steps.length), make('h3', current.title),
      make('p', current.text), reason, buttons);
    const visible = el => el && el.getClientRects().length && el.checkVisibility({ checkVisibilityCSS: true });
    function place() {
      if (ended) return;
      const top = [...document.querySelectorAll('dialog:modal')].filter(visible).at(-1) || document.body;
      if (tip.parentNode !== top) {
        top.append(ring, tip);
        // 识别面板使用非模态 dialog，跟做层不能被滚动容器裁掉。
        for (const node of [ring, tip]) {
          node.popover = 'manual';
          node.showPopover();
        }
      }
      const next = [...document.querySelectorAll(current.target)].find(el => top.contains(el) && visible(el));
      if (next && next !== target) next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      target = next;
      const rect = target?.getBoundingClientRect();
      const open = !rect || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth;
      ring.hidden = open;
      let hint = '';
      if (open) {
        hint = top === document.body && ['tasks','carry','story'].includes(id) ? '展开任务栏，准备好对应任务。也可以看图解或跳到下一步。'
          : '请先打开对应页面或完成上一步。暂无样本时可看图解或点下一步。';
      } else if (current.ready && document.querySelector(current.ready)) hint = '这一步已就绪，可直接点下一步。';
      if (reason.textContent !== hint) reason.textContent = hint;
      const width = tip.offsetWidth, height = tip.offsetHeight;
      const clamp = (v, max) => Math.max(10, Math.min(v, max - 10));
      let x = innerWidth - width - 18, y = innerHeight - height - 18;
      if (!open) {
        Object.assign(ring.style, { left: rect.left - 4 + 'px', top: rect.top - 4 + 'px',
          width: rect.width + 8 + 'px', height: rect.height + 8 + 'px' });
        x = rect.left;
        y = rect.bottom + 14;
        if (rect.right + width + 24 < innerWidth) { x = rect.right + 14; y = rect.top; }
        else if (rect.left > width + 24) { x = rect.left - width - 14; y = rect.top; }
        else if (y + height > innerHeight - 10 && rect.top > innerHeight - rect.bottom) y = rect.top - height - 14;
      }
      tip.style.left = clamp(x, innerWidth - width) + 'px';
      tip.style.top = clamp(y, innerHeight - height) + 'px';
    }
    function onAction(e) {
      if (e.type === 'keydown') {
        if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); pause(); }
        return;
      }
      if (e.type !== 'setup-saved' && !target?.contains(e.target)) return;
      if (e.type === 'input' && (e.isComposing || !e.target.value.trim())) {
        clearTimeout(pending);
        return;
      }
      if (e.type === 'change' && e.target.type === 'checkbox' && !e.target.checked) return;
      if (e.type === 'toggle' && !e.target.open) return;
      clearTimeout(pending);
      pending = setTimeout(() => {
        if (!current.ready || document.querySelector(current.ready)) advance();
      }, e.type === 'input' ? 400 : 180);
    }
    const events = current.event === 'read' ? ['keydown'] : ['keydown', current.event];
    stopTour = () => {
      ended = true;
      clearInterval(timer);
      clearTimeout(pending);
      for (const ev of events) document.removeEventListener(ev, onAction, true);
      tip.remove();
      ring.remove();
      stopTour = null;
    };
    for (const ev of events) document.addEventListener(ev, onAction, true);
    place();
    timer = setInterval(place, 150);
  }
  entry.onclick = () => {
    if (!stopTour && active && cursors[active[0]] != null) return lesson(active, index);
    catalog();
  };
  get('about-tutorials').onclick = () => { get('about-dialog').close(); catalog(); };
  get('tutorial-skip').onclick = () => complete('skip-all');
  get('tutorial-close').onclick = () => { dialog.close(); render(); };
  get('tutorial-sources').onclick = () => {
    dialog.close();
    get('btn-about').click();
    get('about-sources').open = true;
    get('about-sources').scrollIntoView({ block: 'nearest' });
  };
  render();
  return complete;
}
