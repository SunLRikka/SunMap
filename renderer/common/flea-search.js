// 游戏粘贴时会吞掉括号，拼起来的「耳机橄榄」并不是物品名的连续片段。
// 以实测可粘贴的 20 个字符为上限，不假定斜杠等标点具有通配符语义。
const clean = text => String(text ?? '').replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
  .replace(/\s+/g, ' ').trim().replace(/\s+(?:默认|Default)$/i, '').trim();
const parts = name => name.split(/[（()）【】\[\]]/u).map(s => s.trim()).filter(Boolean);

export function fleaSearchTerm(item) {
  const name = clean(item.name || item.nameEn || item.short || item.id);
  const chunks = parts(name);
  if (name.length <= 20 && chunks[0] === name) return name;
  const short = clean(item.short);
  if (short.length >= 4 && short.length <= 20 && chunks.some(s => s.includes(short))) return short;
  const main = chunks.find(s => s.length >= 4) || chunks[0] || name;
  if (main.length <= 20) return main;
  // 尽量在词间断开，不要把最后一个英文型号切成半个单词。
  const cut = main.lastIndexOf(' ', 20);
  return main.slice(0, cut >= 10 ? cut : 20).trim();
}

export function fleaCopyHint(term) {
  return '复制搜索词 · ' + term + '（Shift + 单击复制全名）';
}
