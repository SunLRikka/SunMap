import { clamp } from './atlas-math.js';

export function flightFrame(view, proj, width, height, camera) {
  const {eye,yaw,pitch}=camera;
  const theta=yaw+view.rot, c=Math.cos(theta),s=Math.sin(theta);
  const cp=Math.cos(pitch),sp=Math.sin(pitch);
  const origin=proj.project(0,0);
  const basis=[proj.project(1,0),proj.project(0,1)].map(p=>{
    const dx=p.x-origin.x, dy=p.y-origin.y, n=Math.hypot(dx,dy);
    return [dx/n,dy/n];
  });
  const right=basis.map(([x,z])=>x*c-z*s), down=basis.map(([x,z])=>x*s+z*c);
  const focal=height/(2*Math.tan(Math.PI/5)), near=.06, far=3500;
  return { at:eye, elevation:eye.y, width,height, right,down,cp,sp,ppm:1,near,far,focal,
    screen(px,py,y) {
      const p=proj.unproject(px,py);
      const dx=p.x-eye.x, dz=p.z-eye.z, dy=(y??eye.y)-eye.y;
      const h=down[0]*dx+down[1]*dz;
      const depth=-h*sp-dy*cp;
      if (depth<near || depth>far) return {x:-1e6,y:-1e6,behind:true};
      return { x:width/2+(dx*right[0]+dz*right[1])*focal/depth, y:height/2+(h*cp-dy*sp)*focal/depth };
    },
    pixel(sx,sy,depth=5) {
      const dx=(sx-width/2)*depth/focal, dy=(sy-height/2)*depth/focal;
      const h=dy*cp-depth*sp;
      const p=proj.project(eye.x+right[0]*dx+down[0]*h,eye.z+right[1]*dx+down[1]*h);
      return {px:p.x,py:p.y,height:eye.y-depth*cp-dy*sp};
    },
  };
}

export function moveFlight(camera,frame,keys,dt) {
  const side=+keys.has('KeyD')-keys.has('KeyA'), forward=+keys.has('KeyW')-keys.has('KeyS');
  const lift=+(keys.has('KeyE')||keys.has('Space'))-+(keys.has('KeyQ')||keys.has('ShiftLeft')||keys.has('ShiftRight'));
  const {eye}=camera, {right,down,sp,cp}=frame;
  const step=camera.speed*clamp(dt,0,.1)/Math.max(1,Math.hypot(side,forward,lift));
  eye.x+=(right[0]*side-down[0]*forward*sp)*step;
  eye.z+=(right[1]*side-down[1]*forward*sp)*step;
  eye.y+=(lift-forward*cp)*step;
}

export function flightKeys(camera, frame, change, signal) {
  const keys=new Set(), codes=/^(Key[WASDQE]|Space|ShiftLeft|ShiftRight)$/;
  let raf=0, previous;
  function stop() { keys.clear(); cancelAnimationFrame(raf); raf=0; }
  const blocked=()=>!camera.eye || document.hidden || document.querySelector('dialog[open]') ||
    document.activeElement?.closest('input,textarea,select,[contenteditable=true]');
  function tick(now) {
    raf=0;
    if(!keys.size || blocked()) return stop();
    const f=frame();
    if (f?.focal) { moveFlight(camera,f,keys,(now-previous)/1000); change(); }
    previous=now;
    raf=requestAnimationFrame(tick);
  }
  window.addEventListener('keydown',e=>{
    if(!codes.test(e.code) || e.ctrlKey || e.metaKey || e.altKey || blocked()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    keys.add(e.code);
    if(!raf){ previous=performance.now(); raf=requestAnimationFrame(tick); }
  },{signal,capture:true});
  window.addEventListener('keyup',e=>{ keys.delete(e.code); if(!keys.size) stop(); },{signal,capture:true});
  window.addEventListener('blur',stop,{signal});
  signal.addEventListener('abort',stop,{once:true});
  return stop;
}

// 两次完整 SVG 排版之间，直接合成地面投影的仿射变化。停手后按每个标记的真实高度复位。
export function overlayTransform(previous,next) {
  if(!previous || previous.focal || next.focal) return '';
  const project=(x,y)=>{
    const p=previous.pixel(x,y);
    return next.screen(p.px,p.py,p.height);
  };
  const o=project(0,0), a=project(1,0), b=project(0,1);
  return 'matrix('+[a.x-o.x,a.y-o.y,b.x-o.x,b.y-o.y,o.x,o.y].join(',')+')';
}

export function depthSpan(bounds,frame) {
  const {at,down,ppm,sp,cp,elevation}=frame;
  // 投影整个包围盒至视线方向。正交深度无需固定保留前后各六公里的范围。
  const axis=[down[0]/ppm*sp,cp,down[1]/ppm*sp];
  const mid=[at.x,elevation,at.z];
  return Math.max(8,Math.ceil(axis.reduce((sum,v,i)=>sum+Math.abs(v)*Math.max(
    Math.abs(bounds.min[i]-mid[i]),Math.abs(bounds.max[i]-mid[i])),0))+2);
}
