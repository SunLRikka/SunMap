'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, diff, replay } = require('../tools/audit-quest-guide-images');

const photo = file => 'app://data/task-shots/' + file;
const row = (key, files, extra) => ({ key, images: files.map(photo), kind: 'spot', type: 'visit',
  task: 'A', map: 'woods', automatic: true, ...extra });
const assets = { files: new Set(['p.webp', 'q.webp', 'bad.webp']), broken: { 'bad.webp': 'decode' },
  markers: [{ map: 'woods', tasks: ['A'], files: ['q.webp'] }] };
const report = rows => classify({ rows, guideOf: () => null }, assets);

test('资源核查区分共用、仅下一站、同图线索、其他点有图和无图，不借用候选图片', () => {
  const r = report([row('a', ['p.webp']), row('b', ['p.webp'], { automatic: false }),
    row('c', []), row('d', [], { map: 'shore' }), row('e', [], { task: 'B' })]);
  assert.deepEqual(r.rows.map(x => x.status), ['automatic', 'nextOnly', 'sameMapHint', 'sameTaskHint', 'noTaskImage']);
  assert.deepEqual(r.shared, [{ file: 'p.webp', keys: ['a', 'b'] }]);
  assert.equal(r.summary.picturesOnOtherPointsOnly, 2);
  assert.deepEqual(r.rows[2].files, []);
});

test('缺文件、解码失败和雷达 IPC 不接收的地址都不能计入可用照片', () => {
  const r = report([row('a', ['missing.webp']), row('b', ['bad.webp']), row('c', ['../p.webp'])]);
  assert.equal(r.summary.bad, 3);
  assert.equal(r.summary.images, 0);
  assert.deepEqual(r.missing, ['missing.webp']);
  assert.deepEqual(r.rejected, [photo('../p.webp')]);
});

test('同坐标换图或翻页次序改变要报警，刷新包新增及删除点位分开统计', () => {
  const a = report([row('a', ['p.webp']), row('b', ['q.webp','p.webp'])]);
  const b = report([row('b', ['p.webp','q.webp']), row('c', ['q.webp'])]);
  assert.deepEqual(diff(a,b), { removed: ['a'], added: ['c'], changed: ['b'] });
});

test('离线回放覆盖全部可定位目标，逐点经过真实路线筛选、去重及雷达翻页', async () => {
  const dump = structuredClone(require('../data/quests-dump.json'));
  const r = await replay(dump);
  const total = dump.tasks.flatMap(t => t.objectives).reduce((sum, o) =>
    sum + (o.zones?.length || 0) + (o.spots?.length || 0), 0);
  assert.equal(r.rows.length + r.duplicates.reduce((n,d) => n + d.count - 1, 0), total);
  assert.deepEqual(r.unrouted, []);
  const shared = r.rows.filter(row => row.name === '城市的解药' && row.kind === 'spot' && [2, 5].includes(row.ordinal));
  assert.deepEqual(shared.map(r => r.ordinal), [2, 5]);
  assert.ok(shared.every(r => r.marker && r.key.endsWith(':' + r.marker) && r.images.length));
  assert.notEqual(shared[0].marker, shared[1].marker);
  assert.notDeepEqual(shared[0].images, shared[1].images);
  assert.ok(r.rows.some(row => row.automatic && row.images.length > 1));
  assert.ok(r.rows.some(row => !row.automatic && row.images.length > 0));
  assert.ok(r.rows.some(row => !row.images.length));
});
