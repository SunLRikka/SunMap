import * as contract from './restock-contract.js';
import * as players from './player-state.js';
const { SOUNDS } = globalThis.SunMapRestock || contract.default;
const { TRADER_IDS } = globalThis.AquaPlayerState || players.default;
const RATE = 24000;
const seconds = 3;
const defaults = new Map(Object.entries(TRADER_IDS).map(([name,id]) => [id,name]));
export const defaultSound = id => defaults.get(id) || 'shop';

// 短促的器物拟音。每次试听和补货共用同一个波形，不依赖游戏目录或在线音源。
export function soundSamples(key) {
  const samples = new Float32Array(RATE);
  let seed = 13, end = 0;
  function hit(at, duration, hz, gain, noise = 0, sweep = 0, decay = 6) {
    const offset = Math.round(at * RATE), count = Math.round(duration * RATE);
    end = Math.max(end, offset + count);
    for (let i = 0; i < count; i++) {
      const x = i / count, t = i / RATE;
      const env = Math.min(1, i / 72, (count-i) / 180) * Math.exp(-decay * x);
      const sine = Math.sin(2 * Math.PI * t * (hz + sweep * x / 2));
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[offset+i] += gain * env * (sine * (1-noise) + noise * (seed / 2147483648 - 1));
    }
  }
  switch (key) {
    case 'prapor':
      hit(0,.12,330,.55,.36,-180); hit(.12,.12,1250,.44,.38); hit(.135,.26,280,.5,.15,-130); break;
    case 'therapist':
      for (const t of [0,.23]) hit(t,.139,1060,.26,0,0,.55);
      break;
    case 'fence':
      hit(0,.23,485,.38,.7,-170); hit(.11,.25,785,.28,.14,-270,2); hit(.36,.095,320,.44,.65); break;
    case 'skier':
      for (const [t,f] of [[0,1970],[.073,2260],[.19,1780],[.26,2150]]) {
        hit(t,.31,f,.22,.04); hit(t,.16,f*1.53,.13);
      }
      break;
    case 'peacekeeper':
      for (const t of [0,.115,.34]) hit(t,t === .34 ? .21 : .07,675,.28,.03,0,.6);
      break;
    case 'mechanic':
      for (let i=0;i<8;i++) hit(i*.043,.06,1020+90*i,.48,.42,-440);
      hit(.38,.18,374,.6,.25); break;
    case 'ragman':
      for (let i=0;i<21;i++) hit(i*.014,.037,430+53*i,.28,.53,350,2);
      hit(.33,.16,630,.38,.26,-250); break;
    case 'jaeger':
      hit(0,.19,1210,.3,0,970,1.5); hit(.22,.28,1840,.3,0,-820,2.5); break;
    case 'ref':
      hit(0,.35,1920,.21,.04,75,1); hit(0,.35,1950,.14,.04,75,1); break;
    default:
      hit(0,.13,470,.4,.24); hit(.085,.77,1370,.33); hit(.085,.39,3060,.14);
  }
  return samples.slice(0,end);
}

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
  const rows = sounds.filter(row => row.sound !== 'mute');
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
    const data = clip || soundSamples(Object.hasOwn(SOUNDS,sound) ? sound : defaultSound(id));
    const buffer = ctx.createBuffer(1,data.length,RATE);
    buffer.copyToChannel(data,0);
    return buffer;
  }));
  if (audition && token !== previewToken) return '';
  const gain = ctx.createGain();
  gain.gain.value = volume / 100;
  gain.connect(ctx.destination);
  for (const buffer of buffers) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    // 同时补货按商人依次响，后台播放也不用依赖被节流的页面定时器。
    const start = audition ? ctx.currentTime : Math.max(ctx.currentTime,nextAt);
    source.start(start);
    if (audition) preview = source;
    else nextAt = start + buffer.duration + .11;
  }
  return fallback ? '本地片段不可用，已播放商人默认音效。' : '';
}
