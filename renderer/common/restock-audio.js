const RATE = 24000;
const seconds = 3;
// 用户选择的文件只留下限长、单声道的试听片段。设置、日志和房间里均不存文件名或路径。
export async function importClip(file) {
  if (!file.size || file.size > 2*1024*1024 || !/\.(mp3|wav|ogg)$/i.test(file.name))
    throw Error('请选择 2 MB 以内的 MP3、WAV 或 OGG。');
  const offline = new OfflineAudioContext(1, RATE * seconds, RATE);
  const decoded = await offline.decodeAudioData(await file.arrayBuffer());
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const clip = (await offline.startRendering()).getChannelData(0).slice(0, decoded.length);
  let peak = 0;
  for (const sample of clip) peak = Math.max(peak,Math.abs(sample));
  if (!(peak > .0001)) throw Error('开头 3 秒没有可用声音。');
  for (let i=0;i<clip.length;i++) clip[i] *= .48/peak * Math.min(1,i/96,(clip.length-i)/360);
  return clip;
}

function clips(mode, entries, readId) {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open('sunmap-restock',1);
    open.onupgradeneeded = () => open.result.createObjectStore('clips');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('clips',readId ? 'readonly' : 'readwrite');
        const store = tx.objectStore('clips');
        const request = readId && store.get(mode + '/' + readId);
        for (const [id,clip] of entries) store.put(clip,mode + '/' + id);
        tx.oncomplete = () => resolve(request?.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
export const saveClips = (mode,entries) => entries.length ? clips(mode,entries) : Promise.resolve();
export const readClip = (mode,id) => clips(mode,[],id);

let context, preview, previewToken = 0, nextAt = 0;
export function stopPreview() {
  previewToken++;
  preview?.stop();
  preview = null;
}
export async function playRestock({mode, volume, sounds}, audition = false) {
  if (audition) stopPreview();
  const token = previewToken;
  if (!volume) return '音量为 0，调高后可试听。';
  const rows = sounds.filter(row => row.sound === 'custom');
  if (!rows.length) return '当前商人已静音。';
  if (!context || context.state === 'closed') context = new AudioContext();
  const ctx = context;
  if (ctx.state !== 'running') await ctx.resume();
  let fallback = false;
  const buffers = await Promise.all(rows.map(async ({ id, sound, clip }) => {
    if (sound === 'custom' && !clip) {
      clip = await readClip(mode,id).catch(() => null);
      if (!(clip instanceof Float32Array) || !clip.length || clip.length > RATE*seconds) {
        fallback = true;
        clip = null;
      }
    }
    if (!(clip instanceof Float32Array) || !clip.length || clip.length > RATE*seconds) return null;
    const data = clip;
    const buffer = ctx.createBuffer(1,data.length,RATE);
    buffer.copyToChannel(data,0);
    return buffer;
  }));
  if (audition && token !== previewToken) return '';
  const gain = ctx.createGain();
  gain.gain.value = volume / 100;
  gain.connect(ctx.destination);
  for (const buffer of buffers.filter(Boolean)) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    // 同时补货按商人依次响，后台播放也不用依赖被节流的页面定时器。
    const start = audition ? ctx.currentTime : Math.max(ctx.currentTime,nextAt);
    source.start(start);
    if (audition) preview = source;
    else nextAt = start + buffer.duration + .11;
  }
  return fallback ? '本地片段不可用，请重新导入。' : '';
}
