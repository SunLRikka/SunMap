import { atlasClient } from './atlas-client.js';
import { loadBatch, sceneSectors } from './atlas-load.js';
import { createModel } from './atlas-gl.js';

// 只在离屏 canvas 装配。直到最后一张材质上传且通过校验，2D 舞台都保持原样。
export async function prepareScene(id, offline, signal, report) {
  const canvas=document.createElement('canvas');
  canvas.className='atlas-canvas atlas-model';
  const model=createModel(canvas);
  let client, cached=0, invalidCache=false;
  async function read(action,params) {
    try { return await client.read(action,params); }
    catch (error) {
      // 显卡或纹理上传失败时重新下载没有帮助。只把离线读模型失败交给补齐提示。
      if (offline && !signal.aborted) invalidCache=true;
      throw error;
    }
  }
  const idle=()=>new Promise(resolve=>setTimeout(resolve,0));
  const stop=()=>client?.close();
  signal.addEventListener('abort',stop,{once:true});
  try {
    signal.throwIfAborted();
    client=atlasClient(id);
    const {data}=await read('manifest',{offline});
    const sectors=sceneSectors(data);
    async function batch(items,load,start,end,concurrency) {
      let last;
      const run=loadBatch(items,{signal,load,concurrency,retryDelay:offline?0:450,progress:p=>{
        last=p;
        report(Math.floor(start+(end-start)*(p.total?p.done/p.total:1)));
      }});
      if(!await run()) throw Error(last?.error || '加载中止');
    }
    await batch(sectors,async sector=>{
      const block=await read('sector',{sector});
      signal.throwIfAborted();
      try {
        await model.upload(sector.id,block,data.materials,idle);
        if (block.local) cached++;
      } catch(error) { model.drop(sector.id); throw error; }
    },1,75,3);
    const files=new Map();
    for (const part of model.parts.values()) for (const {mat} of part.groups) {
      if(mat?.file && mat.hash) files.set(mat.file,mat.hash);
    }
    await batch(files,async ([file,hash])=>{
      const {bitmap}=await read('image',{path:'data/model-quality/'+id+'/'+file,hash});
      try { signal.throwIfAborted(); model.texture(file,bitmap); }
      finally { bitmap.close(); }
      await idle();
    },75,99,5);
    const {data:ground,persisted,reused}=await client.read('finish');
    signal.throwIfAborted();
    if(canvas.getContext('webgl2').isContextLost()) throw Error('显存不足，请重试');
    Object.assign(canvas.dataset,{total:sectors.length,loaded:sectors.length,cached,ground:reused?'cached':'built',ready:'1'});
    return {id,model,canvas,ground,persisted,sectors,bounds:data.bounds,dispose:()=>model.destroy()};
  } catch(error) {
    model.destroy();
    if (invalidCache) error.invalidCache=true;
    throw error;
  } finally { signal.removeEventListener('abort',stop); stop(); }
}
