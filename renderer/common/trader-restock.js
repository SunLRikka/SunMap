import * as contract from './restock-contract.js';
import { defaultSound, importClip, playRestock, saveClips, stopPreview } from './restock-audio.js';
const { DEFAULT_LEAD, MAX_LEAD, SOUNDS, DEFAULT_VOLUME } = globalThis.SunMapRestock || contract.default;

export function restockCountdown(nextAt, now = Date.now()) {
  if (!Number.isFinite(nextAt) || nextAt <= now) return '--:--:--';
  const seconds = Math.ceil((nextAt - now) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
}

const bell = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 6-2.5 8h17C20.5 15 18 15 18 9ZM10 20a2.3 2.3 0 0 0 4 0"/>' +
  '<path class="bell-ring" d="M2 8q0-3 2-5m18 5q0-3-2-5"/></svg>';

export const restockTimer = '<div class="restock-timer"><span role="timer" aria-label="补货倒计时">--:--:--</span>' +
  '<button class="restock-bell" type="button" aria-haspopup="dialog" aria-label="补货提醒" disabled>' + bell + '</button></div>';

export function restockPanel(traders) {
  return '<trader-restocks><div class="restock-heading"><strong>商人</strong>' +
    '<button type="button" data-restock-all aria-haspopup="dialog" disabled>' + bell + '补货提醒与音效</button>' +
    '</div>' + traders + '</trader-restocks>';
}

function reminderText({ enabled, leadMinutes }) {
  return !enabled ? '未开启补货提醒' : leadMinutes ? '补货前 ' + leadMinutes + ' 分钟提醒' : '补货时提醒';
}

function editRestocks(rows, label, mode, volume, save) {
  // 放到角色表单之外，避免设置页自动保存角色或资料库丢失尚未提交的草稿。
  const dialog = document.createElement('dialog');
  dialog.className = 'restock-dialog';
  dialog.setAttribute('aria-label', '商人补货提醒');
  dialog.innerHTML = '<form><h2></h2><p>勾选后在当前模式提醒一次，提前 0 分钟表示到点提醒。没有倒计时的商人会等下一次同步。</p>' +
    '<label class="restock-volume">补货音量<input type="range" min="0" max="100"><output></output></label>' +
    '<p>音量为 0 时只发文字。可导入 2 MB 以内的 MP3、WAV 或 OGG，只在本机保存前 3 秒。</p>' +
    '<fieldset></fieldset><footer><span role="alert"></span>' +
    '<button type="button" data-cancel>取消</button><button type="submit">保存</button></footer></form>';
  const form = dialog.querySelector('form');
  form.querySelector('h2').textContent = '补货提醒 · ' + label;
  const fieldset = form.querySelector('fieldset');
  const error = form.querySelector('[role=alert]');
  const slider = form.querySelector('[type=range]');
  slider.value = volume;
  slider.oninput = () => { form.querySelector('output').value = slider.value + '%'; };
  slider.oninput();
  const cancel = form.querySelector('[data-cancel]'), submit = form.querySelector('[type=submit]');
  const clips = new Map();
  let pending = 0;
  const fields = rows.map(({ id, name, settings }) => {
    const row = document.createElement('div');
    row.className = 'restock-choice';
    row.innerHTML = '<label><input type="checkbox"><strong></strong></label>' +
      '<label>提前 <input type="number" required min="0" max="' + MAX_LEAD + '" step="1"> 分钟</label>' +
      '<div class="restock-sound"><select></select><button type="button" data-listen>试听</button>' +
      '<button type="button" data-import>导入</button><input type="file" accept=".mp3,.wav,.ogg" hidden></div>';
    row.querySelector('strong').textContent = name;
    const [check, minutes] = row.querySelectorAll('input');
    check.checked = settings.enabled;
    minutes.setAttribute('aria-label', name + '提前提醒分钟数');
    minutes.value = settings.leadMinutes;
    minutes.disabled = !check.checked;
    check.onchange = () => { minutes.disabled = !check.checked; };
    const sound = row.querySelector('select');
    const listen = row.querySelector('[data-listen]');
    const file = row.querySelector('[type=file]');
    const pick = row.querySelector('[data-import]');
    sound.setAttribute('aria-label', name + '补货音效');
    listen.setAttribute('aria-label', '试听' + name + '补货音效');
    pick.setAttribute('aria-label', '导入' + name + '补货音效');
    sound.add(new Option('默认 · ' + SOUNDS[defaultSound(id)], 'default'));
    for (const [key, text] of Object.entries(SOUNDS)) {
      if (key !== defaultSound(id)) sound.add(new Option(text, key));
    }
    sound.add(new Option('仅文字', 'mute'));
    if (settings.sound === 'custom') sound.add(new Option('本地音效', 'custom'));
    sound.value = settings.sound || 'default';
    sound.onchange = () => { stopPreview(); error.textContent = ''; };
    listen.onclick = async () => {
      try {
        error.textContent = await playRestock({ mode, volume:slider.valueAsNumber, sounds:[
          { id, sound:sound.value, clip:sound.value === 'custom' ? clips.get(id) : null },
        ] }, true) || name + ' · ' + sound.selectedOptions[0].text + ' · ' + slider.value + '%';
      } catch { error.textContent = '试听失败，请检查音频输出设备。'; }
    };
    pick.onclick = () => file.click();
    file.onchange = async () => {
      const selected = file.files[0];
      if (!selected) return;
      file.value = '';
      pending++;
      submit.disabled = pick.disabled = true;
      try {
        const data = await importClip(selected);
        clips.set(id,data);
        if (!sound.querySelector('[value=custom]')) sound.add(new Option('本地音效', 'custom'));
        sound.value = 'custom';
        error.textContent = name + ' · 已载入 ' + (data.length / 24000).toFixed(1) + ' 秒，保存后生效。';
      } catch (e) { error.textContent = e.name === 'Error' ? e.message : '无法读取音频，请换一个文件。'; }
      finally { pick.disabled = false; submit.disabled = --pending > 0; }
    };
    fieldset.append(row);
    return { id, settings, check, minutes, sound };
  });
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (cancel.disabled) event.preventDefault(); };
  dialog.onclose = () => { stopPreview(); dialog.remove(); };
  dialog.onkeydown = event => event.stopPropagation();
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const patch = {};
    const imports = [];
    for (const { id, settings, check, minutes, sound } of fields) {
      const enabled = check.checked;
      const leadMinutes = enabled ? minutes.valueAsNumber : settings.leadMinutes;
      const changed = sound.value !== (settings.sound || 'default') || (sound.value === 'custom' && clips.has(id));
      if (sound.value === 'custom' && clips.has(id)) imports.push([id,clips.get(id)]);
      if (enabled !== settings.enabled || leadMinutes !== settings.leadMinutes || changed) {
        patch[id] = { enabled, leadMinutes, ...(changed && {sound:sound.value}) };
      }
    }
    const nextVolume = slider.valueAsNumber;
    if (!Object.keys(patch).length && nextVolume === volume) return dialog.close();
    slider.disabled = fieldset.disabled = cancel.disabled = submit.disabled = true;
    error.textContent = '';
    try {
      await saveClips(mode,imports);
      await save(patch,nextVolume !== volume ? nextVolume : undefined);
      dialog.close();
    } catch {
      error.textContent = '保存失败，请重试。';
      slider.disabled = fieldset.disabled = cancel.disabled = submit.disabled = false;
    }
  };
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

