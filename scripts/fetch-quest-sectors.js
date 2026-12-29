'use strict';
// 复核只取街区救护车和周围地面所需的公开低模。与客户端共用资源白名单，缓存绝不覆盖。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { atlasUrl } = require('../src/atlas-source');
const { requiredSectors } = require('./quest-vehicle-evidence');
const assert = require('node:assert/strict');

async function get(file) {
  const url = atlasUrl(file);
  assert.ok(url, '资源路径不受支持');
  const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(75000)});
  if (!response.ok) throw Error(file+' 返回 '+response.status);
  return response.json();
}
async function collect(dir) {
  const read = name => JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
  const prefix = '/data/geometry-quality/streets/low/';
  const save = (file,data) => fs.writeFileSync(path.join(dir,file),data,{flag:'wx'});
  const has = file => fs.existsSync(path.join(dir,file));
  const scenes = read('scenes.json');
  if (!has('manifest.json')) save('manifest.json',JSON.stringify(await get(prefix+'manifest.json')));
  const manifest = read('manifest.json');
  const needed = requiredSectors(manifest,scenes);
  for (const s of needed) {
    const {id,sha256,stats:{bytes}} = s;
    assert.match(id,/^s_-?\d{1,4}_-?\d{1,4}$/);
    const meta = id+'.json', binary = id+'.bin';
    const sector = has(meta) ? read(meta) : await get(prefix+s.file);
    assert.equal(sector.sha256,sha256);
    if (!has(meta)) save(meta,JSON.stringify(sector));
    const chunks = [];
    if (has(binary)) chunks.push(fs.readFileSync(path.join(dir,binary)));
    else for (let offset=0; offset<bytes; offset+=4194304) {
      const size=Math.min(4194304,bytes-offset);
      const chunk=await get('/api/streets-geometry/low/'+id+'?offset='+offset+'&length='+size+'&version='+sha256);
      const data=Buffer.from(chunk.data,'base64');
      assert.equal(data.length,size);
      chunks.push(data);
    }
    const data=Buffer.concat(chunks);
    assert.equal(data.length,bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'),sha256,id);
    if (!has(binary)) save(binary,data);
    console.log('PASS',id);
  }
  console.log('区块校验通过',needed.length);
}
collect(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;});
