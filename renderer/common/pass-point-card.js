import { floorAtPoint } from './floor-names.js';
import { satelliteLayout } from './map-view.js';
import { photoBlob, photoKey, readPhoto, writePhoto } from './field-photos.js';
import { feedbackPoint } from './field-review-points.js';
import { passPhotoMap } from './pass-documents.js';

// 来自原始记录的三维坐标与回顾页共用同一个十分之一米索引，不按投影、微调或显示名找图。
export function passPhotoTarget(detail,marker,mode) {
  if (!['regular','pvps','pve'].includes(mode)) return null;
  const doc = detail.passDocuments?.find(p=>p.uuid===marker.sourceId && 'season2:'+p.type===marker.group);
  const point = doc && feedbackPoint(detail.id,marker.group,doc,'seen');
  return point ? {key:photoKey(mode,point),point:{...point,finding:'reference-photo'}} : null;
}

// 底图沿用主地图的世界投影和本地瓦片目录。没有独立楼层图的点只标明平面位置。
export function passMapFrame({detail,proj,px}, point, dirs) {
  const center = proj.project(point.x,point.z), unit = proj.project(point.x+1,point.z);
  const ppm = Math.hypot(unit.x-center.x,unit.y-center.y);
  if (!(ppm>0 && Number.isFinite(ppm))) return null;
  const layer = floorAtPoint(detail.layers,point.x,point.z,point.y);
  const base = dirs?.[detail.tilePath];
  const dir = dirs?.[layer?.tilePath] || base;
  const tiles = dir && /^[\w.-]+(?:\/[\w.-]+)*$/.test(dir) && !dir.includes('..') && satelliteLayout(detail,proj);
  const meters = tiles ? Math.min(110,Math.max(32,tiles.step*1.6/ppm)) : 110;
  const w = meters*ppm, h = w*.55, left = center.x-w/2, top = center.y-h/2;
  const images = [];
  if (tiles) {
    const {step,x0,x1,y0,y1,zoom} = tiles;
    for (let x=Math.max(x0,Math.floor(left/step));x<=Math.min(x1,Math.floor((left+w)/step));x++) {
      for (let y=Math.max(y0,Math.floor(top/step));y<=Math.min(y1,Math.floor((top+h)/step));y++) {
        const tile = d => ({href:'app://data/tiles/'+d+'/'+zoom+'/'+x+'/'+y+'.png',x:x*step,y:y*step,width:step,height:step});
        // 中心区的部分上层瓦片为空白或透明，地面轮廓可用于对照建筑。
        if (base && base!==dir && detail.key==='ground-zero' && /^[\w.-]+\/[\w.-]+$/.test(base) && !base.includes('..'))
          images.push({...tile(base),opacity:.55});
        images.push(tile(dir));
      }
    }
  } else {
    const file = detail.svgPath?.split('/').pop();
    if (px && /^[\w-]+\.svg$/i.test(file)) {
      const dy = detail.key==='reserve' ? 25*(detail.transform?.[2]||1) : 0;
      images.push({href:'app://data/maps/'+file,x:px.minX,y:px.minY+dy,width:px.width,height:px.height});
    }
  }
  if (!images.length) {
    // 破冰船首尾部分点超出固定 8×8 瓦片范围，展示整图坐标相对位置，不能挪到最近一张瓦片上。
    const points = detail.passDocuments || [];
    if (!px || !points.length) return null;
    const w = Math.max(px.width,px.height/.55)*1.12;
    return {left:px.minX+(px.width-w)/2,top:px.minY+(px.height-w*.55)/2,w,h:w*.55,center,meters,images,
      bounds:px, dots:points.map(p=>proj.project(p.x,p.z)),floor:'全图刷点分布'};
  }
  return {left,top,w,h,center,meters,images, floor:tiles && layer && dirs[layer.tilePath]===dir ? layer.name : null};
}

