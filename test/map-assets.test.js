'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { audit, taskImages, table } = require('../tools/audit-map-assets');
const doc = fs.readFileSync(path.join(__dirname,'../docs/map-assets.md'),'utf8').replaceAll('\r\n','\n');

test('任务图按正文、刷新点和简报解析，封面和历史截图单列', () => {
  const images = taskImages(
    {guides:{task:{body:[{html:'<img data-shot="body"/><img data-shot="../bad"/>'}],
      illustration:'cover.webp',shots:['body','old']}}},
    {points:{a:{images:['spawn.webp','body.webp']}}},
    {tasks:{a:{points:{b:{shot:'brief'}}}}},
  );
  assert.deepEqual([...images.shots],['body.webp','spawn.webp','brief.webp']);
  assert.deepEqual([...images.covers],['cover.webp.webp']);
  assert.deepEqual([...images.archived],['body.webp','old.webp']);
});

test('地图包清单可复算，仅允许文档中的空白或近透明瓦片缺图', () => {
  const report = audit();
  const files = require('../package.json').build.files;
  const covers = fs.readdirSync(path.join(__dirname,'../data/task-shots')).filter(f=>f.endsWith('.webp.webp'));
  const reserved = new Set(report.result['task-shots'].reservedFiles);
  assert.ok(covers.length && covers.every(f=>reserved.has(f)), '打包排除的封面不能是运行时攻略配图');
  for (const name of ['task-shots/*.webp.webp','task-shots/manifest.json','wiki-marker-calibration.json'])
    assert.ok(files.includes('!data/' + name));
  const expected = [...doc.matchAll(/^\| `([^\x60]+\.png)` \| (全透明|\d+ 个黑色像素，最大不透明度 \d+\/255) \|$/gm)]
    .map(m=>m[1]).sort();
  for (const [dir,stats] of Object.entries(report.result)) {
    assert.deepEqual(stats.missing,dir==='tiles' ? expected : [],dir);
    assert.deepEqual(stats.candidates,[],dir);
    assert.equal(stats.matched+stats.reserved,stats.files,dir);
  }
  assert.equal(report.legacy + report.covered, report.result['season-images'].matched);
  assert.equal(report.nearby, report.nearbyCovered);
  assert.deepEqual([report.legacy, report.covered, report.nearby], [204,149,139]);
  assert.ok(doc.includes(`${report.legacy} 张用于独立参考点，${report.covered} 张用于与第二赛季重叠的旧点`));
  assert.ok(doc.includes(`其中 ${report.nearby} 张`));
  assert.ok(doc.includes(table(report)), '请重新运行 node tools/audit-map-assets.js 更新地图资源清单');
});

test('补回的两张瓦片为独立的 256 像素 PNG，不能用透明占位文件替代', () => {
  const names = [...doc.matchAll(/`([^\x60]+\.png)`/g)].map(m=>m[1])
    .filter(name=>name.includes('/') && fs.existsSync(path.join(__dirname,'../data/tiles',name)));
  assert.equal(names.length,2);
  const files = names.map(name=>fs.readFileSync(path.join(__dirname,'../data/tiles',name)));
  for (const buffer of files) {
    assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(buffer.readUInt32BE(16),256);
    assert.equal(buffer.readUInt32BE(20),256);
    assert.ok(buffer.length>1024);
  }
  assert.ok(!files[0].equals(files[1]));
});
