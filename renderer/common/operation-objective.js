// 同一对图标会被 OCR 分行，也会粘到正文。只在击杀动词前识别，避免吞掉型号、数量或限制。
function operationIcons(value) {
  let squadShared = false;
  const goal = String(value ?? '').replace(/^[ \t]*(?:(💯\uFE0F?|👥\uFE0F?|小队共享|8(?=\s*[田日]))\s*)?(?:[田日回Q〇○⊕⨁🎯]\uFE0F?\s*)?(?=消灭|击杀|淘汰)/gmu,
    (_match, group) => { if (group) squadShared = true; return ''; });
  return { goal, squadShared };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { operationIcons };
else globalThis.AquaOperationIcons = { operationIcons };
