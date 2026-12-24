export function directoryError(kind, path) {
  const dir = String(path || '').trim().replace(/[\\/]+$/, '');
  if (kind === 'shots') return /(?:^|[\\/])Screenshots$/i.test(dir) ? ''
    : '请选择 Screenshots 子目录，不能停在上一级。示例：文档\\Escape from Tarkov\\Screenshots';
  return /(?:^|[\\/])Logs$/i.test(dir) ? ''
    : '请选择 Logs 目录，不要选游戏根目录或单次战局文件夹。Steam 示例：…\\Escape from Tarkov\\build\\Logs';
}

export const lessons = [
  ['setup', '定位与房间联机'],
  ['tasks', '录入任务', '在任务栏输入名称，找不到时打开「搜索全部」。', '勾选正在做的任务，展开任务查看目标，完成后标为已完成。'],
  ['scan', '截图识别', '点击顶部「截图识别」，选单一类型或「自动分类」。按游戏截图键连续收集，也可导入多张图片。', '检查每一组再确认。仓库会覆盖全部记录，请把漏拍的物品手动补齐。'],
  ['carry', '本图要带', '勾选任务并切到目标地图，在任务栏底部展开「本图要带」。', '在「放大详情」点击名称复制，点图标查看资料，装包后标记「我已带齐」。'],
  ['story', '剧情进度', '进入剧情页选章节，先确认当前分支。', '用「截图识别 → 剧情进度」截下章节名和未完成主要目标，核对推断的前置步骤。'],
  ['price', '查价与库存', '开启「识物与资料库刷新」，在游戏中指向物品并按查价快捷键（默认 F3）。', '查看跳蚤等级和任务需求。用「截图识别 → 仓库物品」更新库存，逐项核对总数与带√数量。'],
];

export function tutorialProgress(saved, action) {
  const ids = lessons.map(([id]) => id);
  const done = ids.filter(id => action === 'skip-all' || id === action || (Array.isArray(saved) && saved.includes(id)));
  return { done, complete: done.length === ids.length, label: '教程 ' + done.length + '/' + ids.length };
}

export function mountTutorials(config, openSetup) {
  const get = id => document.getElementById(id);
  const dialog = get('tutorial-dialog'), entry = get('tutorial-entry'), list = get('tutorial-list');
  const key = 'sunmap.tutorials';
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  let progress = tutorialProgress(saved, config.gameInputSetupDone && config.gameScreenshotKey ? 'setup' : null);
  function render() {
    entry.textContent = progress.label;
    entry.hidden = progress.complete;
    list.replaceChildren();
    for (const [id, title, ...steps] of lessons) {
      const button = document.createElement('button');
      button.textContent = (progress.done.includes(id) ? '✓ ' : '') + title;
      button.onclick = () => {
        if (id === 'setup') { dialog.close(); openSetup(); return; }
        const detail = get('tutorial-detail');
        detail.replaceChildren();
        for (const text of [title, ...steps]) {
          const line = document.createElement(text === title ? 'strong' : 'p');
          line.textContent = text;
          detail.append(line);
        }
        const finish = document.createElement('button');
        finish.textContent = '学完本节';
        finish.onclick = () => { complete(id); detail.replaceChildren(); };
        detail.append(finish);
      };
      list.append(button);
    }
    get('tutorial-skip').hidden = progress.complete;
  }
  function complete(id) {
    progress = tutorialProgress(progress.done, id);
    try { localStorage.setItem(key, JSON.stringify(progress.done)); } catch {}
    render();
    if (progress.complete && dialog.open) dialog.close();
  }
  entry.onclick = get('about-tutorials').onclick = () => {
    get('tutorial-detail').replaceChildren();
    dialog.showModal();
  };
  get('tutorial-skip').onclick = () => complete('skip-all');
  get('tutorial-close').onclick = () => dialog.close();
  render();
  return complete;
}
