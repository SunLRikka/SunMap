'use strict';

// 从本地行走记录挑出有实测坐标的原图。候选索引只留本机，逐张核对后才能进入图库。
// node tools/build-field-gallery.js [--shots <截图目录>]
// 本地从 gallery-candidates.json 选取已看过的 pointId、token 和 sha256，逐条填写 title，保存成数组。
// node tools/build-field-gallery.js --select <本地精选数组> --output <图库目录> [--shots <截图目录>]
// 仅图库目录的 manifest.json 和 images/ 可交付。候选记录、原图路径和精选数组均须留在本机。
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {parseArgs}=require('node:util');
const {splitRaids}=require('./analyze-raid-trails');
const {anonymous}=require('../src/walk-evidence');
const {defaultScreenshotDir}=require('../src/screenshot-path');
const {parseScreenshotFilename}=require('../src/parsers');
const {quaternionToEuler}=require('../src/projection');
const root=path.resolve(__dirname,'..');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const maxBytes=25*1024*1024;

function candidates(cache,walks,notes,shots) {
  const files=new Map(fs.readdirSync(shots,{withFileTypes:true}).filter(f=>f.isFile() && /\.png$/i.test(f.name))
    .map(f=>[anonymous(f.name),f.name]));
  const sessions=new Set(), events=[];
  for (const log of Object.values(cache.logs)) {
    if (!sessions.has(log.session)) events.push({type:'session',ts:log.session});
    sessions.add(log.session);
    events.push(...log.events);
  }
  const points=Object.entries(cache.shots).map(([token,shot])=>({...shot,token}));
  const result=[];
  for (const raid of splitRaids(events,points)) {
    const map=walks.maps.find(m=>m.id===raid.map || m.key===raid.map);
    if (!map) continue;
    const part=anonymous([anonymous(raid.identity || [map.id,raid.start]),raid.start]);
    const observed=map.floors.flatMap(f=>f.parts.filter(p=>p.part===part).flatMap(p=>p.observed));
    for (const note of notes.maps[map.id]?.fieldNotes || []) {
      if (note.photo || note.image || note.radius || note.kind!=='holiday') continue;
      for (const shot of raid.points) {
        const file=files.get(shot.token);
        if (!file || !observed.some(p=>p.ms===Math.round(shot.ts-raid.start) &&
          p.x===shot.x && p.y===shot.y && p.z===shot.z)) continue;
        const loc=parseScreenshotFilename(file);
        if (!loc || ['x','y','z'].some(axis=>loc[axis]!==shot[axis])) continue;
        const {x,y,z}=note.position;
        const dx=x-shot.x,dz=z-shot.z,dist=Math.hypot(dx,dz);
        if (!(dist>0 && dist<=25 && Math.abs(y-shot.y)<=4)) continue;
        const yaw=quaternionToEuler(loc.quaternion)[0]*Math.PI/180;
        const align=(Math.sin(yaw)*dx+Math.cos(yaw)*dz)/dist;
        if (align<0.6) continue;
        const bytes=fs.statSync(path.join(shots,file)).size;
        if (bytes<=0 || bytes>maxBytes) continue;
        result.push({pointId:note.id,mapId:map.id,x,y,z,token:shot.token,dist,align,bytes,
          score:align-.035*Math.abs(dist-7)});
      }
    }
  }
  return result.sort((a,b)=>b.score-a.score);
}

function validateImage(data) {
  if (!data.length || data.length>maxBytes || data.toString('hex',0,8)!=='89504e470d0a1a0a') throw Error('原图格式或大小无效');
  // 保持原始图像逐字节不变。带文本、EXIF、自定义块或尾随数据的文件交给人工复核。
  let start=8;
  const blocks=new Set();
  while (start+12<=data.length) {
    const size=data.readUInt32BE(start), key=data.toString('ascii',start+4,start+8);
    if (!['IHDR','IDAT','IEND','sRGB','pHYs','gAMA','cHRM','PLTE','tRNS'].includes(key)) throw Error('原图包含待复核的元数据');
    blocks.add(key);
    start+=size+12;
    if (key==='IEND') break;
  }
  if (start!==data.length || !['IHDR','IDAT','IEND'].every(k=>blocks.has(k))) throw Error('原图结构不完整');
}

