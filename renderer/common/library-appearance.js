export function applyAppearance(root, config = {}) {
  const size = config.libraryFontSize;
  root.dataset.libraryTheme = config.libraryTheme === 'wiki' ? 'wiki' : 'dark';
  root.style.setProperty('--library-font-size', (Number.isInteger(size) && size >= 12 && size <= 40 ? size : 14) + 'px');
}

export function bindAppearance(root, theme, size, save) {
  let current = {};
  function sync(config) {
    for (const key of ['libraryTheme', 'libraryFontSize']) {
      if (Object.hasOwn(config, key)) current = { ...current, [key]: config[key] };
    }
    applyAppearance(root, current);
    theme.value = root.dataset.libraryTheme;
    if (size) size.value = parseInt(root.style.getPropertyValue('--library-font-size'), 10);
  }
  async function change(patch) {
    const previous = current;
    sync(patch);
    const pending = current;
    try { await save(patch); }
    catch (error) {
      if (current === pending) sync(previous);
      appDialog.alert(error.message);
    }
  }
  theme.addEventListener('change', () => change({ libraryTheme: theme.value }));
  size?.addEventListener('input', () => {
    if (size.validity.valid && Number.isInteger(size.valueAsNumber)) change({ libraryFontSize: size.valueAsNumber });
  });
  size?.addEventListener('change', () => sync(current));
  return sync;
}
