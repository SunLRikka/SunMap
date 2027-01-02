
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// 只使用带有同一目标 ID 且仍在同一张图上的坐标，不按攻略排序猜测营房。
export function taskBriefGuide(task) {
  const brief = task.wikiBrief;
  if (!brief) return null;
  let guideHtml = '';
  for (const objective of task.objectives || []) {
    const note = brief.points?.[objective.id];
    if (!note) continue;
    const matches = [...objective.zones || [], ...objective.spots || []].filter(p => p.map === note.map);
    if (matches.length !== 1) continue;
    const { x, z } = matches[0];
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    guideHtml += '<p><a href="#" data-map="' + escape(note.map) + '" data-x="' + x + '" data-z="' + z
      + '">查看地图</a> ' + escape(objective.text) + '</p><p>' + escape(note.caption) + '</p>'
      + '<img data-shot="' + escape(note.shot) + '" alt="' + escape(note.caption) + '">';
  }
  const sections = [...brief.sections || []];
  if (brief.checklist) {
    const html = brief.checklist.map(({ item, name, count }) => {
      const link = '<a data-item="' + escape(item) + '" href="#">';
      return link + '</a>' + link + escape(name) + ' × ' + count + '</a><span>战局中找到</span>';
    }).join('');
    sections.push({ title: '物品需求', html });
  }
  return { guideHtml, sections, updatedAt: brief.updatedAt, rewardsHtml: brief.rewardsHtml,
    community: !!brief.source,
    provisional: brief.provisional, original: brief.original, hints: [...task.hints || [], brief.tip].filter(Boolean) };
}

// 旧快照中图标和名字各占一个链接。未识别的格式原样保留，尤其不能拆掉「任意」收集组。
export function demandRowsHtml(section, task, mapName) {
  const keys = section.title === '钥匙需求';
  if (!keys && section.title !== '物品需求') return '';
  const rows = [];
  const pair = /<a data-item="([a-f0-9]{24})" href="#"><\/a><a data-item="\1" href="#">([^<]+)<\/a>((?:<span>[^<]*<\/span>)*)/g;
  const remainder = section.html.replace(pair, (all, id, name, tail) => {
    const count = name.match(/\s*[xX×]\s*(\d+)\s*$/);
    const info = [...tail.matchAll(/<span>([^<]*)<\/span>/g)].map(m => m[1].trim())
      .filter(s => s && !/^任务需要用到此(?:物品|钥匙)$/.test(s));
    if (keys) for (const objective of task?.objectives || []) {
      const options = objective.requiredKeys?.find(group => group.includes(id));
      if (!options) continue;
      const maps = (objective.maps || []).map(mapName).filter(Boolean).join('、');
      if (maps) info.push(escape(maps) + (options.length > 1 ? ' · ' + options.length + ' 选 1' : ''));
    }
    // 名称、商人和数量来自已清洗的 HTML 文本节点，保留其中的 &quot; 等实体。
    rows.push('<a class="qg-demand" data-item="' + id + '" href="#"' + (keys ? ' data-key-info' : '')
      + ' title="' + (keys ? '查看钥匙与开锁位置' : '查看物品资料') + '">'
      + '<img class="qg-demand-icon" loading="lazy" alt="" src="app://data/item-icons/' + id + '-icon.webp">'
      + '<span class="qg-demand-text">' + (count ? name.slice(0, count.index) : name)
      + (info.length ? '<small>' + [...new Set(info)].join(' · ') + '</small>' : '') + '</span>'
      + (count ? '<b>×' + count[1] + '</b>' : '') + '</a>');
    return '';
  });
  return remainder.trim() ? '' : rows.join('');
}