function build(selected,rows,shots,output) {
  const files=new Map(fs.readdirSync(shots,{withFileTypes:true}).filter(f=>f.isFile()).map(f=>[anonymous(f.name),f.name]));
  const unique=new Set();
  if (!Array.isArray(selected)||!selected.length) throw Error('请先逐张核对候选截图');
  const entries=selected.map(({pointId,token,title,sha256})=>{
    const row=rows.find(r=>r.pointId===pointId && r.token===token);
    if (!row || !files.has(token) || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(pointId) ||
        !/^[a-f0-9]{24}$/.test(row.mapId) || ![row.x,row.y,row.z].every(Number.isFinite) ||
        unique.has(pointId)) throw Error('点位或原图不符合筛选范围');
    if (typeof title!=='string'|| !/^[\p{Script=Han}0-9 ·，。、（）]{2,60}$/u.test(title)) throw Error('请提供简短的中文位置说明');
    unique.add(pointId);
    const data=fs.readFileSync(path.join(shots,files.get(token)));
    validateImage(data);
    if (digest(data)!==sha256) throw Error('原图与核对时不符，请重新选取');
    const {mapId,x,z,y}=row;
    const image={pointId,mapId,x,z,y,title,file:'images/'+pointId+'.png',bytes:data.length,sha256};
    return {image,data};
  });
  const manifest={schema:1,images:entries.map(e=>e.image)};
  const outputFiles=[...entries.map(e=>[e.image.file,e.data]),['manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n')]];
  if (fs.existsSync(output)) {
    if (fs.lstatSync(output).isSymbolicLink()) throw Error('图库目录禁止链接');
    const allowed=new Set(['images',...outputFiles.map(([file])=>file)]);
    for (const file of fs.readdirSync(output,{recursive:true})) {
      if (!allowed.has(file.replaceAll('\\','/')) || fs.lstatSync(path.join(output,file)).isSymbolicLink()) throw Error('目标含额外文件，请改用独立空目录');
    }
  }
  for (const [file,data] of outputFiles) {
    const target=path.join(output,file);
    if (fs.existsSync(target) && !fs.readFileSync(target).equals(data)) throw Error('目标文件已存在且内容不同');
  }
  fs.mkdirSync(path.join(output,'images'),{recursive:true});
  for (const [file,data] of outputFiles) {
    const target=path.join(output,file);
    if (!fs.existsSync(target)) fs.writeFileSync(target,data,{flag:'wx'});
    if (!fs.readFileSync(target).equals(data)) throw Error('原件与图库文件不一致');
  }
  return manifest;
}

function main() {
  const {values}=parseArgs({options:{shots:{type:'string'},select:{type:'string'},output:{type:'string'}}});
  const dir=path.join(root,'tmp-walk-evidence');
  const shots=values.shots || defaultScreenshotDir();
  const rows=candidates(require(path.join(dir,'cache.json')),require(path.join(dir,'walks.json')),
    require('../data/field-notes.json'),shots);
  if (!values.select) {
    const names=new Map(fs.readdirSync(shots,{withFileTypes:true}).filter(e=>e.isFile()).map(e=>[anonymous(e.name),e.name]));
    for (const row of rows) row.sha256=digest(fs.readFileSync(path.join(shots,names.get(row.token))));
    fs.writeFileSync(path.join(dir,'gallery-candidates.json'),JSON.stringify(rows,null,2)+'\n');
    console.log('本地候选',Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.pointId)).map(([k,list])=>[k,list.length])));
    return;
  }
  const selected=JSON.parse(fs.readFileSync(values.select,'utf8'));
  const result=build(selected,rows,shots,values.output||path.join(dir,'gallery'));
  console.log('原图复核通过',result.images.length,'张，总字节',result.images.reduce((sum,i)=>sum+i.bytes,0));
}
module.exports={build,candidates,validateImage};
if (require.main===module) try { main(); } catch (e) {
  console.error(e.code||e.message);process.exitCode=1;
}
