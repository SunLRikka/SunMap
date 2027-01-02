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
  const entrances = await ev(`(async () => {
    const v = __view;
    const doors = v.markersOfGroup('lock',true).filter(m=>m.shortLabel.includes('Cardinal'));
    const plan = v.baseSvg?.querySelector('g[data-lock-plan][data-layer="Second_Floor"]');
    const prev = v.floor;
    try {
      v.setFloor('Second_Floor');
      // 切层后要等可见标记重绘，旧层不会挂载本层入口。
      const mounted = m=>v.markerEls.find(el=>el.aquaMarker?.x===m.x && el.aquaMarker?.z===m.z);
      const deadline=performance.now()+3000;
      while (!doors.every(mounted) && performance.now()<deadline) {
        await new Promise(resolve=>setTimeout(resolve,32));
      }
      const errors = doors.map(m=>{
        const element = mounted(m);
        if (!element || !plan || !m.abstractDoor?.edge) return {element:!!element,plan:!!plan,edge:!!m.abstractDoor?.edge,floor:v.floor,visible:v.markerEls.filter(el=>el.aquaMarker?.group==='lock').length};
        const [[x,z],[x1,z1]] = m.abstractDoor.edge;
        const door = new DOMPoint((x+x1)/2,(z+z1)/2).matrixTransform(plan.getScreenCTM());
        const icon = new DOMPoint().matrixTransform(element.getScreenCTM());
        return Math.hypot(door.x-icon.x,door.y-icon.y);
      });
      return { count:doors.length, rooms:plan?.querySelector('path')?.getAttribute('d').split('Z').length-1,
        aligned:doors.every(m=>m.abstractDoor && v.floorForMarker(m)==='Second_Floor'),errors };
    } finally { v.setFloor(prev); }
  })()`);
  assert.equal(entrances.count, 2);
  assert.ok(entrances.aligned && entrances.rooms > 2, JSON.stringify(entrances));
  assert.ok(entrances.errors.every(n=>Number.isFinite(n) && n>=0 && n<0.5), JSON.stringify(entrances));
  for (const index of [0, 1]) {
    await ev(`__view.onMarkerClick(__view.markersOfGroup('lock',true)
      .filter(m=>m.shortLabel.includes('Cardinal')).sort((a,b)=>a.x-b.x)[${index}])`);
    assert.ok(await waitFor(() => ev("document.querySelector('#key-acq')?.innerText.includes('门后可搜容器')"), 8000));
    const contents = await ev("document.querySelector('#key-acq').innerText");
    assert.match(contents, /旅行包 ×2/);
    assert.equal(contents.includes('工具箱 ×2'), index === 1);
    await ev("document.querySelector('#info-close').click()");
  }
  console.log('PASS Cardinal 公寓二层底图和两扇门分开显示容器');
}
module.exports = { checkDoorCard };
if (require.main === module) (async () => {
  const port = Number(process.argv.find(s => s.startsWith('--port='))?.split('=')[1] || 9222);
  const target = await waitForTarget(port, t => t.url.endsWith('/map.html'), 30000);
  const ev = expr => evaluate(target.webSocketDebuggerUrl, expr);
  // 独立套件也只查本地快照。嵌入 verify-door-anchors 时由它的隔离实例负责。
  await ev(`(() => {
    const p = HTMLImageElement.prototype;
    const src = Object.getOwnPropertyDescriptor(p,'src');
    Object.defineProperty(p,'src',{...src,set(url) {
      if (String(url).startsWith('https://www.eftarkov.com/')) this.dataset.snapshot = url;
      else src.set.call(this,url);
    }});
    window.restoreKeyTestImages = () => {
      Object.defineProperty(p,'src',src);
      delete window.restoreKeyTestImages;
      return Object.getOwnPropertyDescriptor(p,'src').set===src.set;
    };
  })()`);
  try {
    await checkDoorCard(ev);
  } finally {
    assert.ok(await ev('window.restoreKeyTestImages()'));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
