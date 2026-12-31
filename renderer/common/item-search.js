import { foldText } from './search-fold.js';

export const ITEM_SEARCH_KEYS = ['name', 'short', 'id', 'nameEn', 'shortEn'];

export function queryTokens(raw) {
  return String(raw == null ? '' : raw).split(/\s+/).filter(Boolean).map(foldText);
}
// q = queryTokens() 的结果（折叠过的词数组）；也兼容直接传折叠好的整串（老用法）
export function matchText(text, q) {
  const t = foldText(text);
  if (!q || !q.length) return true;
  if (typeof q === 'string') return t.indexOf(q) >= 0;
  for (const w of q) if (t.indexOf(w) < 0) return false;
  return true;
}

/**
 * 每件物品折叠后的字段缓存。
 *
 * **为什么要缓存**：物品页每件物品要拿 5 个字段去试（name / short / id / nameEn / shortEn），
 * 5498 件 × 5 = **每次按键约 2.7 万次 `foldText`**（NFKC + 两轮正则 + 转小写）。
 * 实测资料库搜索一次输入最长帧 26ms，光折叠就占 12ms 左右 —— 用户报："搜索逻辑会导致卡顿"。
 * 折叠结果是纯函数、物品对象常驻，所以按对象存一份（WeakMap，不拦垃圾回收），
 * 之后每次按键只剩 5498 次查表 + 每字段 indexOf。
 *
 * 注意**不要**改成"折叠结果按字符串记忆化"：实测那样更慢（Map 查一次 ≈ 折一次的耗时）。
 */
const FOLDED_FIELDS = new WeakMap();

/** 取某件物品指定字段的折叠值（带缓存） */
function foldedFields(obj, keys) {
  let memo = FOLDED_FIELDS.get(obj);
  if (!memo) { memo = Object.create(null); FOLDED_FIELDS.set(obj, memo); }
  const out = [];
  for (const k of keys) {
    const v = obj[k];
    if (v == null) { out.push(''); continue; }
    if (memo[k] === undefined) memo[k] = foldText(v);
    out.push(memo[k]);
  }
  return out;
}

/**
 * 名称等字段只要其中一个包含所有搜索词即可。ID 只认完整输入，
 * 否则搜 C-3 时折叠后的 c3 会把酸黄瓜等数百件无关物品也带进来。
 */
export function matchFields(obj, keys, q) {
  if (!q || !q.length) return true;
  const fields = foldedFields(obj, keys);
  for (let i = 0; i < fields.length; i++) {
    const t = fields[i];
    if (keys[i] === 'id') {
      if (t && q.length === 1 && t === q[0]) return true;
      continue;
    }
    let all = true;
    for (const w of q) if (t.indexOf(w) < 0) { all = false; break; }
    if (all) return true;
  }
  return false;
}
