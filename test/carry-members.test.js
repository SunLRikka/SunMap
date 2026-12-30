'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { carryMarkText, carryMemberRoles, carryMembers } = require('../renderer/common/carry-members.js');
const { compactCarryGroup } = require('../renderer/common/quest-carry-view.js');

const people = [
  { id:'a', mark:'①', name:'我', color:'#22d3ee' },
  { id:'b', mark:'②', name:'阿明', color:'#ff9d52' },
  { id:'c', mark:'C', name:'阿明', color:'#85dc79' },
  { id:'d', mark:'林', name:'<队友>', color:'#c686ed' },
];

test('圆标只转换自动编号，文字提示和房间成员数据保留原号', () => {
  const marks = ['①','⑩','⑳','[21]','4','A','林'];
  assert.deepEqual(marks.map(carryMarkText), ['1','10','20','21','4','A','林']);
  const roles = carryMemberRoles(people, ['b','a'], ['c','b','c']);
  assert.deepEqual(roles.neededMembers, people.slice(0,2));
  assert.deepEqual(roles.heldMembers, people.slice(1,3));
  assert.equal(roles.heldBy, '②C');
});

test('同名、代带和筛选不改变需求人，换色和更换持有人会改变对应格子的缓存键', () => {
  const seen = roster => carryMemberRoles(roster, ['a','c'], ['b','b','offline']);
  const before = seen(people);
  assert.deepEqual(before.neededMembers, [people[0],people[2]]);
  assert.deepEqual(before.heldMembers, [people[1]]);
  for (const id of ['a','b','c','d']) {
    const next = seen(people.map(person => person.id === id ? { ...person, color:'#edf2f7' } : person));
    assert.equal(JSON.stringify(next) === JSON.stringify(before), id === 'd');
  }
  const changed = carryMemberRoles(people, ['a','c'], ['d']);
  assert.deepEqual(changed.neededMembers, before.neededMembers);
  assert.equal(changed.heldBy, '林');
  assert.deepEqual(seen([]), { neededMembers:[], heldMembers:[], heldBy:'' });
});

function el(tag) {
  return { tag, style:{ setProperty(k,v){ this[k]=v; } }, dataset:{}, children:[],
    append(...nodes){ this.children.push(...nodes); }, setAttribute(k,v){ this[k]=v; } };
}

test('四人共享钥匙标题和格子只显示同一套队色圆标，悬停和详情可查昵称', t => {
  global.document = { createElement:el };
  t.after(() => { delete global.document; });
  const group = compactCarryGroup('共享钥匙',[el('div')],null,'keys',new Map(),people);
  assert.equal(group.children[1].style['--carry-items'],1,'共享同一把钥匙的队友不多占物品列');
  const legend = group.children[0].children[0];
  const cells = carryMembers(people);
  assert.match(legend.className,/carry-team/);
  for (const list of [legend,cells]) {
    assert.deepEqual(list.children.map(node => node.style.color), people.map(person => person.color));
    assert.deepEqual(list.children.map(node => node.children[0].textContent), ['1','2','C','林']);
    assert.ok(list.children.every(node => node.children.length === 1));
    assert.deepEqual(list.children.map(node => node.title), people.map(person => person.name));
  }
  const details = carryMembers(people, false, true);
  assert.deepEqual(details.children.map(node => node.children[1].textContent), people.map(person => person.name));
});

test('只有本人的标题队号能打开编号设置，同名队友和钥匙格保持只读', t => {
  global.document = { createElement:el };
  t.after(() => { delete global.document; });
  const team = people.map(p => ({ ...p, name:'我', editMark:p.id==='c' }));
  const legend = carryMembers(team,true);
  assert.deepEqual(legend.children.map(p=>p.tag), ['span','span','button','span']);
  const edit = legend.children[2];
  assert.equal(edit.type,'button');
  assert.equal(edit.dataset.settingsTarget,'set-member-mark');
  assert.match(edit['aria-label'],/修改我的队号.*C/);
  assert.deepEqual(edit.children.map(c=>c.textContent),['C']);
  assert.ok(carryMembers(team).children.every(p=>p.tag==='span'));
});

test('只有消耗品时，分组和已带分组沿用彩色可编辑队号，单人不显示空圆标', t => {
  global.document = { createElement:el };
  t.after(() => { delete global.document; });
  const title = (key, owner) => compactCarryGroup('消耗品',[el('div')],owner.color,key,new Map(),[],owner).children[0];
  const self = { id:'self', name:'我', fullName:'林瞳阳', badge:'A', color:'#22d3ee' };
  for (const key of ['self','packed:self']) {
    const [list, text] = title(key,self).children;
    const button = list.children[0];
    assert.equal(text,'消耗品 · 1');
    assert.equal(button.dataset.settingsTarget,'set-member-mark');
    assert.equal(button.style.color,self.color);
    assert.match(button.title,/林瞳阳/);
    assert.deepEqual(button.children.map(c=>c.textContent),['A']);
  }
  assert.equal(title('peer:b',{...self,id:'peer:b'}).children[0].children[0].tag,'span');
  assert.deepEqual(title('self',{...self,badge:null}).children,['我','的消耗品 · 1']);
});
