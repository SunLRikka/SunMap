'use strict';

// node tools/audit-quest-points.js [--write] 只读本地快照，按目标核对，避免把撤离、踩点混入拾取点。
const fs = require('node:fs');
const path = require('node:path');
const { applyQuestsOverlay } = require('../src/quests-data');
const data = path.resolve(__dirname, '../data');
const read = name => JSON.parse(fs.readFileSync(path.join(data, name + '.json'), 'utf8'));
const normalize = s => s.replace(/[\s\p{P}\p{S}]/gu, '');
const ordinal = /刷(?:新)?点\s*[＃#]?\s*(\d+)/g;
const ambulance = ['主教公寓南侧', 'Klimova 街 18 号', 'Pinewood 酒店南侧', 'Chekannaya 街 15 号',
  'LexOs 车行对面', 'Concordia 游乐场', '坠机地点撤离区', 'Razvedchikov 街南侧装卸区'];

function inspect(task, html, markers) {
  const links = [...html.matchAll(/<p\b[^>]*>([^<]*)<a data-map="([^"]+)" data-marker="([^"]+)"[^>]*>.*?<\/a>/gs)];
  const groups = new Map();
  const numbered = [...html.matchAll(ordinal)];
  for (const [i, link] of links.entries()) {
    const [, title, map, markerId] = link;
    const numbers = [...html.slice(link.index, links[i + 1]?.index).matchAll(ordinal)];
    if (numbered.length && !numbers.length) continue;
    const key = normalize(title).replace(/刷(?:新)?点[一二三四五六七八九十]+$/, '');
    const rows = groups.get(key) || [];
    rows.push({ map, markerId, numbers, marker: markers.get(map + ':' + markerId) });
    groups.set(key, rows);
  }
  const results = [];
  for (const [key, rows] of groups) {
    const nums = rows.flatMap(r => r.numbers.map(m => +m[1]));
    const count = nums.length ? Math.max(nums.length, ...nums) : new Set(rows.map(r => r.markerId)).size;
    if (count < 2) continue;
    const candidates = task.objectives.filter(o => o.type === 'findQuestItem');
    // 有的标题重复写的是进屋目标，编号实际描述其唯一任务物品。
    const vehicles = task.objectives.filter(o => normalize(o.text).replace(/第[一二三四]辆/, '任意一辆') === key);
    const area = !nums.length && task.objectives.find(o => o.type === 'findItem' && key && normalize(o.text).endsWith(key));
    const objective = area || (nums.length && candidates.length === 1 && candidates[0]) ||
      task.objectives.find(o => normalize(o.text) === key) ||
      (nums.length && task.objectives.length === 1 && task.objectives[0]);
    if (!objective && !nums.length) {
      // 同一车型分列成「第一、第二辆」。击杀任务中的 Boss 巡逻区只作对照。
      const matches = vehicles.length ? vehicles : task.objectives.filter(o => o.type === 'shoot');
      if (!matches.length) continue;
      const current = matches.flatMap(o => [...o.zones, ...o.spots]);
      if (current.length !== count) results.push({ current, rows, count, reason: vehicles.length
        ? (key.includes('BRDM') ? 'BRDM 装甲车' : '斯特赖克轮式突击炮') + '判定区与可选车辆数量不同' : '击杀目标与活动区域，不作物品刷新点' });
      continue;
    }
    const current = objective?.spots?.length ? objective.spots : objective?.zones || [];
    const valid = rows.every(({ map, marker, numbers }, i) =>
      (area || numbers.length === 1 && +numbers[0][1] === i + 1) && marker?.taskIds?.includes(task.id) &&
      marker.kind === 'task' && ['x','y','z'].every(k => Number.isFinite(marker.position?.[k])) &&
      (!objective?.maps.length || objective.maps.includes(map)));
    const unique = new Set(rows.map(r => JSON.stringify(r.marker?.position))).size;
    const reason = !nums.length && !area ? '区域与图文描述' : !valid ? '编号或标记需核对' : unique !== count ? '攻略坐标重合' : '';
    results.push({ objective, current, rows, count, reason, area });
  }
  return results;
}

function audit(write = false) {
  const dump = read('quests-dump'), overlay = read('quests-overlay');
  const original = new Map([...dump.tasks, ...overlay.tasks].map(t => [t.id, structuredClone(t)]));
  applyQuestsOverlay(dump, data);
  const guides = read('task-guides').guides;
  const markers = new Map(Object.entries(read('wiki-guides').maps).flatMap(([map, list]) => list.map(m => [map + ':' + m.id, m])));
  const report = [];
  for (const task of dump.tasks) {
    const html = guides[task.id]?.guideHtml || '';
    for (const { objective, current, rows, count, reason, area } of inspect(task, html, markers)) {
      const base = original.get(task.id)?.objectives.find(o => o.id === objective?.id);
      const before = base && overlay.patches[task.id]?.objectives?.[objective.id]?.spots
        ? base.spots.length + base.zones.length : current.length;
      if (before === count && current.length === count && !reason) continue;
      // 仅替换已确认的拾取点、补录任务的占位区域。保留原生任务判定多边形。
      const virtual = objective?.id?.startsWith(task.id + '-');
      const clues = task.id === '67a096577e86e067eb045733' && objective?.type === 'visit';
      const eligible = objective && (['findQuestItem', 'giveQuestItem'].includes(objective.type) || virtual || area || clues);
      // 《城市的解药》#2 和 #5 有独立 ID 与图文，同一坐标如实保留，不能人为平移。
      const shared = task.id === '639135e0fa894f0a866afde6' && reason === '攻略坐标重合' &&
        new Set(rows.map(r => r.markerId)).size === count;
      if (write && eligible && (!reason || shared) && current.length < count) {
        const spots = rows.map(({ map, markerId, marker }, i) => ({
          map, ...marker.position, markerId,
          ...(area && { label: '刷新区域' + (i + 1) }),
          ...(shared && rows.some(r => r.markerId !== markerId && JSON.stringify(r.marker.position) === JSON.stringify(marker.position))
            && { label: '攻略标记坐标重合' }),
          ...(task.id === '64f3176921045e77405d63b5' && { label: ambulance[i] }),
        }));
        const maps = [...new Set(spots.map(p => p.map))];
        const patch = overlay.patches[task.id] ||= {};
        patch.objectives ||= {};
        patch.objectives[objective.id] = { ...patch.objectives[objective.id], maps, spots, ...(virtual && { zones: [] }) };
        patch.maps = [...new Set([...task.maps, ...maps])];
      }
      if (before !== count || current.length !== count || reason && !reason.startsWith('区域')) {
        report.push([task.name, task.id, before, count, current.length, current.length !== count ? reason || '保留判定区，待核' : clues ? '补齐线索，另保留原判定区' : area ? '已补区域，内部具体位置待核' : reason || '已补齐']);
      }
    }
  }
  if (write) fs.writeFileSync(path.join(data, 'quests-overlay.json'), JSON.stringify(overlay, null, 1) + '\n');
  return { tasks: dump.tasks.length, report };
}

if (require.main === module) {
  if (process.argv.includes('--write')) audit(true);
  const { tasks, report } = audit();
  if (process.argv.includes('--report')) {
    const lines = [
      '# 多点位任务巡检', '',
      '使用本地任务库和中文 Wiki 快照，共扫描 ' + tasks + ' 个任务。按子目标比较地图坐标与攻略中的编号段落或同一目标下的独立地图链接。已排除单独的撤离和交付说明。', '',
      '原始列以变更前的有效任务数据为准。当前列优先统计刷新点记录，没有刷新点时统计区域。重合坐标不代表独立地点。可运行 `node tools/audit-quest-points.js --report` 重新生成。', '',
      '《城市的解药》第 2 和第 5 段共用一个坐标。《油料交换》只有 3 个区域标记，攻略提及的各区域内部 3、4、3 个小点缺少单独坐标。', '',
      '| 任务 | 任务 ID | 原始 | 攻略 | 当前 | 处理或待核原因 |',
      '|---|---|---:|---:|---:|---|',
      ...report.map(row => '| ' + row.join(' | ') + ' |'), '',
    ];
    fs.writeFileSync(path.resolve(__dirname, '../docs/quest-point-audit.md'), lines.join('\n'));
  }
  console.log('扫描 ' + tasks + ' 项\n任务\tID\t原始\t攻略\t当前\t备注');
  for (const row of report) console.log(row.join('\t'));
}
module.exports = { audit, inspect };
