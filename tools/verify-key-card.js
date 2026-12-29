'use strict';

const assert = require('node:assert/strict');
const { evaluate, waitFor, waitForTarget } = require('./lib/cdp');

// 独立验收有同图刷点的门，避免只用无刷点钥匙导致误通过。
async function checkDoorCard(ev) {
  const map = require('../data/maps-dump.json').maps.find(m => m.detail.key === 'streets-of-tarkov');
  await ev('api.gotoMap({id:' + JSON.stringify(map.id) + '})');
  assert.ok(await waitFor(() => ev("window.__view?.detail?.key==='streets-of-tarkov'"), 12000));
  const result = await ev(`(async () => {
    const v = __view;
    const doors = v.markersOfGroup('lock',true);
    const door = doors.find(m => m.shortLabel.includes('215'));
    if (!door) return null;
    const info = await api.keyInfo(door.keyId);
    v.onMarkerClick(door);
    return { name: door.shortLabel, local: info.spawns.some(g => g.mapId === v.detail.id) };
  })()`);
  assert.match(result?.name, /酒店215/);
  assert.equal(result.local, true);
  assert.ok(await waitFor(() => ev("!!document.querySelector('#key-acq .key-lib')"), 10000));
  const card = await ev(`(() => {
    const card = document.querySelector('#info-card');
    return { text:card.innerText, lines:document.querySelectorAll('.key-link,.key-link-layer').length };
  })()`);
  assert.equal(card.lines, 0);
  for (const text of ['房门','使用次数','跳蚤解锁等级','中文 Wiki','英文 Wiki','在资料库中打开','导航到这里','加入顺路'])
    assert.ok(card.text.includes(text), text + ' 缺失 ' + card.text);
  assert.doesNotMatch(card.text, /获取方式|固定位置刷新|使用位置|坐标:|距你:/);
  await ev("document.querySelector('#info-close').click()");
  console.log('PASS 酒店215房门独立于同图钥匙刷点');
}
module.exports = { checkDoorCard };
if (require.main === module) (async () => {
  const port = Number(process.argv.find(s => s.startsWith('--port='))?.split('=')[1] || 9222);
  const target = await waitForTarget(port, t => t.url.endsWith('/map.html'), 30000);
  await checkDoorCard(expr => evaluate(target.webSocketDebuggerUrl, expr));
})().catch(error => { console.error(error); process.exitCode = 1; });
