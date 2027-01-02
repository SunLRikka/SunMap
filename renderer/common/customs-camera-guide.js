import { cameraPath } from './customs-camera-route.js';

const directions = {
  1: [['一层坡脚','绕过白卡车，在坡道上转弯到中层'], ['楼梯口','过桥找黄管旁的铁梯，折返五段上顶层'], ['转入栈道','沿网格栈桥到尽头，瞄三只桶里的蓝桶盖']],
  2: [['车道转角','从蓝门沿车道前进，在转角向左绕过大圆罐'], [null,'回到破窗旁，瞄红砖墙角的砖堆。窗外有红集装箱']],
  3: [['一层坡脚','沿车道绕到斜坡，上到中层'], ['中层岔口','转向连廊，走到底左转，留在二层'], [null,'找绿色电机和银色弯管，瞄前面的单只蓝绿桶']],
  4: [['车道转角','进蓝门经过白卡车，右转后再左转'], [null,'找红铁门旁的黄色气瓶，瞄铁架上的横桶端面']],
};
const floors = ['','顶层','一层','二层','一层'];

export function cameraEntries(task, done) {
  return task.objectives.flatMap(objective => (objective.zones || []).filter(p => directions[p.camera])
    .map(point => ({ objective, point, done:done(objective.id) }))).sort((a,b) => a.point.camera - b.point.camera);
}

// 轴测图和地图导航共用模型踏步坐标。地面虚线只表示投影，不能作为穿墙的直线捷径。
export function cameraProjection(number, turn = 0, overhead = false) {
  const path = cameraPath(number);
  if (!path.length) return null;
  const angle = (turn % 4) * Math.PI / 2 + (overhead ? 0 : -0.55);
  const c = Math.cos(angle), s = Math.sin(angle);
  function project({x, y, z}) {
    return [x*c + z*s, (x*s - z*c) * (overhead ? 1 : .63) - (overhead ? 0 : y * 1.42)];
  }
  const upper = path.map(project), lower = path.map(p => project({...p,y:2.8}));
  const all = [...upper, ...lower];
  const bounds = i => [Math.min(...all.map(p=>p[i])), Math.max(...all.map(p=>p[i]))];
  const [x0,x1] = bounds(0), [y0,y1] = bounds(1);
  const zoom = Math.min(262 / Math.max(1,x1-x0), 121 / Math.max(1,y1-y0));
  const fit = ([x,y]) => [Math.round(162+(x-(x0+x1)/2)*zoom),Math.round(86+(y-(y0+y1)/2)*zoom)];
  const steps = directions[number].map(([label, text]) => ({ text, at:label ? path.findIndex(p=>p.label === label) : path.length - 1 }));
  return { steps, route:upper.map(fit), shadow:lower.map(fit) };
}

function draw(host, number, turn, overhead, stage) {
  const {route, shadow, steps} = cameraProjection(number,turn,overhead);
  host.replaceChildren();
  const svg = (tag, attributes, text) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attributes)) el.setAttribute(k,v);
    if (text) el.textContent = text;
    host.append(el);
    return el;
  };
  const line = (p,stroke,width,dash='none') => svg('polyline',{points:p.join(' '),fill:'none',stroke,
    'stroke-linejoin':'round','stroke-linecap':'round','stroke-width':width,'stroke-dasharray':dash});
  const mark = ([cx,cy], label, color, r=10) => {
    svg('circle',{cx,cy,r,fill:color,stroke:'#071522','stroke-width':2});
    svg('text',{x:cx,y:cy+4,'text-anchor':'middle',fill:'#071522','font-size':12,'font-weight':800},label);
  };
  const end = route.length - 1;
  if (!overhead && [1,3].includes(number)) {
    line(shadow,'#47617a',2,'3 5');
    for (let i=0;i<=end;i++) if (route[i][1]+14<shadow[i][1] && (i === end || steps.some(s=>s.at === i)))
      line([route[i],shadow[i]],'#49677c',1.4,'3 4');
  }
  line(route,'#071522',8);
  line(route,stage<0?'#46dfda':'#476078',4);
  if (stage>=0) line(route.slice(stage ? steps[stage-1].at : 0, stage===steps.length-1 ? route.length : steps[stage].at+1),'#ffcf70',5);
  for (let i=1;i<route.length;i++) {
    const [ax,ay]=route[i-1], [bx,by]=route[i], dist=Math.hypot(bx-ax,by-ay);
    if (dist<35) continue;
    const x=(ax+bx)/2,y=(ay+by)/2,u=(bx-ax)/dist,v=(by-ay)/dist;
    line([[x-3*u-4*v,y-3*v+4*u],[x+3*u,y+3*v],[x-3*u+4*v,y-3*v-4*u]],'#efffff',2.4);
  }
  for (const [i,step] of steps.entries()) {
    if (step.at === end || step.at < 0) continue;
    mark(route[step.at],String.fromCharCode(65+i),stage===i?'#ffcf70':'#a2dae7',9);
  }
  mark(route[0],'门','#e2e8f0',12);
  mark(route[end],String(number),'#ffcf70',13);
}

