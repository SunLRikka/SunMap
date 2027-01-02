// 复用 SPT 的交互 ID 和世界坐标。自定义门名只改显示，不能改变规划节点和原始房间归属。
// detail.freeDoors: [{ id, x, y, z, room?: string, open: boolean, ... }]
export function freeDoorName(door, names) {
  return String(names?.[door.id] || '').trim() || door.room || '未命名';
}
export function freeDoorsOf(detail) {
  return Array.isArray(detail?.freeDoors) ? detail.freeDoors : [];
}

// 改名只影响本图这一扇门。图例按显示名聚合，多扇同名门可逐一定位。
export function freeDoorMarkers(detail, names) {
  return freeDoorsOf(detail).map(door => {
    const name = freeDoorName(door,names?.[detail.id]);
    return { door, shortLabel:name, abstractDoor:door.abstractDoor, doorSection:door.doorSection,
      doorToggle:'freeDoor:' + detail.id + ':' + name };
  });
}

export function updatedDoorNames(all, mapId, id, value) {
  const map = {...all?.[mapId]};
  const name = String(value || '').trim();
  if (name) map[id] = name;
  else delete map[id];
  return {...all,[mapId]:map};
}

export function mountDoorEditor(card, door, previous, save) {
  const form = document.createElement('form');
  form.className = 'free-door-name';
  const field = document.createElement('input');
  field.type = 'text';
  field.placeholder = door.room || '未命名';
  field.setAttribute('aria-label', '这扇门的自定义名称');
  field.value = previous || '';
  const submit = document.createElement('button');
  submit.textContent = '保存名称';
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.textContent = '恢复默认';
  clear.disabled = !previous;
  clear.onclick = () => save('');
  form.onsubmit = event => { event.preventDefault(); save(field.value.trim()); };
  form.append(field, submit, clear);
  card.append(form);
  return form;
}
