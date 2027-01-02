'use strict';

// 汇总已经实际引用的图片。与地图、任务、原画、角色页共用解析规则，按相对文件名去重。
const fs = require('node:fs');
const path = require('node:path');
const { dependencies } = require('./audit-map-assets');
const { artCatalog, validWebp } = require('./fetch-item-icons');
const { libraryIcons } = require('./fetch-library-icons');
const { backgrounds,artAliases } = require('../renderer/common/item-art-data');
const { libraryBossRows,bossPortrait } = require('../renderer/common/boss-library');
const { buildPovodyrReport } = require('../renderer/common/boss-supplement');
const { traderPortraitUrl } = require('../renderer/common/mascot-portraits');
const { skills } = require('../renderer/common/progress-data');
const { missingSkillIcons } = require('../renderer/common/missing-skill-icons');
const root = path.resolve(__dirname,'..');
const reportFile = path.join(root,'docs','image-inventory.md');
const labels = {
  'trait-icons':'赛季特质','hideout-icons':'藏身处','profile-icons':'角色和技能',
  'trader-portraits':'商人','boss-portraits':'Boss','item-icons':'物品小图和大图','item-art':'物品原画',
  'task-shots':'任务攻略和刷点','season-images':'赛季文件','storyline-images':'剧情步骤',
  'storyline-icons':'剧情图标',maps:'地图底图',icons:'地图标记',tiles:'地图瓦片',renderer:'界面静态图片',
};
const escape = value => String(value).replaceAll('|','\\|').replace(/[\r\n]+/g,' ');
function inspect(file) {
  let bytes;
  try { bytes=fs.readFileSync(file); }
  catch (e) { if (e.code==='ENOENT') return '缺图'; throw e; }
  // 部分历史 Boss 头像用 .webp 文件名保存了有效 PNG，渲染器可按图像内容识别。
  const png=bytes.length>32 && bytes.toString('hex',0,8)==='89504e470d0a1a0a';
  switch (png ? '.png' : path.extname(file).toLowerCase()) {
    case '.webp': return validWebp(bytes) ? '' : 'WebP 文件异常';
    case '.png': return png && bytes.toString('ascii',12,16)==='IHDR' &&
      bytes.toString('ascii',bytes.length-8,bytes.length-4)==='IEND' ? '' : 'PNG 文件异常';
    case '.svg': return /<svg[\s>]/.test(bytes.toString('utf8')) ? '' : 'SVG 文件异常';
    default: return bytes.length ? '' : '空文件';
  }
}

function refs() {
  const groups = Object.fromEntries(Object.keys(labels).map(key=>[key,new Map()]));
  function add(dir,file,name='',id='') {
    if (!file || !groups[dir] || !/^[\w./-]+$/.test(file) || file.includes('..') || path.isAbsolute(file)) throw Error('图片路径无效 '+dir+'/'+file);
    if (!groups[dir].has(file)) groups[dir].set(file,{file,name,id});
  }
  return {groups,add};
}

