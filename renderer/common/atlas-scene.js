import { cameraFrame, clamp } from './atlas-math.js';
import { flightFrame, flightKeys, depthSpan, overlayTransform } from './atlas-camera.js';
import { groundHeight } from './atlas-ground.js';
import { flightLabelsAll, saveFlightLabels } from './atlas-flight-labels.js';

export function mountScene(view, prepared, controls, fail) {
  const {canvas,model,bounds,ground}=prepared;
  const controller=new AbortController(), {signal}=controller;
  const height=controls.querySelector('input'), flight=controls.querySelector('[data-fly]');
  const labels=controls.querySelector('[data-flight-labels]');
  let allLabels=flightLabelsAll();
  const status=controls.querySelector('output'), hint=controls.querySelector('[data-hint]');
  const camera={yaw:0,pitch:.55,elevation:0,speed:6};
  const ys=(view.detail.lootContainers || []).map(c=>c.position?.y).filter(Number.isFinite).sort((a,b)=>a-b);
  const base=ys[Math.floor(ys.length/2)] || 0;
  const startScale=view.view.scale;
  let frame, overlayFrame, key, ceiling=9999, timer, moving=false, dead=false, orbit, lastOverlay=0;
  function change() {
    moving=true;
    clearTimeout(timer);
    timer=setTimeout(()=>{
      moving=false;
      view.invalidate();
    },140);
    view.invalidate();
  }
  const stop=flightKeys(camera,()=>frame,change,signal);
  const paint=()=>{ if(!dead && frame) model.draw(frame,ceiling); };
  function describe() {
    labels.hidden=!camera.eye;
    labels.textContent=allLabels?'纯净飞行':'显示全部标注';
    labels.title=allLabels?'切换到纯净飞行':'纯净飞行中，仅显示选中点和 12 米内的同类刷点';
    flight.textContent=camera.eye?'轨道俯视':'自由飞行';
    flight.setAttribute('aria-pressed',String(!!camera.eye));
    hint.textContent=camera.eye?'飞行 · WASD 移动 · Q/E 升降 · 拖动转向 · 滚轮调速':'3D · 右拖旋转';
    status.textContent=camera.eye?camera.speed.toFixed(1)+' m/s':
      'Tarkov Loot Map · '+model.parts.size+' 区块 · 本地 '+canvas.dataset.cached;
  }
  labels.onclick=()=>{
    allLabels=!allLabels;
    const saved=saveFlightLabels(allLabels);
    describe();
    if(!saved) status.textContent+=' · 偏好仅本次生效';
    view.invalidate();
  };
  function exitFlight() {
    stop();
    camera.eye=null;
    if (orbit) Object.assign(camera,orbit);
    orbit=null;
    describe();
  }
  flight.onclick=()=>{
    if(camera.eye) exitFlight();
    else if(frame) {
      orbit={yaw:camera.yaw,pitch:camera.pitch};
      camera.eye={...frame.at,y:groundHeight(ground,frame.at.x,frame.at.z,frame.elevation)+1.7};
      camera.pitch=Math.PI/2;
      view.follow=false;
      describe();
    }
    view.invalidate();
  };
  height.min=Math.floor(Math.max(-160,bounds.min[1]));
  height.max=Math.ceil(bounds.max[1])+1;
  height.oninput=()=>{
    ceiling=+height.value>=+height.max ? 9999 : +height.value;
    controls.querySelector('[data-ceiling]').textContent=ceiling===9999?'完整':ceiling+' m';
    key=null;
    view.invalidate();
  };
  function reset() {
    exitFlight();
    camera.yaw=0; camera.pitch=.55;
    height.value=height.max;
    height.oninput();
  }
  controls.querySelector('[data-reset]').onclick=reset;
  canvas.addEventListener('webglcontextlost',()=>{ if(!dead) fail(Error('GPU 上下文已释放')); },{signal});
  view.el.insertBefore(canvas,view.overlay);
  controls.hidden=false;
  reset();
  return {
    canvas,camera,ground,reset,change,
    zones(list) { if(model.zones(ground,list)) { key=null; view.invalidate(); } },
    get frame(){ return frame; },
    get flying(){ return !!camera.eye; },
    get cleanFlight(){ return !!camera.eye && !allLabels; },
    skipOverlay() {
      const now=performance.now();
      const style=view.overlaySvg.style;
      if(moving && now-lastOverlay<72 && overlayFrame && frame && !frame.focal && !overlayFrame.focal) {
        style.transformOrigin='0 0';
        style.transform=overlayTransform(overlayFrame,frame);
        return true;
      }
      style.transform=style.transformOrigin='';
      overlayFrame=frame;
      lastOverlay=now;
      return false;
    },
    update(rect) {
      const {width,height}=rect;
      if (!width || !height || dead) return;
      camera.elevation=Number.isFinite(view.player?.y)?view.player.y:base;
      frame=camera.eye?flightFrame(view.view,view.proj,width,height,camera)
        : cameraFrame(view.view,view.proj,width,height,camera);
      if (!camera.eye) frame.far=depthSpan(bounds,frame);
      frame.moving=moving;
      const dpr=Math.min(moving?1:1.5,devicePixelRatio,(moving?1440:2048)/Math.max(width,height));
      const next=[width,height,dpr,moving,!!camera.eye,frame.at.x,frame.at.z,frame.ppm,frame.elevation,...frame.right,frame.cp].join('/');
      if(next===key) return;
      key=next;
      const w=Math.round(width*dpr), h=Math.round(height*dpr);
      if(canvas.width!==w || canvas.height!==h){ canvas.width=w; canvas.height=h; }
      paint();
    },
    anchor(x,y) { return cameraFrame(view.view,view.proj,frame.width,frame.height,camera).pixel(x,y); },
    pixel(x,y,pick) {
      if(!frame) return null;
      if(pick && (frame.focal || frame.sp>0)) {
        const hit=model.draw(frame,ceiling,{x:Math.floor(x/frame.width*canvas.width),
          y:canvas.height-1-Math.floor(y/frame.height*canvas.height)});
        paint();
        return hit==null ? null : frame.pixel(x,y,hit);
      }
      return frame.pixel(x,y);
    },
    wheel(dy) {
      if(!camera.eye) return false;
      camera.speed=clamp(camera.speed*(dy<0?1.25:.8),.3,100);
      describe();
      return true;
    },
    pan(dx,dy) {
      if(camera.eye || !frame || !(dx||dy)) return;
      const delta=frame.delta(dx,dy);
      view.view.cx-=delta.x;
      view.view.cy-=delta.y;
      change();
    },
    rotate(dx,dy) {
      camera.yaw+=dx*(camera.eye ? -.006 : .006);
      camera.pitch=clamp(camera.pitch+dy*(camera.eye?-.005:.005),camera.eye ? .02 : 0,camera.eye?Math.PI-.02:1.53);
      change();
    },
    close() {
      if(dead) return;
      dead=true;
      clearTimeout(timer);
      controller.abort();
      view.overlaySvg.style.transform=view.overlaySvg.style.transformOrigin='';
      if (view.view.scale>60) view.view.scale=Math.min(60,startScale);
      controls.querySelector('[data-reset]').onclick=flight.onclick=labels.onclick=height.oninput=null;
      view.overlaySvg.classList.remove('clean-flight');
      view.atlasPreview=null;
      prepared.dispose();
      canvas.remove();
      controls.hidden=true;
    },
  };
}
