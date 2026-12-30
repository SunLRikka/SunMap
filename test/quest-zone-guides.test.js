const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { applyQuestsOverlay } = require('../src/quests-data');
const data = path.resolve(__dirname, '../data');
const tasks = require('../data/quests-dump.json').tasks;
const wiki = require('../data/wiki-guides.json').maps;
const guides = require('../data/task-guides.json').guides;
const bindings = require('../data/task-briefs.json').zoneMarkers;
const nearby = import('../renderer/common/nearby-spawn.js');
const wikiData = import('../renderer/common/task-wiki-data.js');

async function loadTask(name, edit) {
  const task = structuredClone(tasks.find(t => t.name === name));
  edit?.(task);
  const dump = { tasks: [task] };
  applyQuestsOverlay(dump, data);
  (await wikiData).applyTaskWikiData(dump, require('../data/task-spawn-images.json'));
  return task;
}

const zones = (task, type) => task.objectives.filter(o => !type || o.type === type).flatMap(o => o.zones || []);
const distance = (point, marker) => Math.hypot(point.x - marker.position.x, point.z - marker.position.z);

test('每条判定区绑定都指向本任务、本图的离线攻略和实际存在的图片', async () => {
  const { guideSpawnImages } = await nearby;
  for (const [id, entries] of Object.entries(bindings)) {
    const html = guides[id].guideHtml;
    for (const [key, value] of Object.entries(entries)) {
      const [, , map] = key.split('|');
      const marker = value.markerId || value;
      const record = wiki[map].find(g => g.id === marker && g.kind === 'task' && g.taskIds.includes(id));
      assert.ok(record, key);
      const urls = value.shots?.map(s => 'app://data/task-shots/' + s + '.webp') ||
        guideSpawnImages(html, map, '', 1, 1, marker);
      assert.ok(urls.length, key);
      for (const url of urls) {
        const filename = path.basename(url);
        assert.ok(html.includes('data-shot="' + path.parse(filename).name + '"'), key);
        assert.ok(fs.existsSync(path.join(data, 'task-shots', filename)), key);
      }
    }
  }
});

test('调换判定区顺序，油罐车、装甲车、气象站和货箱仍各自对应同名且最近的标记', async () => {
  const { guideSpawnImages } = await nearby;
  for (const name of ['油料快车', '猎虎行动', '燃油危机', '稳定信号', '无主货物', '黑天鹅计划', '无中生有 - 储备站']) {
    const task = await loadTask(name, task => task.objectives.forEach(o => o.zones?.reverse()));
    const images = new Set();
    for (const o of task.objectives.filter(o => o.type === 'mark')) {
      for (const [idx, z] of o.zones.entries()) {
        const markers = wiki[z.map].filter(g => g.kind === 'task' && g.taskIds.includes(task.id) && g.description.includes(o.text));
        const closest = markers.sort((a, b) => distance(z, a) - distance(z, b))[0];
        assert.ok(closest && distance(z, closest) < 18, name);
        assert.equal(z.zoneGuideMarker, closest.id, name);
        const photos = guideSpawnImages(guides[task.id].guideHtml, z.map, o.text, idx + 1, o.zones.length, z.zoneGuideMarker, task);
        assert.ok(photos.length, name);
        images.add(photos[0]);
      }
    }
    assert.ok(images.size > 1, name);
    assert.equal(images.size, zones(task, 'mark').length, name);
  }
});

test('同船安放保留两个目标，秘密撤离点按地点共图，弹药箱使用各自的离线原图', async () => {
  const boat = zones(await loadTask('渔具'), 'plantItem');
  assert.equal(boat.length, 2);
  assert.ok(boat[0].zoneGuideMarker);
  assert.equal(boat[0].zoneGuideMarker, boat[1].zoneGuideMarker);
  const exits = zones(await loadTask('事倍功半'), 'visit');
  assert.ok(exits.every(z => z.zoneGuideMarker));
  assert.equal(new Set(exits.map(z => z.zoneGuideMarker)).size, 2);
  const crates = zones(await loadTask('反将一军'), 'plantItem');
  assert.equal(new Set(crates.map(z => z.imageUrls[0])).size, 3);
  for (const z of crates) {
    const marker = wiki[z.map].find(g => g.id === z.zoneGuideMarker);
    assert.ok(marker.images.some(s => path.parse(s.split('?')[0]).name === path.parse(z.imageUrls[0]).name));
  }
});

test('未核实的远端、换图换层、标记冲突、目标变化和已有图片均不借图', async () => {
  const { guideSpawnImages } = await nearby;
  const visits = zones(await loadTask('观察员'), 'visit');
  assert.equal(visits.filter(z => !z.zoneGuideMarker).length, 1);
  const changed = await loadTask('稳定信号', task => {
    const [map, floor, position, marker, image] = zones(task, 'mark');
    map.map = 'other';
    floor.y += 4;
    position.x += 1;
    marker.markerId = 'other';
    image.imageUrls = ['original'];
  });
  assert.ok(zones(changed).every(z => !z.zoneGuideMarker));
  assert.deepEqual(zones(changed).at(-1).imageUrls, ['original']);
  const weather = changed.objectives.find(o => o.type === 'mark');
  assert.deepEqual(guideSpawnImages(guides[changed.id].guideHtml, weather.zones[1].map,
    weather.text, 2, weather.zones.length, null, changed), []);
  for (const field of ['id', 'type']) {
    const task = await loadTask('稳定信号', t => { t.objectives.find(o => o.type === 'mark')[field] = 'other'; });
    assert.ok(zones(task).every(z => !z.zoneGuideMarker));
  }
});
