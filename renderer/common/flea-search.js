// 跳蚤至少输入三个字符才搜索。用 / 分段可保留括号内的配色，避免粘贴后变成「耳机橄榄」。
const limit = 20;
const clean = text => String(text ?? '').replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
  .replace(/\s+/g, ' ').trim().replace(/\s+(?:默认|Default)$/i, '').trim();
const searchable = name => name.replace(/[^\p{L}\p{N} .\/-]+/gu, '/')
  .replace(/(?: *\/ *)+/g, '/').replace(/^[ ./-]+|[ ./-]+$/g, '');

function prefix(text, room) {
  if (text.length <= room) return text;
  const cut = Math.max(text.lastIndexOf(' ', room), text.lastIndexOf('/', room));
  return text.slice(0, cut >= room / 2 ? cut : room).replace(/[ ./-]+$/, '');
}

export function fleaSearchTerm(item) {
  const full = clean(item.name || item.nameEn || item.short || item.id);
  const name = searchable(full);
  if (!name) return '';
  if (name.length <= limit) return name.padEnd(3, '/');

  // 右上角简称未必能直接搜到，例如「显卡」并不连续出现在「显示卡」中。
  // 名称过长时优先留下型号和最后一段规格，型号也要能在全名中找到。
  // 只把末尾括号看作规格。12/70 的斜线是口径的一部分。
  const suffix = full.match(/[（(]([^()（）]+)[）)]$/);
  const spec = suffix && searchable(suffix[1]);
  const variant = spec && spec.length < limit / 2 && name.endsWith('/' + spec) ? '/' + spec : '';
  const base = name.slice(0, name.length - variant.length);
  const room = limit - variant.length;
  // 弹药包既有简称与全名不符的情况，也有 BP、BT 这类只有两个字母的型号。
  const ammo = base.match(/^(\S+)\s+(.+?)\s*弹药包$/);
  if (ammo && ammo[2].length <= room) {
    const model = ammo[2].length < 3 && ammo[1].length + 1 + ammo[2].length <= room
      ? ammo[1] + ' ' + ammo[2] : ammo[2];
    return (model + variant).padEnd(3, '/');
  }
  const short = searchable(clean(item.short));
  const at = base.indexOf(short);
  if (short.length >= 3 && short.length <= room && at >= 0) {
    // 保留组合型号前缀，如 TW EXFIL 版与普通版可能使用相同的耳机简称和配色。
    const before = base.slice(0, at).trim().split(' ');
    const extra = before.length > 1 && before[0];
    const model = extra && extra.length + 1 + short.length <= room ? extra + '/' + short : short;
    return model + variant;
  }
  return (prefix(base, room) + variant).padEnd(3, '/');
}

export function fleaCopyHint(term) {
  return '复制搜索词 · ' + term + '（Shift + 单击复制全名）';
}