async function collect() {
  const {groups,add}=refs();
  const map=dependencies();
  for (const [key,list] of Object.entries(map)) if (list instanceof Set) for (const file of list) add(key,file);
  for (const {dir,file,name,id} of libraryIcons()) add(dir,file,name,id);
  const items=await artCatalog();
  for (const item of items) {
    for (const file of [item.icon,item.grid]) add('item-icons',file,item.name,item.id);
    add('item-art',(artAliases[item.id] || item.id)+'.webp',item.name,item.id);
  }
  for (const id of Object.keys(backgrounds)) add('item-art',(artAliases[id] || id)+'.webp','',id);
  for (const key of ['skill','pmc','experience','locked','unlocked','loyalty','standing','flea',...Object.keys(skills)]) {
    if (!missingSkillIcons.includes(key)) add('profile-icons',key+'.webp',skills[key]||key,key);
  }
  const wiki=require('../data/wiki-boss-details.json');
  const bosses=Object.values(require('../data/bosses-dump.json').modes).flat();
  for (const row of libraryBossRows(bosses,wiki,buildPovodyrReport(wiki))) {
    const file=bossPortrait(row,false,String).match(/boss-portraits\/([\w.-]+)/)[1];
    add('boss-portraits',file,row.name,row.id);
  }
  for (const table of [require('../data/economy-dump.json').traders,require('../data/quests-dump.json').traders]) {
    for (const t of Object.values(table)) {
      const url=traderPortraitUrl(t.slug);
      if (url) add('trader-portraits',path.basename(url),t.name,t.slug);
    }
  }
  const renderer=path.join(root,'renderer');
  for (const [id,title,avatar,,steps] of require('../renderer/common/tutorials').lessons) {
    add('renderer','guides/'+avatar+'.png',title);
    steps.forEach((step,n)=>add('renderer','guides/lesson-'+id+'-'+(n+1)+'.webp',title+' · '+step.title));
  }
  for (const [art,label] of require('../src/raid-effect-signatures')) add('renderer','mascots/'+art+'.png',label);
  for (const file of fs.readdirSync(renderer,{recursive:true})) {
    if (/\.(?:png|svg|webp|gif)$/i.test(file)) add('renderer',file.replaceAll('\\','/'));
    if (!/\.(js|css|html)$/.test(file)) continue;
    const code=fs.readFileSync(path.join(renderer,file),'utf8');
    for (const [,protocol,url] of code.matchAll(/(?:(app:\/\/renderer\/)|(?:src=|url\()\s*["']?(?:\.\/)?)([\w./-]+\.(?:svg|png|webp|gif))(?=["')])/g)) {
      const ref=protocol || file.endsWith('.js') ? url : path.join(path.dirname(file),url);
      add('renderer',ref.replaceAll('\\','/'));
    }
  }
  return groups;
}

async function inventory() {
  const groups=await collect();
  const docs=fs.readFileSync(path.join(root,'docs','map-assets.md'),'utf8');
  const transparent=new Set([...docs.matchAll(/^\| \x60([^\x60]+\.png)\x60 \| (?:全透明|\d+ 个黑色像素，最大不透明度 \d+\/255) \|\r?$/gm)].map(m=>m[1]));
  const rows=[],missing=[];
  for (const [dir,group] of Object.entries(groups)) {
    let found=0,excluded=0;
    for (const item of [...group.values()].sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0)) {
      const rel=(dir==='renderer'?'renderer':'data/'+dir)+'/'+item.file;
      const status=inspect(path.join(root,rel));
      if (!status) found++;
      else if (status==='缺图' && dir==='tiles' && transparent.has(item.file)) excluded++;
      else missing.push({...item,dir,rel,status});
    }
    rows.push({dir,total:group.size,found,excluded,missing:group.size-found-excluded});
  }
  return {rows,missing};
}

function checkSpt(base,report) {
  const source=path.resolve(base,'SPT_Runtime','SPT_Data');
  const perks=JSON.parse(fs.readFileSync(path.join(source,'database','season','perks.json'),'utf8'));
  // 特质卡 ID 对应 imageUrl 文件名，与 SPT 自身的 perk.id 不同。绝不按近似译名套图。
  const images=new Set();
  for (const entry of Object.values(perks).flat()) {
    const id=entry.imageUrl?.match(/^\/files\/seasonal-perks\/([a-f0-9]{24})\.png$/)?.[1];
    if (id && !inspect(path.join(source,'images','seasonal-perks',id+'.png'))) images.add(id);
  }
  const wanted=libraryIcons().filter(x=>x.dir==='trait-icons');
  const usable=report.missing.filter(x=>x.dir==='trait-icons' && images.has(x.id));
  return {available:images.size,matched:wanted.filter(x=>images.has(x.id)).length,
    usable:usable.map(x=>({name:x.name,file:'images/seasonal-perks/'+x.id+'.png'}))};
}

function markdown({rows,missing}) {
  const lines=['# 本地缺图清单','',
    '运行 `node tools/audit-images.js` 按当前快照和本地文件重建，`--check` 只核对清单。全程离线。按文件去重，检查文件是否存在及主要图片格式标识，不做逐像素解码。','',
    '| 资源 | 预期文件 | 已有 | 有意留空 | 待处理 |','|---|---:|---:|---:|---:|'];
  for (const r of rows) lines.push('| '+[labels[r.dir],r.total,r.found,r.excluded,r.missing].join(' | ')+' |');
  lines.push('','地图按[地图资源核对](map-assets.md)的运行时引用统计，透明瓦片单列。物品含剧情及任务专用图，共图只计一次。界面静态图片覆盖 HTML、CSS 与渲染代码中的固定引用。换装由专用验收脚本另查。','',
    '## 待处理文件','',
    '| 资源 | 名称 | 状态 | 目标路径 |','|---|---|---|---|');
  for (const row of missing) lines.push('| '+[labels[row.dir],escape(row.name||row.id||'—'),row.status,'`'+row.rel+'`'].join(' | ')+' |');
  if (!missing.length) lines.push('| — | — | 已齐备 | — |');
  lines.push('','## 共用图标','',
    '以下技能尚未绑定专属主图，沿用通用技能图标。可用 `python tools/export-profile-icons.py ../SPT --check` 核对原版图标表。','',
    missingSkillIcons.map(id=>skills[id]+'（'+id+'）').join('、')+'。','',
    '## 维护','',
    '- 本地先运行 `node tools/audit-images.js --spt=../SPT`，按 SPT 的特质图片 ID 核对可补项。仅打印可复用来源，不按相似名称配图。','- 需要联网时单独运行 `node tools/fetch-library-icons.js`。仅取缺失的特质和设施图，默认尝试一条，`--limit=2` 最多两条。共用中文 Wiki 缓存和限流，404 七天内跳过，限流立即停止。不会覆盖已有文件，结束时重建清单。','- 物品和剧情使用 `node tools/fetch-item-icons.js`。地图、任务、赛季文件和剧情步骤由各自的维护脚本管理。客户端启动和日常刷价不会触发中文 Wiki 补图。','');
  return lines.join('\n');
}
async function writeInventory({check=false,spt}={}) {
  const report=await inventory();
  if (spt) console.log('SPT '+JSON.stringify(checkSpt(spt,report)));
  const content=markdown(report);
  const old=fs.existsSync(reportFile)?fs.readFileSync(reportFile,'utf8').replaceAll('\r\n','\n'):'';
  if (content!==old) {
    if (check) throw Error('缺图清单已变化，请运行 node tools/audit-images.js');
    fs.writeFileSync(reportFile,content);
  }
  console.log('图片分类 '+report.rows.length+'，待处理 '+report.missing.length+'，清单 docs/image-inventory.md');
}
module.exports={inventory,markdown,writeInventory,checkSpt,inspect};
if (require.main===module) writeInventory({check:process.argv.includes('--check'),
  spt:process.argv.find(s=>s.startsWith('--spt='))?.slice(6)}).catch(error=>{console.error(error);process.exitCode=1;});
