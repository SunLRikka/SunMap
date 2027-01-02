// 留在 app://renderer 的 IndexedDB 中。文件只按点位索引，导出的包不包含路径、原文件名或战局标识。
let database;
function store(mode, task) {
  database ??= new Promise((resolve,reject)=>{
    const open = indexedDB.open('sunmap-review-photos',1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  return database.then(db=>new Promise((resolve,reject)=>{
    const tx = db.transaction('photos',mode);
    const read = task(tx.objectStore('photos'));
    tx.oncomplete = () => resolve(read.result);
    tx.onabort = () => reject(tx.error);
  }));
}

export const photoKey = (mode, p) => [mode,p.mapId,p.kind,p.x,p.y,p.z,p.source].join('/');
const changes = typeof window === 'undefined' ? null : new BroadcastChannel('sunmap-review-photos');
export function onPhotoChange(listener) {
  changes?.addEventListener('message',e=>listener(e.data));
}
export const readPhoto = key => store('readonly',s=>s.get(key));
export async function writePhoto(key,photo) {
  const record = photo && {...photo,revision:crypto.randomUUID()};
  await store('readwrite',s=>record ? s.put(record,key) : s.delete(key));
  changes?.postMessage({key,available:!!record});
  return record;
}

// 导出后可能有人在地图卡片中换了图。仅标记那一版，不能把新图或改过的反馈一起标为已提交。
export async function updatePhoto(key, edit) {
  let changed;
  await store('readwrite',s=>{
    const read = s.get(key);
    read.onsuccess=()=>{
      if (!read.result) return;
      changed = edit(read.result);
      if (changed) s.put(changed,key);
    };
    return read;
  });
  if (changed) changes?.postMessage({key,available:true});
  return changed;
}
export const photoKeys = () => store('readonly',s=>s.getAllKeys());

export async function photoBlob(source) {
  const blob = typeof source === 'string' ? await (await fetch(source)).blob() : source;
  if (!blob || blob.size > 32*1024*1024 || !/^image\/(jpeg|png|webp)$/.test(blob.type)) throw Error('请选择 32 MB 以内的游戏截图');
  // 重新编码去掉照片元信息。画面中的昵称和聊天仍需在分享前自行检查。
  const image = await createImageBitmap(blob);
  try {
    const ratio = Math.min(1,1920/image.width,1440/image.height);
    const canvas = new OffscreenCanvas(Math.round(image.width*ratio),Math.round(image.height*ratio));
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.convertToBlob({type:'image/jpeg',quality:.91});
  } finally { image.close(); }
}

// JPEG 已经压缩。ZIP 存储模式不依赖额外运行库，统一使用生成的 ASCII 文件名。
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for (let i=0;i<8;i++) n=(n>>>1)^((n&1)?0xedb88320:0);
  return n;
});
export async function photoArchive(rows) {
  if (!rows.length || rows.length > 80) throw Error('每次选择 1 到 80 项');
  const encoder = new TextEncoder();
  const manifest = rows.map(({point},i)=>({ ...point, image:'photo-'+(i+1)+'.jpg' }));
  const files = rows.map((r,i)=>[manifest[i].image,r.image]);
  files.push(['points.json',new Blob([JSON.stringify({format:'sunmap-evidence-v1',points:manifest},null,2)])]);
  const local=[], directory=[];
  let offset=0, size=0;
  function header(bytes,fields) {
    const out=new DataView(new ArrayBuffer(bytes));
    for (const [at,n,short] of fields) out[short?'setUint16':'setUint32'](at,n,true);
    return out;
  }
  for (const [name,data] of files) {
    const file=encoder.encode(name);
    if (!data?.size || offset+data.size>128*1024*1024) throw Error('图片缺失或合计超过 128 MB，请分批打包');
    let crc=-1;
    for(const v of new Uint8Array(await data.arrayBuffer())) crc=(crc>>>8)^crcTable[(crc^v)&255];
    const fields=[[4,20,1],[12,33,1],[14,~crc],[18,data.size],[22,data.size],[26,file.length,1]];
    local.push(header(30,[[0,0x04034b50],...fields]),file,data);
    directory.push(header(46,[[0,0x02014b50],[4,20,1],...fields.map(([k,...v])=>[k+2,...v]),[42,offset]]),file);
    offset+=30+file.length+data.size;
    size+=46+file.length;
  }
  return new Blob([...local,...directory,header(22,[[0,0x06054b50],[8,files.length,1],[10,files.length,1],[12,size],[16,offset]])],{type:'application/zip'});
}
