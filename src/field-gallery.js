'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const { createHash,randomUUID }=require('node:crypto');

const upstream='https://raw.githubusercontent.com/SunLRikka/SunMap-Field/main/';
const manifestLimit=512*1024;
const maxImage=25*1024*1024;
const filePattern=/^[a-f0-9]{64}\.(?:png|jpg)$/;
const sha=data=>createHash('sha256').update(data).digest('hex');
const checked=(ok)=>{ if (!ok) throw Error('图库校验未通过'); };
const localName=item=>item.sha256+path.extname(item.file);
const empty=()=>({schema:1,images:[]});

function parseManifest(bytes) {
  checked(bytes.length<=manifestLimit);
  const data=JSON.parse(bytes.toString('utf8'));
  checked(data?.schema===1 && Array.isArray(data.images) && data.images.length>0 && data.images.length<=1000);
  const keys=new Set();
  let total=0;
  const images=data.images.map(({mapId,pointId,x,y,z,title,file,bytes,sha256})=>{
    checked(typeof mapId==='string' && /^[0-9a-f]{24}$/.test(mapId) &&
      typeof pointId==='string' && /^[a-z0-9][a-z0-9-]{1,63}$/.test(pointId) &&
      typeof title==='string' && title.trim() && title.length<=120 && !/[\x00-\x1f\x7f]/.test(title) &&
      [x,y,z].every(v=>Number.isFinite(v) && Math.abs(v)<10000) &&
      typeof file==='string' && /^images\/[a-z0-9][a-z0-9_-]{0,79}\.(png|jpg)$/.test(file) &&
      typeof sha256==='string' && /^[a-f0-9]{64}$/.test(sha256) &&
      Number.isSafeInteger(bytes) && bytes>0 && bytes<=maxImage);
    const key=mapId+'/'+pointId;
    checked(!keys.has(key));
    keys.add(key);
    total+=bytes;
    checked(total<=256*1024*1024);
    return {mapId,pointId,x,y,z,title,file,bytes,sha256};
  });
  return {schema:1,images};
}

async function download(request,file,limit) {
  const response=await request(upstream+file,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(60000)});
  checked(response.ok && !response.redirected && Number(response.headers.get('content-length')||0)<=limit);
  const chunks=[];
  let count=0;
  for await (const chunk of response.body) {
    count+=chunk.byteLength;
    checked(count<=limit);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,count);
}

function verified(bytes,item) {
  return bytes.length===item.bytes && sha(bytes)===item.sha256 &&
    (item.file.endsWith('.png') ? bytes.toString('hex',0,8)==='89504e470d0a1a0a' :
      bytes.toString('hex',0,3)==='ffd8ff' && bytes.toString('hex',bytes.length-2)==='ffd9');
}

function createFieldGallery(userData,request) {
  const dir=path.join(userData,'field-gallery');
  const manifest=path.join(dir,'manifest.json');
  let busy=false;
  async function folder(create=false) {
    if (create) await fs.mkdir(dir,{recursive:true});
    const info=await fs.lstat(dir);
    checked(info.isDirectory() && !info.isSymbolicLink());
  }
  async function read(file,limit) {
    const stat=await fs.lstat(file);
    checked(stat.isFile() && !stat.isSymbolicLink() && stat.size<=limit);
    return fs.readFile(file);
  }
  async function local() {
    try {
      await folder();
      return parseManifest(await read(manifest,manifestLimit));
    } catch (error) {
      if (error.code==='ENOENT') return empty();
      throw error;
    }
  }
  async function image(item) {
    try {
      const bytes=await read(path.join(dir,localName(item)),item.bytes);
      if (verified(bytes,item)) return bytes;
    } catch {}
    return null;
  }
  async function status() {
    const data=await local();
    return {ok:true,busy,installed:!!data.images.length,
      bytes:data.images.reduce((sum,i)=>sum+i.bytes,0),
      images:data.images.map(({mapId,pointId,title,...rest})=>({mapId,pointId,title,
        src:'app://data/field-gallery/'+localName(rest)}))};
  }
  async function replace(file,bytes) {
    const temp=path.join(dir,randomUUID()+'.part');
    try {
      await fs.writeFile(temp,bytes,{flag:'wx'});
      await fs.rename(temp,file);
    } finally {
      await fs.unlink(temp).catch(e=>{if (e.code!=='ENOENT') throw e;});
    }
  }
  async function prune(keep) {
    for (const name of await fs.readdir(dir)) {
      if (filePattern.test(name) && !keep.has(name)) await fs.unlink(path.join(dir,name));
    }
  }
  async function install() {
    const next=parseManifest(await download(request,'manifest.json',manifestLimit));
    await folder(true);
    const old=await local().catch(()=>empty());
    const keep=new Set(old.images.map(localName));
    const fresh=[];
    let committed=false;
    try {
      for (const item of next.images) {
        if (await image(item)) continue;
        const bytes=await download(request,item.file,item.bytes);
        checked(verified(bytes,item));
        const dest=path.join(dir,localName(item));
        await replace(dest,bytes);
        if (!keep.has(localName(item))) fresh.push(dest);
        checked(await image(item));
      }
      // 先落盘每张通过校验的图片，最后才一次替换清单。下载中断时旧清单仍然完整。
      const manifestBytes=Buffer.from(JSON.stringify(next));
      parseManifest(manifestBytes);
      await replace(manifest,manifestBytes);
      committed=true;
      await prune(new Set(next.images.map(localName)));
    } finally {
      if (!committed) for (const file of fresh) await fs.unlink(file).catch(()=>{});
    }
  }
  async function remove() {
    try { await folder(); } catch (e) { if (e.code==='ENOENT') return; throw e; }
    await fs.unlink(manifest).catch(e=>{if(e.code!=='ENOENT') throw e;});
    await prune(new Set());
  }
  async function action(kind) {
    const info=()=>status().catch(()=>({ok:false,installed:true,images:[],error:'本机图库清单损坏，可重新下载或删除。'}));
    if (kind==='status') return info();
    if (busy || !['install','update','remove'].includes(kind)) return {ok:false,error:'当前无法执行该操作。'};
    busy=true;
    let error;
    try {
      if (kind==='remove') await remove();
      else await install();
    } catch {
      error=kind==='remove'?'删除未完成，请检查图库目录是否可写。':'下载或校验未完成，请检查网络和磁盘后重试。';
    } finally {
      busy=false;
    }
    const result=await info();
    return error ? {...result,ok:false,error} : result;
  }
  async function serve(name) {
    if (!filePattern.test(name)) return null;
    try {
      const item=(await local()).images.find(i=>localName(i)===name);
      return item ? image(item) : null;
    } catch { return null; }
  }
  return {action,serve};
}

module.exports={createFieldGallery,parseManifest};
