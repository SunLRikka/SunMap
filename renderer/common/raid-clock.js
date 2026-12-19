let deadline, alertAt, ended, timer;
function render() {
  const el = document.getElementById('raid-clock');
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const warning = alertAt && Date.now() - alertAt < 15000;
  el.hidden = !deadline;
  el.style.color = warning ? '#ff755d' : '#ffd280';
  el.textContent = deadline ? (warning ? '快撤不掉！ ' : '') + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '';
}

export function updateRaidClock(state, view) {
  if (deadline !== state.raidDeadline || alertAt !== state.raidWarning) {
    deadline = state.raidDeadline;
    alertAt = state.raidWarning;
    clearInterval(timer);
    render();
    if (deadline) timer = setInterval(render, 500);
  }
  if (!state.position && state.raidEndedAt && state.raidEndedAt !== ended && view.px) {
    ended = state.raidEndedAt;
    const { minX, minY, width, height } = view.px;
    view.setViewport({ cx: minX + width / 2, cy: minY + height / 2, scale: view.refScale });
  }
  if (!state.position && state.trail && (view.trail?.length || state.trail.length)) view.setTrail(state.trail);
}
