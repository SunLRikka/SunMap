(function () {
// 陪伴表情跟用途和实际价值走，不能由同屏有几个物品决定。
function pointerArt(value, effect) {
  if (effect === 'need') return 'checklist';
  if (value >= 150000) return 'ruby';
  if (effect === 'keep') return 'chest';
  return value >= 30000 ? 'coin' : 'peek';
}

function pointerMascot(art) {
  const img = document.createElement('img');
  img.className = 'item-pointer-mascot';
  img.src = './mascots/' + art + '.png';
  img.alt = '';
  img.draggable = false;
  return img;
}

const api = { pointerArt, pointerMascot };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.SunMapPointer = api;
})();
