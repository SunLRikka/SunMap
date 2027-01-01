'use strict';

// 只代理公开地图资源。禁止把远端脚本、HTML 或重定向带进 app:// 的特权源。
const maps = 'factory|streets|ground_zero|customs|woods|shoreline|interchange|reserve|lighthouse|terminal|labs|labyrinth|icebreaker|end_of_line';
const sector = 's_-?\\d{1,4}_-?\\d{1,4}';
const allow = [
  new RegExp('^/data/geometry-quality/(' + maps + ')/low/(manifest|sectors/' + sector + ')\\.json$'),
  new RegExp('^/data/(' + maps + ')-atlas\\.json$'),
  new RegExp('^/data/model-quality/(' + maps + ')/(?:manifest\\.json|medium/[a-f0-9]{64}\\.webp)$'),
  new RegExp('^/images/(?:factory-floors|map-floors/(' + maps + '))/(?:registration\\.json|tiles\\.json|(?:tiles/[a-z0-9_-]+/\\d{1,3}/\\d{1,3}-\\d{1,3}|[a-z0-9_-]+)\\.webp)$'),
];
const chunks = new RegExp('^/api/(' + maps + ')-geometry/low(?:/' + sector + ')?$');
function atlasUrl(path) {
  if (typeof path !== 'string' || path.length > 220) return null;
  const [file, query, extra] = path.split('?');
  if (extra != null) return null;
  if (chunks.test(file)) {
    const match = /^offset=(\d{1,9})&length=(\d{1,7})&version=[0-9a-f]{64}$/.exec(query);
    if (!match || +match[2] < 1 || +match[2] > 4194304) return null;
  } else if (query != null || !allow.some(re => re.test(file))) return null;
  return 'https://tarkovlootmap.com' + path;
}
async function fetchAtlas(request, net) {
  const url = new URL(request.url);
  const target = atlasUrl(url.pathname + url.search);
  if (!target || request.method !== 'GET') return new Response(null, { status: 403 });
  try {
    const response = await net.fetch(target, {
      credentials: 'omit', redirect: 'error', cache: 'no-store',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(45000)]),
    });
    const type = url.pathname.endsWith('.webp') ? 'image/webp' : 'application/json';
    if (!response.ok || !response.headers.get('content-type')?.startsWith(type)) {
      await response.body?.cancel();
      return new Response(null, { status: response.ok ? 502 : response.status });
    }
    return new Response(response.body, { headers: {
      'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
      'access-control-allow-origin': 'app://renderer',
    } });
  } catch { return new Response(null, { status: 502 }); }
}
module.exports = { atlasUrl, fetchAtlas };
