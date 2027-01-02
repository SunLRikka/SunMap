export const RECOGNITION_TABS = Object.freeze({
  auto: { label: '自动分类', panel: 'qs-capture-panel', queue: null, undo: false, apply: '确认所选分类',
    guide: ['混合收集任务、剧情、技能、商人、仓库和藏身处。按游戏截图键或导入截图。', '按界面文字分组，无法判断的截图会跳过。请逐组核对，仓库确认后全量覆盖。'] },
  task: { label: '任务', panel: 'qs-capture-panel', queue: 'task', undo: true, apply: '确认同步',
    guide: ['打开角色 → 任务，截全任务名和状态。按游戏截图键或导入截图。', '展开任务可同步击杀、上交等目标进度。核对后只补记更高的进度，可提交仍算进行中。'],
    operationGuide: '在角色 → 行动任务截列表可批量录入，逐个展开或在商人页选中后再截图补齐目标。请截全倒计时、目标和奖励标题。',
    traderGuide: ['打开商人 → 任务，选中要同步的任务，截全左侧列表和右侧目标进度。', '棕色进行中，蓝色完成，纯黑失败，暗红带锁跳过，白色看右上角。核对后只补记更高的进度。'] },
  story: { label: '剧情进度', panel: 'qs-capture-panel', queue: 'task', undo: true, apply: '确认补记',
    guide: ['打开角色 → 任务 → 剧情，让章节与目标同屏。按游戏截图键或导入截图。', '可连续截取不同章节。仅截未完成目标时可反推前置步骤，核对后补记。'] },
  hideout: { label: '藏身处等级', panel: 'qs-capture-panel', queue: 'hideout', undo: true, apply: '确认同步',
    guide: ['打开藏身处并滚动底栏。按游戏截图键或导入截图。', '核对设施等级，跳过不确定的项。同步后更新材料需求。'] },
  stash: { label: '仓库物品', panel: 'stash-shot-panel', queue: 'stash', undo: false, apply: '确认库存',
    guide: ['按游戏截图键或导入截图。容器取唯一标签，拍到仓库格左上角和容器窗口右上角即可自动关联。', '重名或看不清可手动关联。确认将覆盖当前库存，未拍到的物品会清零。'] },
  handover: { label: '上交估价', panel: 'qs-capture-panel', queue: null, undo: false, apply: '已核对',
    guide: ['打开商人任务的上交弹窗，按游戏截图键或导入截图。请保留完整弹窗。', '每张图只比较可见的完整物品，重叠截图分别显示。仅提供建议，请在游戏内自行选择。'] },
  traders: { label: '角色与商人', panel: 'trader-shot-panel', queue: null, undo: false, apply: '保存勾选结果',
    guide: ['截取角色总览、技能、商人总览或跳蚤市场。按游戏截图键或导入截图，可多选。', '技能可分屏截取，保留上方经验条。跳蚤市场请保留顶部声誉和余额。核对后勾选保存。'] },
});

// 后台槽与弹窗寿命不同。任务和剧情共用槽，关闭弹窗不能清掉正在运行的作业。
export function recognitionState({ stage, pending, capturing }) {
  if (stage === 'applied' || stage === 'review') return stage;
  if (pending) return 'recognizing';
  return capturing ? 'collecting' : 'idle';
}

export function leaveGuard(state, intent, { busy, switching, files = 0, canMinimize } = {}) {
  // 转后台只收起正在识别的窗口，不得绕过导入、切页或写入时的保护。
  if (intent === 'minimize') return state === 'recognizing' && canMinimize && !switching ? 'allow' : 'block';
  if (busy || switching) return 'block';
  if (intent === 'clear') return state === 'applied' ? 'allow' : 'block';
  // 完成后可主动切换，后台作业仍不能抢走尚可撤销的结果。
  if (state === 'applied' && intent === 'background') return 'block';
  if (state === 'review' && intent !== 'close') return 'block';
  if (state === 'collecting' && files) return intent === 'background' ? 'block' : 'confirm';
  return 'allow';
}

