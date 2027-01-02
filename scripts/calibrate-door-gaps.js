'use strict';
// 只在已有实体门沿上核对抽象图的墙缝，绝不从 SVG 反推门或通路。
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const { makeProjection, mapPixelBounds } = require('../src/projection');
const { floorAtPoint } = require('../renderer/common/floor-names');
const { worldSvgMatrix } = require('../renderer/common/lock-rooms');
const root = path.join(__dirname,'../data');
const round = v=>Math.round(v*1000)/1000;

function fitGap([[x,z],[x1,z1]], sample) {
  const w=Math.hypot(x1-x,z1-z), ux=(x1-x)/w, uz=(z1-z)/w;
  const point=(t,v)=>[(x+x1)/2+t*ux-v*uz,(z+z1)/2+t*uz+v*ux];
  const rows=[];
  for (let i=-5;i<=5;i++) {
    const v=i/16;
    const read=t=>sample(...point(t,v));
    if (read(0)!==1) continue;
    const end=sign=>{
      for (let n=1;n/16<w*.7+.1;n++) {
        const t=sign*n/16;
        if (read(t)===1) continue;
        if (read(t)===0 && [1,2,3].every(j=>read(t+sign*j/16)===0)) return t-sign/32;
        break;
      }
    };
    const a=end(-1), b=end(1);
    if (!(b-a>=.68*w && b-a<=1.32*w && Math.abs(a+b)<.54)) continue;
    rows.push({v,a,b});
  }
  // 单行缺口可能是抗锯齿，分离的两组缺口也可能是窗。只取同一条墙的连续截面。
  if (rows.length<2 || rows.at(-1).v-rows[0].v !== (rows.length-1)/16) return null;
  const mean=k=>rows.reduce((n,r)=>n+r[k],0)/rows.length;
  const v=mean('v'), a=mean('a'), b=mean('b');
  if (Math.hypot((a+b)/2,v)>.34 || rows.some(q=>Math.abs(q.a-a)>.13 || Math.abs(q.b-b)>.13)) return null;
  return [point(a,v).map(round),point(b,v).map(round)];
}

async function calibrate(detail) {
  if (!detail.svgPath || !detail.freeDoors || detail.key==='the-lab') return {};
  const svg = fs.readFileSync(path.join(root,'maps',path.basename(detail.svgPath)),'utf8');
  const doc = new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
  const proj=makeProjection(detail);
  const [a,b,c,d,e,f]=worldSvgMatrix(doc,proj,mapPixelBounds(detail,proj),
    {dx:0,dy:detail.key==='reserve'?25*detail.transform[2]:0});
  const toSvg=(x,z)=>[a*x+c*z+e,b*x+d*z+f];
  const groups = new Map(), found={};
  for (const door of [...detail.freeDoors,...detail.locks || []]) {
    const p=door.position || door;
    const edge=door.doorSection?.edge || door.abstractDoor?.edge || door.edge;
    if (!edge || door.abstractDoor?.rooms?.length || door.doorSection?.tower) continue;
    const layer=floorAtPoint(detail.layers,p.x,p.z,p.y);
    const floor=layer?.svgLayer || layer?.name || detail.svgLayer;
    const key=[floor,Math.floor(p.x/96),Math.floor(p.z/96)].join('/');
    if (!groups.has(key)) groups.set(key,{floor,doors:[]});
    groups.get(key).doors.push({at:[p.x,p.y,p.z],edge});
  }
  const layers=Array.from(doc.childNodes).filter(el=>el.localName==='g');
  for (const {floor,doors} of groups.values()) {
    for (const el of layers) {
      const show=[el.getAttribute('data-layer'),el.getAttribute('id'),el.getAttribute('data-keep-with-group')].includes(floor);
      el.setAttribute('display', show?'inline':'none');
    }
    const xy=doors.flatMap(o=>o.edge.map(p=>toSvg(...p)));
    const x=xy.map(p=>p[0]), y=xy.map(p=>p[1]);
    const sx=Math.hypot(a,c), sy=Math.hypot(b,d);
    const left=Math.min(...x)-sx, top=Math.min(...y)-sy;
    const w=Math.ceil((Math.max(...x)+sx-left)*16/sx), h=Math.ceil((Math.max(...y)+sy-top)*16/sy);
    doc.setAttribute('viewBox',[left,top,w*sx/16,h*sy/16].join(' '));
    doc.setAttribute('width',w+'');
    doc.setAttribute('height',h+'');
    doc.setAttribute('preserveAspectRatio','none');
    const content = new XMLSerializer().serializeToString(doc).replace(/filter:\s*drop-shadow\([^)]*\)/g,'filter:none');
    const mask=await sharp(Buffer.from(content)).ensureAlpha().raw().toBuffer();
    const sample=(u,v)=>{
      const [x,y]=toSvg(u,v);
      const i=(Math.floor((y-top)*16/sy)*w+Math.floor((x-left)*16/sx))*4;
      const r=mask[i], g=mask[i+1], b=mask[i+2], alpha=mask[i+3];
      if (alpha<90 || r<51 && g<67 && b<81) return 0;
      if (alpha>180 && r>=89 && r<=154 && g>=95 && g<=167 && b>=104 && b<=178 && r<=g && g<=b) return 1;
      return -1;
    };
    for (const door of doors) {
      const edge=fitGap(door.edge,sample);
      if (edge) found[door.at.join(',')]={floor,source:door.edge,edge};
    }
  }
  return found;
}

async function main() {
  const {maps}=require('../src/maps-data').load(path.join(root,'maps-dump.json'));
  const calibrated = {};
  for (const {detail} of maps) {
    const gaps=await calibrate(detail);
    const count=Object.keys(gaps).length;
    if (!count) continue;
    calibrated[detail.id]=gaps;
    console.log(detail.key,count);
  }
  const file=path.join(root,'door-gaps.json'), text=JSON.stringify({maps:calibrated})+'\n';
  if (!process.argv.includes('--check')) fs.writeFileSync(file,text);
  else if (text!==fs.readFileSync(file,'utf8')) throw Error('抽象图门洞与当前底图不一致');
}
if (require.main===module) main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={fitGap};
