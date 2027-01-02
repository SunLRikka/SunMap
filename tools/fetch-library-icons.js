'use strict';

// 只从维护命令补缺。离线核对、客户端启动、价格刷新和打包都不调用 main。
const fs = require('node:fs');
const path = require('node:path');
const { wikiFetch } = require('./lib/wiki-fetch');
const { validWebp } = require('./fetch-item-icons');

const root = path.resolve(__dirname,'..');
function libraryIcons(traits = require('../data/traits-dump.json').traits,
    facilities = require('../data/market-dump.json').hideout.modules) {
  const entries = [];
  for (const [source, dir, rows] of [['traits','trait-icons',traits],['hideout','hideout-icons',facilities]]) {
    for (const item of rows) {
      if (!/^[a-f0-9]{24}$/.test(item.id)) throw Error('图标 ID 无效');
      // 圣诞树使用手工核对的图名。固定 ID 的普通设施在 SPT 中也没有同名文件。
      const tree = dir==='hideout-icons' && item.normalizedName==='christmas-tree';
      const file = (tree ? 'christmas-tree' : item.id)+'.webp';
      entries.push({dir,file,id:item.id,name:item.name,
        url:tree ? null : 'https://www.eftarkov.com/uploads/'+source+'/'+file});
    }
  }
  return entries;
}

async function fillMissing({entries=libraryIcons(), repo=root, request=wikiFetch, limit=1, now=Date.now}={}) {
  if (![1,2].includes(limit)) throw Error('单次维护只允许处理 1 或 2 条');
  const attempts = path.join(repo,'output','library-icon-attempts');
  const queue = [];
  for (const entry of entries) {
    const dest = path.join(repo,'data',entry.dir,entry.file);
    if (!entry.url || fs.existsSync(dest)) continue;
    // 404 按文件单独冷却。持续缺失的第一个图标不能占满其余条目的低频额度。
    const marker = path.join(attempts,entry.dir+'-'+entry.file);
    const last = fs.statSync(marker,{throwIfNoEntry:false})?.mtimeMs;
    if (last != null && now()-last < 7*86400000) continue;
    queue.push({...entry,dest,marker,last:last||0});
  }
  const result = {pending:queue.length, added:[], failed:[]};
  for (const item of queue.sort((a,b)=>a.last-b.last).slice(0,limit)) {
    const response = await request(item.url,{timeoutMs:15000});
    if (response.status!==404 && !response.ok) throw Error('中文 Wiki 暂停抓取 HTTP '+response.status);
    const bytes = response.ok ? Buffer.from(await response.arrayBuffer()) : null;
    if (!bytes || !validWebp(bytes)) {
      fs.mkdirSync(attempts,{recursive:true});
      const reason=bytes ? 'WebP 校验失败' : 'HTTP 404';
      fs.writeFileSync(item.marker,reason);
      result.failed.push(item.file+' '+reason);
      if (bytes) break;
      continue;
    }
    fs.mkdirSync(path.dirname(item.dest),{recursive:true});
    // 不覆盖并行补入的资料。只有完整的图像才能进入资源目录。
    const part=item.dest+'.'+process.pid+'.part';
    try {
      fs.writeFileSync(part,bytes,{flag:'wx'});
      fs.linkSync(part,item.dest);
    } finally {
      if (fs.existsSync(part)) fs.unlinkSync(part);
    }
    if (!fs.readFileSync(item.dest).equals(bytes)) throw Error('图标写入校验失败');
    result.added.push(item.file);
  }
  return result;
}

async function main() {
  const arg = process.argv.find(x=>x.startsWith('--limit='));
  try {
    console.log(JSON.stringify(await fillMissing({limit:arg ? Number(arg.slice(8)) : 1})));
  } finally {
    await require('./audit-images').writeInventory();
  }
}

module.exports = {libraryIcons,fillMissing};
if (require.main === module) main().catch(error=>{ console.error(error.message); process.exitCode=1; });