export function footerActions(tab, state, { busy, files, canApply = true, canLocate = false, count, ready, live, canMinimize } = {}) {
  const meta = RECOGNITION_TABS[tab];
  const button = (id, label, disabled = false) => ({ id, label, disabled: !!busy || disabled });
  const close = button('close', '关闭');
  switch (state) {
    case 'idle': return [close, button('start', '开始收集')];
    case 'collecting': return [button('import', '导入截图'), close, button('background', '后台识别', !files),
      button('scan', live ? '结束收集并核对' : '开始识别', !files)];
    case 'recognizing':
      if (canMinimize) return [{ id: 'background', label: '转到后台', disabled: false }];
      if (!ready) return [close];
      return tab === 'stash' ? [button('restart', '重新收集'), close, button('review', '核对结果')]
        : [close, button('review', '核对结果')];
    case 'review':
      if (tab === 'story' && !count) return [close];
      return [button('close', '取消'), button('apply', meta.apply + (tab === 'story' ? ' ' + count + ' 步' : ''), !canApply && !(tab === 'auto' && canLocate))];
    case 'applied': return [...(meta.undo ? [button('undo', '撤销')] : []), button('clear', '清空结果'), button('close', '完成')];
    default: throw new Error('未知截图识别状态');
  }
}

export function mountRecognitionShell(dialog, jobs, wireStatus, onReview, dispatch) {
  const doc = dialog.ownerDocument;
  const tabs = dialog.querySelector('.qs-tabs');
  const guide = dialog.querySelector('.qs-lead');
  const footer = dialog.querySelector('.qs-actions');
  const live = dialog.querySelector('#qs-live-option');
  for (const [key, meta] of Object.entries(RECOGNITION_TABS)) {
    const tab = doc.createElement('button');
    tab.type = 'button';
    tab.id = 'qs-tab-' + key;
    tab.className = 'qs-tab';
    tab.dataset.qsTab = key;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', meta.panel);
    tab.textContent = meta.label;
    tabs.append(tab);
  }
  const status = wireStatus(jobs, onReview, job => RECOGNITION_TABS[job.tab || job.entry].label);
  footer.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (button && !button.disabled) dispatch(button.dataset.action);
  });
  let previous = '', previousGuide, previousOperations;
  return (tab, mode, state, options) => {
    const meta = RECOGNITION_TABS[tab];
    // 没有独立队列的分页要保留原来的核对表单，由同一条状态栏提供返回入口。
    status.setInline?.(options.background ? meta.label : '', options.busy ? 'running' : state === 'review' ? 'ready' : 'error',
      () => dispatch('restore'));
    // 完成条保留作业，弹窗关闭或本批清空后再露出。仓库取消勾选不等于清空截图。
    status.classList.toggle('scan-deferred', dialog.open && leaveGuard(state, 'background', {
      ...options, files: options.collected ?? options.files,
    }) !== 'allow');
    if (live) {
      live.hidden = state !== 'collecting';
      dialog.querySelector('#qs-live').disabled = !!options.busy;
    }
    const lines = mode === 'trader' && meta.traderGuide || meta.guide;
    if (previousGuide !== lines || previousOperations !== options.showOperations) {
      previousOperations = options.showOperations;
      previousGuide = lines;
      guide.textContent = (meta.operationGuide && options.showOperations ? [lines[0], meta.operationGuide] : lines).join('\n');
      for (const panel of dialog.querySelectorAll('[role=tabpanel]')) panel.hidden = panel.id !== meta.panel;
      dialog.querySelector('#' + meta.panel).setAttribute('aria-labelledby', 'qs-tab-' + tab);
    }
    const actions = footerActions(tab, state, options);
    const hint = state === 'review' && !options.busy && options.reviewHint;
    const locate = tab === 'auto' && options.canLocate && hint;
    const key = JSON.stringify([actions, hint, locate]);
    if (key === previous) return;
    previous = key;
    const focusAction = doc.activeElement?.parentElement === footer ? doc.activeElement.dataset.action : null;
    const buttons = actions.map(({ id, label, disabled }) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.dataset.action = id;
      if (id === 'import') button.className = 'qs-import';
      if (id === 'background') button.title = '收起窗口，识别完成后在地图底部核对结果';
      if (id === 'clear') button.title = '保留已同步的数据和截图原件，在当前页开始新一批收集';
      button.textContent = label;
      button.disabled = disabled;
      return button;
    });
    footer.replaceChildren(...buttons);
    if (hint) {
      const message = doc.createElement('span');
      message.setAttribute('role', 'status');
      if (locate) {
        const link = doc.createElement('button');
        link.type = 'button';
        link.className = 'qs-locate';
        link.textContent = hint + '　定位 ↑';
        link.addEventListener('click', () => dispatch('locate'));
        message.append(link);
      } else message.textContent = hint;
      footer.prepend(message);
    }
    if (focusAction) buttons.find(b => b.dataset.action === focusAction && !b.disabled)?.focus({ preventScroll: true });
  };
}
