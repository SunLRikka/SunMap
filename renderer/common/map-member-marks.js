import { carryMarkText } from './carry-members.js';

const NS = 'http://www.w3.org/2000/svg';

// 任务号保留 # 前缀，站序由路线层绘制。这里仅接收房间分配的队号。
export function drawMemberMark(root, { id, mark, initial, color }, r, clamped = false) {
  const text = initial || carryMarkText(mark);
  root.setAttribute('data-member', id);
  const ring = document.createElementNS(NS, 'circle');
  ring.setAttribute('r', String(r));
  ring.setAttribute('fill', 'rgba(9,12,18,0.85)');
  ring.setAttribute('stroke', color);
  ring.setAttribute('stroke-width', clamped || r < 7 ? '1.25' : '1.6');
  if (clamped) ring.setAttribute('stroke-dasharray', '4 3');
  root.appendChild(ring);
  const label = document.createElementNS(NS, 'text');
  const size = r * (Array.from(text).length > 1 ? 1.08 : 1.3);
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('y', String(size * 0.34));
  label.setAttribute('font-size', String(size));
  label.setAttribute('font-weight', '700');
  label.setAttribute('font-family', '"Microsoft YaHei", "Segoe UI", sans-serif');
  label.setAttribute('fill', color);
  label.textContent = text;
  root.appendChild(label);
}

// 房间路线沿用纯文字协议。只在已知的队长、任务前缀和开门提示位置匹配完整队号，
// 不替换任务名中的数字、#任务编号、楼层和距离。
export function renderRouteMarks(element, members, label, leaderId) {
  const text = element.textContent;
  const edits = [];
  const leader = leaderId && members.find(m => m.id === leaderId);
  if (leader && text.startsWith('跟随 ' + leader.mark + ' → ')) {
    edits.push({ start:3, length:leader.mark.length, people:[leader] });
  }
  const offset = text.length - label.length;
  if (label && text.endsWith(label)) {
    const add = (value, start, length = value.length) => {
      const marks = value.match(/\[\d+\]|./gu) || [];
      const people = marks.map(mark => members.find(m => m.mark === mark));
      if (!people.length || people.some(m => !m) || new Set(people).size !== people.length) return;
      edits.push({ start:offset + start, length, people });
    };
    const prefix = label.match(/^(?:〔([^〕 ]+)〕|((?:[①-⑳]|\[\d+\])+)) /u);
    if (prefix) add(prefix[1] || prefix[2], 0, prefix[0].length - 1);
    const needed = label.match(/ · 需([^ ]+)$/u);
    if (needed) add(needed[1], needed.index + 4);
    const follow = label.match(/ · (?:跟|请队友)([^ ]+)开门$/u);
    if (follow) {
      let start = follow.index + follow[0].length - follow[1].length - 2;
      for (const mark of follow[1].split('、')) {
        add(mark, start);
        start += mark.length + 1;
      }
    }
  }
  if (!edits.length) return;
  let cursor = 0;
  const nodes = [];
  for (const { start, length, people } of edits) {
    nodes.push(text.slice(cursor, start));
    for (const member of people) {
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('class', 'route-member-mark');
      svg.setAttribute('viewBox', '-9 -9 18 18');
      svg.setAttribute('width', '1.35em');
      svg.setAttribute('height', '1.35em');
      svg.setAttribute('aria-label', '队号 ' + carryMarkText(member.mark));
      svg.style.verticalAlign = '-.32em';
      drawMemberMark(svg, member, 7.6);
      nodes.push(svg);
    }
    cursor = start + length;
  }
  element.replaceChildren(...nodes, text.slice(cursor));
}