export function mountCameraGuide(host, entries, selected, { select, locate, lightbox, peer }) {
  const active = entries.find(e=>e.point.camera === selected) || entries.find(e=>!e.done) || entries[0];
  if (!active) return;
  const {point} = active, n = point.camera, measured = n === 1 || n === 4;
  function add(parent,tag,text,cls) {
    const node=document.createElement(tag);
    if (cls) node.className=cls;
    if (text) node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,text,fn) {
    const el=add(parent,'button',text);
    el.type='button';
    el.onclick=fn;
    return el;
  }
  host.dataset.camera=String(n);
  const head=add(host,'div','','camera-heading');
  const total=entries.filter(e=>e.done).length;
  add(head,'strong',(peer ? '队友进度 ' : '已安放 ') + total + '/4');
  add(head,'span',total === 4 ? '机位已齐' : '还需 ' + (4-total) + ' 个摄像头');
  const tabs=add(host,'div','','camera-tabs');
  for (const e of entries) {
    const num=e.point.camera;
    const tab=button(tabs, (e.done?'✓ ':'') + num + ' 号',()=>{ if (num!==n) select(e.point); });
    tab.dataset.cameraTab=String(num);
    tab.setAttribute('aria-pressed',String(n===num));
    add(tab,'small',floors[num]);
  }
  const tools=add(host,'div','','camera-tools');
  add(tools,'strong', point.landmark);
  button(tools,'定位',()=>locate(active));
  const panel=add(host,'div','','camera-plot');
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 324 172');
  svg.setAttribute('role','img');
  svg.setAttribute('aria-label','蓝色厂门到 '+n+' 号机位的模型路线示意');
  panel.append(svg);
  const controls=add(panel,'div','','camera-controls');
  let turn=0, overhead=false, stage=-1;
  const redraw=()=>draw(svg,n,turn,overhead,stage);
  const angle=button(controls,'俯视',()=>{overhead=!overhead; angle.textContent=overhead?'立体':'俯视'; redraw();});
  button(controls,'旋转',()=>{turn++;redraw();});
  add(panel,'small',measured?'实测站位':'模型参考 · 站位未实测');
  const list=add(host,'div','','camera-instructions');
  const steps=cameraProjection(n).steps;
  steps.forEach(({text,at},i)=>{
    const b=button(list,'',()=>{
      stage=stage===i?-1:i;
      [...list.children].forEach((el,j)=>el.setAttribute('aria-pressed',String(stage===j)));
      redraw();
    });
    add(b,'b',at===cameraPath(n).length-1?String(n):String.fromCharCode(65+i));
    add(b,'span',text);
  });
  redraw();
  const photos=add(host,'div','','camera-photos');
  const frame=add(photos,'div');
  const pager=add(photos,'div','','camera-pager');
  const urls=point.imageUrls || [];
  const buttons=urls.map((url,i)=>button(pager,i?'沿途 '+i:'安放特写',()=>show(i)));
  function show(index) {
    frame.replaceChildren();
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(index===i)));
    const image=add(frame,'img');
    image.alt=n+' 号机位 · '+buttons[index].textContent;
    image.src=urls[index];
    lightbox(image,image.alt,urls.map((src,i)=>({src,alt:n+' 号机位 · '+buttons[i].textContent})));
  }
  if (urls.length) show(0);
}
