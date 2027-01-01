// 旧的攻略快照既有分段对白，也有整段文本。仅在句末拆段，避免断开口径、坐标和编号。
export function descriptionParagraphs(text) {
  const result = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    let rest = line.trim();
    while (rest.length > 112) {
      const end = rest.slice(58).match(/[。！？!?]+[”’」』）]*/);
      if (!end) break;
      const cut = 58 + end.index + end[0].length;
      result.push(rest.slice(0, cut));
      rest = rest.slice(cut).trimStart();
    }
    if (rest) result.push(rest);
  }
  return result;
}

export function rememberQuestSections(card, storage) {
  const sections = [...card.querySelectorAll('details[data-quest-section]')];
  for (const el of sections) {
    const key = 'sunmap.questCard.open.' + el.dataset.questSection;
    let open = true;
    try { open = storage.getItem(key) !== 'false'; } catch {}
    el.open = open;
    el.addEventListener('toggle', () => {
      if (!el.isConnected || el.open === open) return;
      open = el.open;
      try { storage.setItem(key, String(open)); } catch {}
      // 需求列表与攻略里的补充行共用偏好。
      for (const sibling of sections) {
        if (sibling !== el && sibling.dataset.questSection === el.dataset.questSection) sibling.open = open;
      }
    });
  }
}

// 只暂时收起图例。任务栏和图例在阅读中可分别手动切换，退出时互不干扰。
export function questReadingMode(panels) {
  let restore = null;
  return {
    get expanded() { return !!restore; },
    enter() {
      if (restore) return;
      restore = { quest: panels.quest.open(), legend: panels.legend.open() };
      if (restore.legend) panels.legend.set(false);
    },
    manual(key) { if (restore) delete restore[key]; },
    leave() {
      if (!restore) return;
      for (const [key, open] of Object.entries(restore)) {
        if (panels[key].open() !== open) panels[key].set(open);
      }
      restore = null;
    },
  };
}

export function bindQuestCard(card, panels) {
  const reading = questReadingMode(panels);
  function paint() {
    const expand = card.querySelector('#qc-maximize');
    if (expand) {
      expand.textContent = reading.expanded ? '还原' : '最大化';
      expand.setAttribute('aria-pressed', String(reading.expanded));
    }
    card.classList.toggle('quest-maximized', reading.expanded);
  }
  // 任务详情与地图其它信息共用外壳，点标记替换卡片也要恢复面板。
  new MutationObserver(() => {
    if (reading.expanded && (card.classList.contains('hidden') || !card.querySelector('#qc-maximize'))) {
      reading.leave();
      paint();
    }
  }).observe(card, { childList:true, attributes:true, attributeFilter:['class'] });
  return {
    manual: reading.manual,
    mount(name) {
      rememberQuestSections(card, window.localStorage);
      card.querySelector('#qc-maximize').onclick = () => {
        if (reading.expanded) reading.leave();
        else reading.enter();
        paint();
      };
      const copy = card.querySelector('#qc-copy-name');
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(name); copy.textContent = '已复制'; }
        catch { copy.textContent = '请选中名称复制'; }
        setTimeout(() => { copy.textContent = '复制任务名'; }, 1600);
      };
      paint();
    },
  };
}
