// 房间统一分配的 ①、[21] 仍供路线和文字提示使用，圆标内只放数字，避免双重描边。
export function carryMarkText(mark) {
  return /^[①-⑳]$/u.test(mark) ? mark.normalize('NFKC') : mark.replace(/^\[(\d+)\]$/, '$1');
}

// 两端的「我」不同。按房间名单的稳定顺序选人，不能按昵称或本地任务筛选结果重新排号。
export function carryMemberRoles(people, needed, holders) {
  const neededMembers = people.filter(person => needed.includes(person.id));
  const heldMembers = people.filter(person => holders.includes(person.id));
  return { neededMembers, heldMembers, heldBy: heldMembers.map(person => person.mark).join('') };
}

// 没有共享钥匙时，也能从个人摘要或消耗品分组改号。
export function carryOwner({ id, badge, name, fullName, color }) {
  if (!badge) return name;
  return carryMembers([{ mark:badge, name, fullName, color, editMark:id === 'self' }], true);
}

export function carryMembers(members, editable = false, showNames = false) {
  const list = document.createElement('span');
  list.className = 'carry-members';
  for (const { mark, name, color, editMark, fullName } of members || []) {
    const edit = editable && editMark;
    const person = document.createElement(edit ? 'button' : 'span');
    person.className = 'carry-member';
    const nick = fullName || name;
    person.title = edit ? nick + ' · 修改我的队号' : nick;
    person.setAttribute('aria-label', carryMarkText(mark) + ' · ' + nick);
    if (edit) {
      person.type = 'button';
      person.dataset.settingsTarget = 'set-member-mark';
      person.setAttribute('aria-label', '修改我的队号，当前为 ' + carryMarkText(mark) + ' · ' + nick);
    }
    person.style.color = color || '';
    const badge = document.createElement('span');
    badge.className = 'carry-mark';
    badge.textContent = carryMarkText(mark);
    person.append(badge);
    if (showNames) {
      const text = document.createElement('span');
      text.className = 'carry-member-name';
      text.textContent = name;
      person.append(text);
    }
    list.append(person);
  }
  return list;
}
