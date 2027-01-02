import { directoryError, mountTutorials } from './tutorials.js';
import { beginKeyCapture, screenshotKeys } from './keyboard-input.js';
import { revealSetting } from './settings-discovery.js';

const $ = id => document.getElementById(id);
const DEFAULT_KEY = 'PrintScreen';
const statusText = {
  ok: '✓ 可读取',
  unset: '尚未选择',
  missing: '目录不存在，请手动选择或先在游戏内截图',
  unreadable: '目录无法读取，请检查权限或重新选择',
};

function keyLabel(code) {
  return screenshotKeys.lookup(code)?.label || '';
}

function healthText(next) {
  return [
    `日志目录 ${statusText[next.logs.status]}`,
    `截图目录 ${statusText[next.shots.status]}`,
    next.key ? `截图键 ${keyLabel(next.key)}` : '截图键待确认（默认 PrintScreen）',
  ].join(' · ');
}

export function screenshotGuideText(next, config, raidActive) {
  if (raidActive || !next?.setupDone || next.activity?.issue || next.logs?.status !== 'ok' || next.shots?.status !== 'ok'
      || !config || config.experimentalScreenshot || config.experimentalScreenshotGuideSeen
      || next.key !== config.gameScreenshotKey) return '';
  const label = keyLabel(next.key);
  if (!label) return '在设置里确认游戏截图键后，即可在战局中自动截图定位。';
  return `仅在战局中且游戏在前台时，每隔 ${config.experimentalScreenshotMin ?? 6}～${config.experimentalScreenshotMax ?? 10} 秒按一次 ${label} 键，图片会保存到游戏截图目录。`;
}

export function describeInputCheck(next, draft, watching) {
  for (const name of ['logs', 'shots']) {
    const issue = draft[name] && directoryError(name, draft[name]);
    if (issue) return issue;
    if (!next || draft[name] !== next[name].path) return '目录已变更，请核对当前路径后重新检查。';
  }
  if (draft.key && draft.key !== next.key) return '截图键尚未保存，请点击「确认截图键」后重新检查。';
  const checks = [healthText(next)];
  if (next.shots.status === 'ok') checks.push(watching ? '截图监听中' : '等待截图监听');
  checks.push(next.key ? '请核对游戏内截图键是否相同' : '请捕获并确认游戏内截图键');
  if (watching && next.shots.status === 'ok') {
    const shot = next.lastShot;
    const result = {
      'no-coordinates': '文件名无坐标，请在局内用游戏截图键截图',
      'no-raid': '已读到坐标，日志尚未确认进场',
      collecting: '截图识别收集中，暂停定位',
      position: '已读到定位坐标',
    }[shot?.status];
    if (result) {
      const time = new Date(shot.at).toLocaleTimeString('zh-CN', { hour12: false });
      checks.push(`${time} 收到${shot.automatic ? '自动' : ''}截图，${result}`);
    } else checks.push('本次监听还没收到新 PNG，请在游戏内截图后再检查');
  }
  return checks.join(' · ');
}

function showKey(input, code) {
  input.dataset.code = code || '';
  input.value = keyLabel(code);
}

// 冲突检测、挑选文件夹和扫描都可能迟到。各字段分别核对，手选一个目录不应阻止另外两项生效。
export function detectionChanges(found, before, current, edited = new Set()) {
  const patch = {}, messages = [];
  let key;
  for (const [name,label] of [['logs','日志目录'],['shots','截图目录'],['key','截图键']]) {
    const item = found[name];
    let message = item.message;
    if (edited.has(name) || current[name] !== before[name]) message = '检测期间已手动更改，保留新值。';
    else if (item.status === 'ok') {
      if (name === 'key') {
        key = screenshotKeys.lookup(item.key)?.code;
        message = key ? keyLabel(key)+' · '+message : '按键无法识别，请手动捕获。';
      } else {
        const problem = directoryError(name,item.path);
        if (problem) message = problem;
        else if (item.path !== before[name]) patch[name === 'logs' ? 'logsPath' : 'screenshotsPath'] = item.path;
      }
    }
    messages.push(label+'　'+message);
  }
  return {patch,key,messages};
}

function bindKeyInput(input, button, save) {
  button.onclick = () => beginKeyCapture(input, button, {
    singleKey: true,
    isModifier: () => false,
    convert: screenshotKeys.fromEvent,
    onCaptured(code) {
      showKey(input, code);
      if (save) void save();
      else input.dispatchEvent(new Event('key-captured'));
    },
  });
}

