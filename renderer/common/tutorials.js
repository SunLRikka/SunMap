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
const openScan = step('打开截图识别', '在地图顶栏点「截图识别」。任务日志不全时可用截图补录。多种页面可一起导入。', '#quest-shot-add', 'click', '#quest-shot-dialog[open]');
const review = step('核对后再决定', '按分类逐组核对，检查数量和漏识别项。仓库会全量覆盖记录，没拍全请取消。是否应用由你决定。', scan + '[data-action="apply"]', 'read');
export const lessons = [
  ['setup', '定位与房间联机', 'room', '找到你的位置，再和队友会合', [
    step('核对两个目录', '选 Logs，进局自动切图，默认还会按模式同步任务接取、完成和失败。选 Screenshots，地图从游戏截图文件名读取位置和朝向。', '#setup-directories', 'directories-ready'),
    step('用游戏里的截图键', '默认 PrintScreen，改过就点「捕获」再按实际按键。要保留局内截图，请取消自动删除。', '#setup-keys', 'key-captured'),
    step('按需开启房间共享', '展开房间联机，核对是否分享位置与轨迹。仅和信任的队友共用房间；单人可跳过。', '#setup-network', 'toggle'),
    step('保存后进局验证', '确认两项可读取，保存后进局按游戏截图键。等底栏显示监听中，新截图会更新箭头和朝向。', '#setup-confirm', 'setup-saved'),
    step('打开小地图雷达', '点顶栏「小地图雷达」查看周围和路线。位置随新截图刷新，游戏内移动后再截一张。', '#btn-mini', 'click', '#btn-mini.active'),
  ]],
  ['tasks', '录入任务', 'tasks', '日志自动同步，漏掉的再补录', [
    step('先查自动同步的任务', '游戏里接任务后，地图读到接取通知会自动勾选。在任务栏搜「油料快车」试试。没找到？保留关键词，下一步打开「搜索全部」。', '#quest-q', 'input'),
    step('找不到？搜索全部', '输入关键词后，勾「搜索全部」可跨筛选查找。若状态没同步，核对游戏模式，在「设置 → 常用 → 任务与剧情」确认「日志识别任务」已开，再点「重新读取」。', '#quest-search-all', 'change', '#quest-search-all:checked'),
    step('缺记录时再补勾', '已勾选的无需再点。游戏里已接但地图漏记，或失败后重新接取时，可手动勾选或用「截图识别 → 任务」补录。', '#quest-list .quest-row .quest-check-hit input', 'change'),
    step('展开目标', '点任务名看目标和地点。「油料快车」只需在海关标记任意一辆油罐车。遇到「同局」目标，要在一次战局内完成并按要求撤离。', '.quest-row.checked .quest-row-name'),
    step('交付后看同步结果', '游戏里交付后，地图读到完成通知会自动标记并取消勾选。失败也会单独记录。只有漏记时才手动点「完成」，练习时请勿改动进度。', '.quest-row.checked .quest-row-done, .quest-row-done.on', 'read'),
  ]],
  ['scan', '截图识别', 'camera', '边收集边识别，核对后再同步', [
    openScan,
    step('选自动分类或单项', '混合页面选「自动分类」。单独选「任务」时，角色页截全「支线任务」列表，只识别进行中。补已完成或失败时选商人页，截全左侧列表。', '#qs-tab-auto', 'click', '#qs-tab-auto[aria-selected="true"]'),
    step('连续截图或导入', '点「开始收集」后逐页截图，或用「导入截图」多选文件。各页勾选「边收集边识别」后，每来一张就会在本机分析。', scan + '[data-action="import"]', 'click'),
    step('收齐后核对缩略图', '开启实时识别时，点「结束收集并核对」。关闭后点「开始识别」。检查跳过的图片与未识别的目标。', scan + '[data-action="scan"]'),
    review,
  ]],
  ['carry', '本图要带', 'pack', '进局前核对钥匙和任务物资', [
    step('切到任务地图', '在任务栏确认「油料快车」已接取，再从地图下拉框选择海关。日志已同步的任务无需重复勾选。', '#map-select', 'change'),
    step('看清单和缺口', '在地图上方或任务栏底部展开「本图要带」。共享钥匙旁的圈号对应需要它的队员。要查所有可共享的任务，点任务栏的「小队共享」。', '#qcarry-body', 'read'),
    step('查钥匙或物品', '点图片查资料，点名称复制搜索词，按住 Shift 点击名称复制全名。右键查看来源任务和跳蚤等级。任务或升级要求带勾时，跳蚤买来的物品不能直接用。', '#qcarry-body .qcarry-chip', 'read'),
    step('装包后标记', '在自己的物品上按中键标记已带齐，在队友的消耗品上按中键代带缺少的数量。再按中键撤销，右键可分任务调整数量。', '#qcarry-body', 'read'),
  ]],
  ['story', '剧情进度', 'story', '按章节核对分支与前置条件', [
    step('进入剧情页', '在任务栏上方点「剧情」，先核对游戏模式。想让地点和物资出现在地图与「本图要带」，到「设置 → 常用 → 任务与剧情」开启「跟踪剧情当前阶段」。', '#story-open', 'click', '#story-dialog[open]'),
    step('选章节，核对分支', '日志可以补记关联任务已完成的剧情步骤。点开章节，核对当前分支和未完成目标，没有把握的步骤先留空。', '.story-card', 'click', '#story-detail:not(.hidden)'),
    step('识别剧情截图', '在游戏中让章节名和未完成目标同屏。在剧情页点「截图识别」，选「剧情进度」收集或导入。', '#story-scan', 'click', '#qs-tab-story[aria-selected="true"]'),
    step('确认补记范围', '先看哪些主要目标未勾选。未匹配、匹配多步的提示请对照游戏核实，再逐项确认推断出的前置步骤。', scan + '[data-action="apply"]', 'read'),
  ]],
  ['price', '查价与库存', 'gear', '用 F3 查价，分清该卖和该留的物品', [
    step('打开设置', '点「设置」。在「战局与交易」可开关价格说明和个人交易账本，再回「常用」检查识物功能。', '#btn-settings', 'click', '#settings-dialog[open]'),
    step('检查识物和快捷键', '开启「识物与资料库刷新」。在游戏里指向物品，等名称显示后按 F3（默认）。先看任务缺口，再比较跳蚤扣费后的收入和商人回收价。价格下有点线时，悬停核对挂单数和扫描时间提示。', '#set-ocr-enabled', 'change', '#set-ocr-enabled:checked'),
    step('回到地图', '关闭设置。课后在资料库搜「私酒」，展开价格说明。建 Scav 宝箱要带勾的 3 瓶，派遣可选 1 瓶（SPT 参考）。「成交与估价」里还能看任务和仪式圈用量。', '#settings-close'),
    openScan,
    step('切到仓库物品', '选择「仓库物品」，在游戏中打开仓库和容器，逐屏截全要保留的物品。也可手动导入。重复和漏拍都会影响数量。', '#qs-tab-stash', 'click', '#qs-tab-stash[aria-selected="true"]'),
    step('核对库存', '确认总数和带√数量。确认库存会全量覆盖，未拍到的物品会被视为已消耗，漏拍时请补齐或取消。同步后点「资料库 → 藏身处」里的设施行，查看下一级缺口和补购估价。交箱子前先清空。', scan + '[data-action="apply"]', 'read'),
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

// 日志接取后勾选框会隐藏。按任务名判断这一行能否引导，避免跳到下一条未接任务。
export function tutorialTarget(el) {
  const row = el.matches('.quest-check-hit input') && el.closest('.quest-row');
  const synced = !!row && el.checked;
  const completed = !!row && !!row.querySelector('.quest-row-done.on');
  return { next: synced || completed ? row.querySelector('.quest-row-name') : el, synced, completed };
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
    list.scrollTop = 0;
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
    const previous = button('上一步', () => lesson(course, n - 1));
    previous.disabled = !n;
    actions.append(previous);
    actions.append(button(n + 1 === steps.length ? '学完本节' : '下一步', () => {
      if (n + 1 < steps.length) return lesson(course, n + 1);
      complete(id);
      if (dialog.open) catalog();
    }));
    const page = make('div', '', 'learn-page');
    page.append(make('small', title + '　' + (n + 1) + ' / ' + steps.length),
      make('h3', current.title), picture, make('p', current.text));
    get('tutorial-detail').replaceChildren(page, actions);
    if (!dialog.open) dialog.showModal();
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
    const copy = make('div', '', 'learn-copy');
    copy.append(make('small', title + '　' + (n + 1) + '/' + steps.length), make('h3', current.title),
      make('p', current.text), reason);
    tip.append(copy, buttons);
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
      let focus;
      for (const el of top.querySelectorAll(current.target)) {
        const candidate = tutorialTarget(el);
        if (visible(candidate.next)) { focus = candidate; break; }
      }
      const { next, synced, completed } = focus || {};
      if (next && next !== target) next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      target = next;
      const rect = target?.getBoundingClientRect();
      const open = !rect || rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth;
      ring.hidden = open;
      let hint = '';
      if (open) {
        hint = top === document.body && ['tasks','carry','story'].includes(id) ? '展开任务栏，准备好对应任务。也可以看图解或跳到下一步。'
          : '请先打开对应页面或完成上一步。暂无样本时可看图解或点下一步。';
      } else if (completed) hint = '这项任务已完成。想看当前目标，请改搜正在做的任务。';
      else if (synced) hint = '已接取，无需补勾。点下一步查看目标。';
      else if (current.ready && document.querySelector(current.ready)) hint = '这一步已就绪，可直接点下一步。';
      if (reason.textContent !== hint) reason.textContent = hint;
      // 跟做时只让说明随目标走。下方按钮始终停靠在同一位置，说明和弹窗都要给它留位。
      const bottom = innerHeight - 72, width = copy.offsetWidth;
      const clamp = (v, max) => Math.max(10, Math.min(v, max - 10));
      let x = innerWidth - width - 10, y = bottom, available = bottom - 20;
      if (!open) {
        Object.assign(ring.style, { left: rect.left - 4 + 'px', top: rect.top - 4 + 'px',
          width: rect.width + 8 + 'px', height: rect.height + 8 + 'px' });
        x = rect.left; y = rect.bottom + 14;
        if (rect.right + width + 24 < innerWidth) { x = rect.right + 14; y = rect.top; }
        else if (rect.left > width + 24) { x = rect.left - width - 14; y = rect.top; }
        else {
          const below = bottom - y - 10, above = rect.top - 24;
          if (above > below) {
            available = above;
            y = rect.top - Math.min(above, copy.scrollHeight + 2) - 14;
          } else available = below;
        }
      }
      copy.style.maxHeight = Math.max(64, available) + 'px';
      copy.style.left = clamp(x, innerWidth - width) + 'px';
      copy.style.top = clamp(y, bottom - copy.offsetHeight) + 'px';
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
