import { wikiButtonsHtml } from './wiki-links.js';

// 中文 Wiki 作者后续更正了随从人数。只保留能逐项核对的信息，不向地图或概率表推断数据。
const source = 'https://www.bilibili.com/opus/1286383966913298454';
const parts = ['头部', '胸部', '腹部', '左臂', '右臂', '左腿', '右腿'];
const units = [
  { name: '本体', hp: [120, 225, 165, 120, 120, 120, 120] },
  { name: '护卫', hp: [45, 130, 110, 90, 90, 100, 100] },
  { name: '幻影', hp: [100, 100, 100, 100, 100, 100, 100] },
].map(unit => ({ ...unit, total: unit.hp.reduce((sum, hp) => sum + hp, 0) }));
const equipment = [
  'Benelli M3 Super 90 搭配 AP-20，或 B&T MP9-N 搭配 7N31。',
  "Killer's knife、VOG-25、半面罩和黑色 TV-110。",
];
const loot = "Povodyr's map、Tunnel map、Povodyr's key";
const notes = '护卫可搜身。幻影会补充，击败后消失。作者观察到幻影命中时可能触发受击语音，但不会造成伤害。';
const supplement = {
  id: 'temporary-povodyr', name: 'Povodyr', normalizedName: 'povodyr', maxSpawnChance: null, maps: [],
  report: {
    summary: units.map(unit => unit.name + ' ' + unit.total).join(' · '),
    search: ['Povodyr', '活动 Boss', ...units.map(unit => unit.name), ...equipment, loot, notes].join(' '),
  },
};

export function withBossSupplement(rows) {
  const exists = rows.some(boss => [boss.normalizedName, boss.name, boss.id].some(value =>
    /^(?:boss[-_ ]?)?povodyr$/i.test(String(value || '').trim())));
  return exists ? rows : [...rows, supplement];
}

export function povodyrReportHtml(escapeHtml) {
  const body = [...parts, '总生命值'].map((name, index) =>
    '<tr><th>' + name + '</th>' + units.map(unit =>
      '<td class="num">' + (unit.hp[index] ?? unit.total) + '</td>').join('') + '</tr>').join('');
  return '<div class="detail-name">Povodyr · 暂用资料</div>' +
    '<div class="detail-note">据中文 Wiki 作者公开动态整理。活动地图、点位和刷新率待核实。</div>' +
    '<h4>部位生命值</h4><table class="mini-table"><thead><tr><th>部位</th>' +
    units.map(unit => '<th class="num">' + unit.name + '</th>').join('') +
    '</tr></thead><tbody>' + body + '</tbody></table>' +
    '<h4>交战提示</h4>' + escapeHtml(notes) +
    '<h4>本体装备</h4>' + equipment.map(escapeHtml).join('<br>') +
    '<h4>可能携带</h4>' + escapeHtml(loot) +
    '<div class="detail-actions"><button type="button" class="link-btn" data-act="open-url" data-url="' +
    escapeHtml(source) + '">作者动态 ↗</button>' +
    wikiButtonsHtml({ type: 'boss', slug: 'povodyr' }, 'link-btn') + '</div>';
}
