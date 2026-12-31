'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createRouteHud, normalizeRouteHud } = require('../src/route-hud');
const { routeHudLayout } = require('../renderer/common/route-hud-layout');

const settle = () => new Promise(resolve => setImmediate(resolve));
const note = {mapId:'a',title:'三楼厨房里',detail:'软禁 · 找到老赖'};
function fixture(extra = {}) {
  const state = { mapId:'a', settings:{routeHudEnabled:true}, active:true };
  const windows = [];
  let timer, focused = true;
  const hud = createRouteHud({
    context:()=>state, foreground:async()=>focused, clientArea:async()=>({x:-1920,y:50,width:1920,height:1080}),
    schedule(fn) { timer = fn; return fn; }, cancel(fn) { if (fn === timer) timer = null; },
    makeWindow(bounds) {
      const wc = new EventEmitter();
      const win = { bounds, webContents:wc, sent:[], loadURL:async url=>{win.url=url;},
        isVisible:()=>!!win.visible, isDestroyed:()=>!!win.destroyed, destroy(){win.destroyed=true;},
        showInactive(){win.visible=true;}, hide(){win.visible=false;}, setBounds(b){win.bounds=b;},
        setIgnoreMouseEvents(v){win.ignored=v;}, setAlwaysOnTop(v,l){win.top=[v,l];} };
      wc.send=(...args)=>win.sent.push(args);
      windows.push(win);
      return win;
    }, ...extra
  });
  return {state, windows, hud, tick:()=>timer(), focus:v=>{focused=v;}};
}
test('路线提示默认关闭，居中缩放和边界与预览相同', () => {
  const settings={routeHudEnabled:'true',routeHudX:NaN,routeHudY:-1,routeHudScale:300};
  normalizeRouteHud(settings);
  assert.deepEqual(settings,{routeHudEnabled:false,routeHudX:50,routeHudY:0,routeHudScale:200});
  assert.deepEqual(routeHudLayout({}),{x:730,y:504,width:460,height:72,scale:1,percent:100});
  assert.equal(routeHudLayout({...settings,routeHudX:100},1920,1080).x,1000);
});
test('有目标才穿透显示，失焦即隐藏，恢复时去重，关设置或换图清理', async () => {
  const {hud,windows,state,focus,tick}=fixture();
  assert.equal(hud.set({...note,mapId:'x'}),false);
  assert.equal(hud.set({...note,title:'  '}),false);
  assert.equal(hud.set(note),true);
  await settle();
  const [win]=windows;
  assert.ok(!win.visible && win.ignored);
  assert.deepEqual(win.top,[true,'screen-saver']);
  assert.equal(win.url,'app://renderer/route-hud.html');
  win.webContents.emit('did-finish-load');
  await settle();
  assert.deepEqual(win.sent,[['route:hud-text',note]]);
  assert.deepEqual(win.bounds,{x:-1190,y:554,width:460,height:72});
  assert.ok(win.visible);
  focus(false); await tick(); assert.equal(win.visible,false);
  focus(true); await tick(); assert.ok(win.visible);
  assert.equal(win.sent.length,1);
  state.settings.routeHudScale=150;
  hud.sync(); await settle();
  assert.equal(win.bounds.width,690);
  state.settings.routeHudEnabled=false;
  hud.sync(); assert.ok(win.destroyed);
  state.mapId='b';
  state.settings.routeHudEnabled=true;
  hud.sync(); await settle();
  assert.equal(windows.length,1);
});
test('旧客户区延迟回调不会让已取消的提示复活', async () => {
  let resolve;
  const {hud,windows}=fixture({clientArea:()=>new Promise(r=>{resolve=r;})});
  hud.set(note);
  await settle();
  hud.set(null);
  resolve({x:0,y:0,width:1920,height:1080});
  await settle();
  assert.equal(windows.length,0);
});