function locationButton(frame,focus) {
  const button = document.createElement('button');
  button.type='button';
  button.className='pass-location';
  button.onclick=()=>focus(frame.meters);
  const node = (name,attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg',name);
    for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    return el;
  };
  const {left,top,w,h,center,images,floor} = frame;
  const svg=node('svg',{viewBox:[left,top,w,h].join(' '),'aria-hidden':true});
  for (const attrs of images) {
    const tile=node('image',{...attrs,preserveAspectRatio:'none'});
    tile.onerror=()=>tile.remove();
    svg.append(tile);
  }
  if (frame.bounds) {
    const {minX,minY,width,height}=frame.bounds;
    svg.append(node('rect',{x:minX,y:minY,width,height,fill:'#203447',stroke:'#779aaa','stroke-width':w/250}));
    for(const p of frame.dots) svg.append(node('circle',{cx:p.x,cy:p.y,r:w/104,fill:'#9fcae0'}));
  }
  const r=w/30;
  for (const [radius,fill,stroke,width] of [[r,'none','#0d1723',r*.48],[r,'none','#ffe293',r*.25],[r*.39,'#ff674d','#fff',r*.15]]) {
    svg.append(node('circle',{cx:center.x,cy:center.y,r:radius,fill,stroke,'stroke-width':width}));
  }
  button.append(svg,'地图示意 · '+(floor || '平面位置')+' · 点击定位');
  return button;
}

export function appendPassPoint(card, {view,marker,dirs,mode,focus,openCapture,openExternal,current}) {
  const {detail} = view;
  const frame = passMapFrame(view,marker,dirs);
  const target = passPhotoTarget(detail,marker,mode);
  const url = passPhotoMap(detail.key);
  if (!frame && !target && !url) return;
  const host = document.createElement('div');
  host.className='pass-point';
  card.append(host);
  const map = frame && locationButton(frame,focus);
  if (map) host.append(map);
  const controls=document.createElement('div');
  controls.className='marker-directions';
  host.append(controls);
  function action(text,run) {
    const b=document.createElement('button');
    b.type='button'; b.textContent=text; b.onclick=run;
    controls.append(b);
    return b;
  }
  if (url) {
    action('本图实景参考 ↗',()=>openExternal(url));
    const tip=document.createElement('small');
    tip.textContent='在 Tarkov Docs Map 选择第二赛季 UNTAR CONTROL，点地图标记看实景。各站收录的点位可能不同。';
    host.append(tip);
  }
  if (!target) return;
  const input=document.createElement('input'), message=document.createElement('small');
  input.type='file'; input.accept='image/png,image/jpeg,image/webp'; input.hidden=true;
  message.setAttribute('role','status');
  host.append(input,message);
  const save=action('为此点留图',()=>input.click());
  save.title='选取本机游戏截图，仅保存副本。可在战局回顾中管理。';
  let revision=0;
  const active=()=>host.isConnected && current();
  async function display(record,ticket) {
    if(!record?.image || !active() || ticket!==revision) return;
    // 截图查看器只接受核对过的图片 data URL，不扩充外部攻略资源白名单。
    const file=new FileReader();
    file.onload=()=>{
      if(!active() || ticket!==revision) return;
      const preview=document.createElement('button'), image=document.createElement('img');
      preview.type='button'; preview.className='pass-location';
      const caption='本机留图 · '+marker.label;
      image.src=file.result; image.alt=caption;
      preview.append(image,'本机留图 · 点击放大');
      preview.onclick=()=>openCapture(file.result,caption,preview);
      host.querySelector('.pass-local')?.remove();
      preview.classList.add('pass-local');
      host.prepend(preview);
      save.textContent='替换本机留图';
    };
    file.readAsDataURL(record.image);
  }
  readPhoto(target.key).then(row=>display(row,0)).catch(()=>{ if(active()) message.textContent='本机留图暂时不可读'; });
  input.onchange=async()=>{
    const file=input.files?.[0];
    input.value='';
    if(!file || !active()) return;
    save.disabled=true;
    try {
      const image=await photoBlob(file);
      if(!active()) return;
      const row={image,point:target.point,submitted:false};
      await writePhoto(target.key,row);
      if(!active()) return;
      await display(row,++revision);
      message.textContent='已保存本机副本。可在战局回顾中管理。';
    } catch { if(active()) message.textContent='未能留图，请检查图片格式和本机存储空间。'; }
    finally { save.disabled=false; }
  };
}