export function initGameInputUI({ api, openSettings, openDir, getConfig, openRoom, autoSetup = true }) {
  const setup = $('game-input-setup');
  const banner = $('game-input-banner');
  const key = $('set-game-shot-key');
  const enabled = $('set-experimental-shot');
  const min = $('set-experimental-shot-min');
  const max = $('set-experimental-shot-max');
  const error = $('setup-error');
  let health, healthSignature, dismissed, noticeSignature;
  let keyRevision = 0;
  let setupOffered = false;
  const laterKey = 'sunmap.gameInputLater';
  let later = false;
  try { later = localStorage.getItem(laterKey) === '1'; } catch {}
  const complete = mountTutorials(getConfig(), () => showSetup(health));

  const setupKey = $('setup-shot-key');
  bindKeyInput(key, $('set-game-shot-key-capture'), saveKey);
  bindKeyInput(setupKey, $('setup-shot-key-capture'));
  async function checkConflict(input) {
    const output = $(input === setupKey ? 'setup-conflict-result' : 'shot-conflict-result');
    const code = input.dataset.code || DEFAULT_KEY;
    const sequence = output.sequence = (output.sequence || 0) + 1;
    output.textContent = '正在检测按键冲突…';
    const result = await api.checkScreenshotConflict(code).catch(() => null);
    if (sequence !== output.sequence) return;
    if ((input.dataset.code || DEFAULT_KEY) !== code) {
      output.textContent = '';
      return;
    }
    output.textContent = result?.message || '无法检测按键占用';
    output.classList.toggle('bad', result?.state !== 'free');
  }
  $('shot-conflict-check').onclick = () => checkConflict(key);
  setupKey.addEventListener('key-captured', () => void checkConflict(setupKey));
  function applySetup(snapshot) {
    for (const name of ['logs', 'shots']) {
      const value = snapshot?.[name];
      $(`setup-${name}`).value = value?.path || '';
      const status = $(`setup-${name}-status`);
      status.textContent = statusText[value?.status || 'unset'];
      status.classList.toggle('warn', value?.status !== 'ok');
    }
    showKey(setupKey, snapshot?.key);
  }

  const cleanup = $('setup-delete');
  let watching = false, located = false;
  function verify(snapshot) {
    const readable = snapshot?.shots.status === 'ok' && snapshot?.logs.status === 'ok';
    for (const [id, ok, yes, no] of [
      ['readable', readable, '目录可读', '检查目录'],
      ['watching', watching, '截图监听中', '等待监听'],
      ['coordinate', located, '已收到坐标', '等待局内截图'],
    ]) {
      const el = $('setup-' + id);
      el.textContent = (ok ? '✓ ' + yes : '○ ' + no);
      el.classList.toggle('ready', ok);
    }
  }
  cleanup.onchange = async () => {
    cleanup.disabled = true;
    try {
      const cfg = await api.setConfig({ autoDeleteScreenshots: cleanup.checked });
      getConfig().autoDeleteScreenshots = cleanup.checked = cfg.autoDeleteScreenshots;
      $('set-auto-delete').checked = cleanup.checked;
    } catch (problem) {
      cleanup.checked = !cleanup.checked;
      error.textContent = problem.message;
    } finally { cleanup.disabled = false; }
  };
  async function detectMissingPaths() {
    const found = await api.scanGameInput();
    const patch = {};
    if (!health?.logs.path && found.logsPath) patch.logsPath = found.logsPath;
    if (!health?.shots.path && found.screenshotsPath) patch.screenshotsPath = found.screenshotsPath;
    if (Object.keys(patch).length) await api.setConfig(patch);
    await check();
  }
  function bindDetection(prefix,button,shotKey,dialog) {
    const status = $(prefix+'-detection');
    const inputs = {logs:$(prefix+'-logs'),shots:$(prefix+'-shots'),key:shotKey};
    const read = ()=>({logs:inputs.logs.value,shots:inputs.shots.value,key:shotKey.dataset.code});
    let pending;
    for (const [name,input] of Object.entries(inputs)) {
      input.addEventListener('input',()=>pending?.add(name));
      const edit = name === 'key' ? $(shotKey.id+'-capture') : $(input.id+'-pick');
      edit.addEventListener('click',()=>pending?.add(name));
    }
    if (prefix === 'set') {
      $('set-confirm-shot-key').addEventListener('click',()=>pending?.add('key'));
      $('set-game-shot-key-capture').addEventListener('click',()=>{ keyRevision++; });
    }
    dialog.addEventListener('close',()=>{
      pending = null;
      status.hidden = true;
      button.disabled = false;
    });
    button.onclick = async () => {
      const before = read(), edited = pending = new Set();
      const current = ()=>dialog.open && pending === edited;
      button.disabled = true;
      status.hidden = false;
      status.textContent = '正在检查游戏目录和已保存的截图键…';
      try {
        const found = await api.scanGameInput(true);
        if (!current()) return;
        const {patch,key:detected,messages} = detectionChanges(found,before,read(),edited);
        if (detected) {
          showKey(shotKey,detected);
          void checkConflict(shotKey);
          if (prefix === 'set') {
            keyRevision++;
            $('set-confirm-shot-key').closest('details').open = true;
            messages.push('核对后点击「确认截图键」保存。');
          }
        }
        if (Object.keys(patch).length) {
          const saved = await api.setConfig(patch);
          if (!current()) return;
          for (const [name,field] of [['logs','logsPath'],['shots','screenshotsPath']]) {
            if (patch[field] && !edited.has(name) && inputs[name].value === before[name]) {
              inputs[name].value = saved[field];
              getConfig()[field] = saved[field];
              if (name==='logs') $('set-logs-need').hidden = !!saved[field];
            }
          }
          await check();
        }
        if (!current()) return;
        if (prefix === 'setup' && health?.logs.status === 'ok' && health.shots.status === 'ok') {
          inputs.logs.dispatchEvent(new Event('directories-ready',{bubbles:true}));
        }
        status.replaceChildren(...messages.map(text=>{
          const line = document.createElement('div');
          line.textContent = text;
          return line;
        }));
      } catch {
        if (current()) status.textContent = '检测或保存失败，请检查目录权限，也可以手动选择目录和捕获截图键。';
      } finally {
        if (pending === edited) {
          pending = null;
          button.disabled = false;
        }
      }
    };
  }
  bindDetection('setup',$('setup-rescan'),setupKey,setup);
  bindDetection('set',$('set-detect-input'),key,$('settings-dialog'));

  function showSetup(snapshot) {
    if (setup.open) return;
    applySetup(snapshot);
    cleanup.checked = !!getConfig().autoDeleteScreenshots;
    verify(snapshot);
    $('setup-share-pos').checked = getConfig().room?.sharePos !== false;
    $('setup-room').checked = false;
    error.textContent = '';
    setup.showModal();
    setup.scrollTop = 0;
  }

  const guide = $('auto-shot-guide');
  const start = $('auto-shot-enable');
  const manual = $('auto-shot-manual');
  const feedback = $('auto-shot-feedback');
  let guideConfig = getConfig(), inRaid = false, lastDescription = '';
  // 目录检查可能完全没变，战局、开关和间隔仍会独立更新。
  function renderGuide() {
    if (!autoSetup) return;
    const description = screenshotGuideText(health, guideConfig, inRaid);
    if (description === lastDescription) return;
    lastDescription = description;
    guide.classList.toggle('hidden', !description);
    $('auto-shot-description').textContent = description;
    feedback.textContent = '';
    start.textContent = health?.key ? '开启自动截图' : '确认截图键';
  }
  async function chooseScreenshotMode(automatic) {
    if (!lastDescription || start.disabled) return;
    const code = health.key;
    if (automatic && !code) return $('game-input-settings').click();
    start.disabled = manual.disabled = true;
    try {
      if (automatic) {
        feedback.textContent = '正在检查截图键…';
        const conflict = await api.checkScreenshotConflict(code);
        if (!lastDescription || health.key !== code) return;
        if (conflict?.state !== 'free') {
          feedback.textContent = (conflict?.message || '截图键检查失败。') + ' 请在设置中核对后重试。';
          return;
        }
        feedback.textContent = '';
        // 沿用设置页的主进程授权，取消确认和选择手动都只记住这次选择。
        if (await api.setExperimentalScreenshot(true, code)) {
          enabled.checked = true;
          guideConfig = { ...guideConfig, experimentalScreenshot: true };
          return;
        }
        if (!lastDescription || health.key !== code) return;
      }
      guideConfig = await api.setConfig({ experimentalScreenshotGuideSeen: true });
    } catch (problem) {
      feedback.textContent = problem.message;
    } finally {
      start.disabled = manual.disabled = false;
      renderGuide();
    }
  }
  start.onclick = () => chooseScreenshotMode(true);
  manual.onclick = () => chooseScreenshotMode(false);

  function update(next, state) {
    if (state) {
      if (state.shotWatcherStatus) watching = state.shotWatcherStatus.state === 'watching';
      if ('position' in state) located = Boolean(state.position && state.positionAt);
    }
    if (state?.config) guideConfig = state.config;
    if (state?.raidActive !== undefined) inRaid = state.raidActive;
    if (next) health = next;
    renderGuide();
    if (setup.open) verify(next || health);
    if (!next) return;
    const signature = JSON.stringify(next);
    if (signature === healthSignature) return;
    if (setup.open) {
      const saved = setupKey.dataset.code;
      applySetup(next);
      showKey(setupKey, saved);
    }
    healthSignature = signature;
    $('set-game-input-status').textContent = healthText(next);

    const invalid = [];
    if (next.logs.status !== 'ok') invalid.push(`日志目录${next.logs.status === 'unreadable' ? '无法读取' : '未找到'}`);
    if (next.shots.status !== 'ok') invalid.push(`截图目录${next.shots.status === 'unreadable' ? '无法读取' : '未找到'}`);
    const activity = next.activity?.issue === 'no-shots'
      ? '日志显示已进场约两分钟，尚未发现新截图。可试按游戏截图键并检查截图目录。'
      : next.activity?.issue === 'no-raid' ? '已收到多张定位截图，日志尚未识别到战局。可检查游戏日志目录。' : '';
    const resume = later && !next.setupDone;
    $('game-input-settings').textContent = resume ? '继续设置' : '前往设置';
    const message = resume ? '首次设置尚未完成，请确认游戏目录和截图键。' : invalid.length ? invalid.join('、') + '，请检查设置。' : activity;
    noticeSignature = resume ? 'setup' : invalid.length ? JSON.stringify([next.logs, next.shots])
      : JSON.stringify(next.activity);
    if (!message) dismissed = null;
    banner.classList.toggle('hidden', !autoSetup || (!next.setupDone && !resume) || !message || noticeSignature === dismissed);
    $('game-input-notice').textContent = message;
    $('game-input-open-shots').hidden = next.shots.status !== 'ok';

    if (autoSetup && !later && !next.setupDone && !setupOffered) {
      setupOffered = true;
      if (!$('settings-dialog').open) showSetup(next);
    }
  }

  async function check() { update(await api.checkGameInput()); }

  for (const name of ['logs', 'shots']) {
    $(`setup-${name}-pick`).onclick = async () => {
      try {
        const field = $(`setup-${name}`);
        const picked = await api.pickFolder({ title: name === 'logs' ? '选择游戏日志目录' : '选择截图目录', defaultPath: field.value });
        if (picked?.error) throw new Error(picked.error);
        if (!picked?.path) return;
        const problem = directoryError(name, picked.path);
        if (problem) throw new Error(problem);
        await api.setConfig({ [name === 'logs' ? 'logsPath' : 'screenshotsPath']: picked.path });
        await check();
        if (health.shots.status === 'ok' && health.logs.status === 'ok') {
          field.dispatchEvent(new Event('directories-ready'));
        }
        error.textContent = '';
      } catch (problem) { error.textContent = problem.message; }
    };
  }

  async function closeSetup(confirm) {
    try {
      if (!confirm) {
        setup.close();
        if (health && !health.setupDone) {
          later = true;
          try { localStorage.setItem(laterKey, '1'); } catch {}
          healthSignature = dismissed = null;
          update(health);
        }
        return;
      }
      const patch = { gameInputSetupDone: true };
      for (const name of ['shots', 'logs']) {
        const value = health?.[name];
        const problem = directoryError(name, value?.path);
        if (problem || value.status !== 'ok') {
          error.textContent = problem || statusText[value.status];
          return;
        }
      }
      patch.gameScreenshotKey = setupKey.dataset.code || DEFAULT_KEY;
      patch.room = { sharePos: $('setup-share-pos').checked };
      const result = await api.setConfig(patch);
      if (!result.gameScreenshotKey) {
        error.textContent = '请捕获有效截图键，例如 PrintScreen、F8、P 或 1。';
        return;
      }
      setup.close();
      later = false;
      try { localStorage.removeItem(laterKey); } catch {}
      getConfig().room = result.room;
      complete('setup');
      setup.dispatchEvent(new Event('setup-saved'));
      if ($('setup-room').checked) openRoom();
      await check();
    } catch (problem) { error.textContent = problem.message; }
  }
  $('setup-confirm').onclick = () => closeSetup(true);
  $('setup-later').onclick = () => closeSetup(false);
  setup.addEventListener('submit', event => {
    event.preventDefault();
    void closeSetup(true);
  });
  setup.addEventListener('cancel', event => {
    event.preventDefault();
    void closeSetup(false);
  });
  $('game-input-settings').onclick = () => {
    if (later && !health?.setupDone) return showSetup(health);
    openSettings();
    const target = $(health?.logs.status !== 'ok' ? 'set-logs' : health?.shots.status !== 'ok' ? 'set-shots' : 'set-game-shot-key');
    revealSetting(target);
    target.focus();
  };
  $('game-input-open-shots').onclick = () => openDir(health.shots.path);
  $('game-input-dismiss').onclick = () => {
    dismissed = noticeSignature;
    banner.classList.add('hidden');
  };
  const checkButton = $('set-check-game-input');
  checkButton.onclick = async () => {
    const status = $('set-game-input-status');
    const title = checkButton.textContent;
    checkButton.disabled = true;
    checkButton.textContent = '检查中…';
    status.textContent = '正在读取日志目录、截图目录和已保存的截图键…';
    void checkConflict(key);
    try {
      const next = await api.checkGameInput();
      update(next);
      // 后台巡检会跳过相同快照，手动检查仍需明确回执，并避免把旧目录的结果报给尚未保存的新路径。
      const result = describeInputCheck(next, { logs: $('set-logs').value.trim(),
        shots: $('set-shots').value.trim(), key: key.dataset.code }, watching);
      status.textContent = '检查完成 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' · ' + result;
    } catch (problem) {
      status.textContent = '检查失败，请重试。' + (problem.message || '');
    } finally {
      checkButton.textContent = title;
      checkButton.disabled = false;
    }
  };
  $('set-open-game-setup').onclick = async () => {
    const status = $('set-game-input-status');
    try {
      await detectMissingPaths();
      $('settings-dialog').close();
      showSetup(health);
    } catch (problem) { status.textContent = problem.message; }
  };
  async function saveKey() {
    void checkConflict(key);
    const status = $('set-game-input-status');
    try {
      const result = await api.setConfig({ gameScreenshotKey: key.dataset.code || DEFAULT_KEY });
      await check();
      if (!result.gameScreenshotKey) status.textContent = '请捕获有效截图键，例如 PrintScreen、F8、P 或 1。';
      else showKey(key, result.gameScreenshotKey);
    } catch (problem) {
      showKey(key, health?.key);
      status.textContent = problem.message;
    }
  }
  $('set-confirm-shot-key').onclick = saveKey;
  $('set-experimental-shot').onchange = async () => {
    const status = $('set-experimental-shot-status');
    enabled.disabled = true;
    status.textContent = '';
    try {
      enabled.checked = await api.setExperimentalScreenshot(enabled.checked);
      if (!enabled.checked && !health?.key) status.textContent = '请先确认游戏内截图键。';
    } catch (problem) {
      enabled.checked = false;
      status.textContent = problem.message;
    } finally { enabled.disabled = false; }
  };
  async function saveInterval() {
    try {
      const result = await api.setConfig({ experimentalScreenshotMin: min.valueAsNumber, experimentalScreenshotMax: max.valueAsNumber });
      min.value = result.experimentalScreenshotMin;
      max.value = result.experimentalScreenshotMax;
    } catch (problem) { $('set-experimental-shot-status').textContent = problem.message; }
  }
  min.onchange = max.onchange = saveInterval;
  return {
    update,
    openSettings(config) {
      // 设置页可能尚在读取上次保存的截图键，此时用户已完成检测或开始捕获。
      const revision = ++keyRevision;
      showKey(key, config.gameScreenshotKey);
      $('shot-conflict-result').textContent = '';
      api.getConfig().catch(() => config).then(current => {
        if (revision === keyRevision) showKey(key, current.gameScreenshotKey);
        enabled.checked = current.experimentalScreenshot === true;
        min.value = current.experimentalScreenshotMin ?? 6;
        max.value = current.experimentalScreenshotMax ?? 10;
      });
      $('set-logs').value = health?.logs.path ?? config.logsPath ?? '';
      $('set-shots').value = health?.shots.path ?? config.screenshotsPath ?? '';
      if (health) $('set-game-input-status').textContent = healthText(health);
      void check().catch(() => {});
    },
  };
}