// 资料库跳到技能详情时会暂存整张角色表单，返回时重新挂接。设置页则可能只隐藏分页。
globalThis.customElements?.define('trader-restocks', class extends HTMLElement {
  bind(api, mode, label) {
    if (!api.onTraderRestocks) return;
    this.api = api;
    this.mode = mode;
    this.label = label;
    if (this.isConnected) this.connectedCallback();
  }
  connectedCallback() {
    if (!this.api) return;
    const dialog = this.closest('dialog'), panel = this.closest('[data-settings-panel]');
    const sync = () => {
      if ((dialog && !dialog.open) || panel?.hidden) this.stop();
      else if (!this.cleanup) this.start();
    };
    this.observer = new MutationObserver(sync);
    if (dialog) this.observer.observe(dialog, { attributes:true, attributeFilter:['open'] });
    if (panel) this.observer.observe(panel, { attributes:true, attributeFilter:['hidden'] });
    sync();
  }
  disconnectedCallback() {
    this.observer?.disconnect();
    this.stop();
  }
  stop() {
    this.cleanup?.();
    this.cleanup = null;
  }
  start() {
    const { mode, api } = this;
    const all = this.querySelector('[data-restock-all]');
    const rows = [...this.querySelectorAll('.trader-tile')].map(tile => ({
      id:tile.dataset.trader, name:tile.querySelector('strong').textContent,
      timer:tile.querySelector('[role=timer]'), button:tile.querySelector('.restock-bell'),
    }));
    let closed = false, dialog, revision = 0, volume = DEFAULT_VOLUME;
    const tick = () => {
      const now = Date.now();
      for (const row of rows) {
        const at = row.settings?.nextAt > now ? row.settings.nextAt : null;
        const time = restockCountdown(at, now);
        if (row.timer.textContent !== time) row.timer.textContent = time;
        if (row.titleAt !== at) {
          row.titleAt = at;
          row.timer.title = at ? '预计补货时间 ' + new Date(at).toLocaleTimeString() : '暂未获取下次补货时间';
        }
      }
    };
    function update(data) {
      if (closed || data?.mode !== mode || !data.traders) return;
      revision++;
      volume = data.volume ?? DEFAULT_VOLUME;
      for (const row of rows) {
        row.settings = data.traders[row.id] || { enabled:false, leadMinutes:DEFAULT_LEAD };
        row.button.disabled = false;
        row.button.dataset.enabled = String(row.settings.enabled);
        row.button.title = row.name + ' · ' + reminderText(row.settings) +
          (row.settings.enabled && (!volume || row.settings.sound === 'mute') ? ' · 仅文字' : '');
        row.button.setAttribute('aria-label', row.button.title);
      }
      all.disabled = false;
      all.title = '设置商人补货提醒、音量与试听';
      all.lastChild.textContent = '补货提醒与音效';
      tick();
    }
    const open = selection => {
      if (dialog?.open) return;
      dialog = editRestocks(selection, this.label, mode, volume, async (patch, nextVolume) => {
        const before = revision;
        const result = await api.saveTraderRestocks(mode, patch, nextVolume);
        if (result?.mode !== mode || !result.traders) throw Error('保存失败');
        if (before === revision) update(result);
      });
    };
    const load = async () => {
      all.disabled = true;
      try {
        const initial = await api.getTraderRestocks(mode);
        // 窗口间广播可能比初次读取更快到达，不能回退到旧开关。
        if (!revision) update(initial);
        if (!closed && !revision) throw Error('读取失败');
      } catch {
        if (closed || revision) return;
        all.disabled = false;
        all.lastChild.textContent = '重试补货提醒';
        all.title = '读取失败，点击重试';
      }
    };
    all.onclick = () => revision ? open(rows) : load();
    for (const row of rows) {
      row.button.disabled = true;
      row.button.onclick = () => open([row]);
    }
    const unsubscribe = api.onTraderRestocks(update);
    const timer = setInterval(tick, 1000);
    this.cleanup = () => {
      closed = true;
      clearInterval(timer);
      unsubscribe();
      dialog?.close();
      all.onclick = null;
      for (const row of rows) row.button.onclick = null;
    };
    load();
  }
});
