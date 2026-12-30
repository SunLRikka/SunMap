// 代带请求沿用本图携带快照。每次重新提出都换编号，旧认领不能抵扣新的需求。
// 旧编号任意一位都可能是 f。金勾用可选后缀明示，普通需求保留原格式。
export function carryRequestRecord({ source, itemId, count, token, fir = false }) {
  if (!['task', 'hideout'].includes(source) || typeof itemId !== 'string' || !/^[a-f0-9]{24}$/.test(itemId) ||
      typeof token !== 'string' || !/^[a-f0-9]{12}$/.test(token) || typeof fir !== 'boolean' ||
      !Number.isSafeInteger(count) || count < 1 || count > 9999) return null;
  return ['i:request', source, itemId, token, count].join('|') + (fir ? '|fir' : '');
}

export function carryRequests(records) {
  const requests = [];
  const seen = new Set();
  for (const value of records || []) {
    if (typeof value !== 'string' || !value.startsWith('i:request|')) continue;
    const [, source, itemId, token, n, flag] = value.split('|');
    const request = { source, itemId, token, count: Number(n), fir: flag === 'fir' };
    if (carryRequestRecord(request) !== value || seen.has(token)) continue;
    seen.add(token);
    requests.push({ ...request, record: value, taskKey: 'request-' + token });
  }
  return requests;
}

// app:// 下直接取 6 个随机字节，不依赖浏览器是否提供 randomUUID。
export function newCarryRequestToken(requests, rng = globalThis.crypto) {
  const bytes = new Uint8Array(6);
  for (let i = 0; i < 3; i++) {
    try { rng.getRandomValues(bytes); } catch { return null; }
    const token = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    if (!requests.some(r => r.token === token)) return token;
  }
  return null;
}
