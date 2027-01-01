// F3 的独立文档也会内嵌这个函数。先分配带勾库存，余量才可用于普通需求。
function stockProgress(iv, options = {}) {
  const n = v => Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(Number(v) || 0)));
  const required = n(iv.totalRequired), gold = Math.min(required, n(iv.firRequired));
  const any = required - gold, total = n(iv.total);
  const goldHeld = Math.min(total, gold, n(iv.fir));
  const anyHeld = Math.min(any, total - goldHeld);
  const held = goldHeld + anyHeld, missing = required - held;
  const fmt = v => v.toLocaleString('en-US');
  const unit = options.rub ? ' ₽' : '';
  const segment = (cls, have, need) => need ? '<span class="'+cls+'" style="flex:'+need+'"><i style="width:'+(have / need * 100)+'%"></i></span>' : '';
  const caption = options.ocr ? '收集 ' : '';
  const value = caption + fmt(options.uncapped ? total : held) + ' / ' + fmt(required) + unit;
  const hint = missing ? '还缺 ' + fmt(missing) + unit : (options.ocr ? '已集齐' : '已满足');
  return '<div class="'+(options.ocr ? 'need inventory' : 'stock-progress')+(missing ? '' : ' complete')+'">'+
    '<div class="stock-split"><span>'+value+'</span>'+(options.ocr ? '<span>'+hint+'</span>' : '')+'</div>'+
    '<div class="stock-bar" role="progressbar" aria-valuenow="'+held+'" aria-valuemax="'+required+'" aria-label="'+value+'">'+
    segment('fir',goldHeld,gold)+segment('any',anyHeld,any)+'</div>'+
    (gold ? '<div class="stock-split"><span class="fir">带√ '+fmt(goldHeld)+' / '+fmt(gold)+'</span>'+
      (any ? '<span class="any">不限 '+fmt(anyHeld)+' / '+fmt(any)+'</span>' : '')+'</div>' : '')+
    (!options.ocr && !options.compact && missing ? '<div class="stock-gap">'+hint+'</div>' : '')+'</div>';
}
if (typeof module !== 'undefined' && module.exports) module.exports = stockProgress;
else globalThis.SunMapStockProgress = stockProgress;
