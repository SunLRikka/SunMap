'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const defaults = require('../renderer/common/field-contract');
const { FIELD_SETTINGS, LIVE_FIELDS, paintFieldSettings, patchFor } = require('../renderer/common/settings-live.js');
const { findSettings } = require('../renderer/common/settings-discovery.js');
const html = fs.readFileSync(path.join(__dirname, '../renderer/map.html'), 'utf8');

test('雷达开关、雷达攻略图和大地图提醒各有独立分组，物品详情与设施归资料库', () => {
  const card = title => html.split(/<h3\b[^>]*>/).find(section => section.startsWith(title + '</h3>')).split('</section>')[0];
  assert.match(card('小地图雷达'), /id="set-auto-show-map"/);
  assert.match(card('小地图雷达'), /id="set-mini-opacity"/);
  assert.match(card('雷达攻略图'), /id="set-mini-guide-opacity"/);
  assert.match(card('大地图顺路提示'), /id="set-nearby-guide-opacity"/);
  assert.doesNotMatch(card('大地图顺路提示'), /set-auto-show-map|set-mini-/);
  assert.doesNotMatch(card('跳蚤市场'), /set-library-wide-detail|set-material-popup|set-hideout-/);
  assert.match(card('仓库定位与卖出建议'), /id="set-stash-jump-zoom"/);
  const library = html.split('data-settings-panel="appearance"')[1].split('data-settings-panel=')[0];
  for (const field of ['set-library-wide-detail', 'set-material-popup', 'set-hideout-top-three', 'set-item-inspect-mode']) {
    assert.ok(library.includes('id="' + field + '"'), field);
  }
});

test('设置分区一一对应，战局功能与共享契约、表单、即时保存和其他窗口回填一致', () => {
  const ids = type => [...html.matchAll(new RegExp('data-settings-' + type + '="([^"]+)"', 'g'))].map(m => m[1]);
  assert.deepEqual(ids('page'), ids('panel'));
  assert.equal(new Set(ids('panel')).size, ids('panel').length);
  assert.deepEqual(FIELD_SETTINGS.map(f => f.path).sort(), Object.keys(defaults).sort());
  const inputs = new Map(FIELD_SETTINGS.map(f => [f.sel, {}]));
  const doc = { querySelector: sel => inputs.get(sel) };
  paintFieldSettings(doc, {});
  const current = { ...defaults };
  for (const f of FIELD_SETTINGS) {
    assert.equal(LIVE_FIELDS.filter(v => v.path === f.path).length, 1);
    assert.equal(html.split('id="' + f.sel.slice(1) + '"').length, 2);
    assert.equal(inputs.get(f.sel).checked, defaults[f.path]);
    const patch = patchFor(f, { checked: false });
    assert.deepEqual(patch, { [f.path]: false });
    paintFieldSettings(doc, patch, current);
    assert.equal(current[f.path], false);
    assert.equal(inputs.get(f.sel).checked, false);
  }
  assert.ok([...inputs.values()].every(el => !el.checked), '局部广播不能回开其他功能');
});

test('设置搜索支持分区、别名、多个条件和全角，不检索输入内容', () => {
  const list = [
    { name: '战局回顾', pageName: '战局与交易', id: 'set-raid-review' },
    { name: '地图候选点', pageName: '战局与交易', id: 'set-legacy-pass-points' },
    { name: '共享我勾选的任务', pageName: '房间联机', id: 'set-room-quests', value: '不供搜索' },
  ];
  assert.deepEqual(findSettings(list, '复盘'), [list[0]]);
  assert.deepEqual(findSettings(list, 'ｓ１  战局'), [list[1]]);
  assert.deepEqual(findSettings(list, '房间 队员'), [list[2]]);
  assert.deepEqual(findSettings(list, '不供搜索'), []);
  assert.deepEqual(findSettings(list, '  '), []);
});

test('搜编号和共享钥匙能直达现有队号，输入全角、字母、汉字和昵称首字标记即时生效', () => {
  const { liveEventFor, normalizeMemberMark } = require('../renderer/common/settings-live.js');
  const list = [{name:'我的队号',pageName:'房间联机',id:'set-member-mark'}];
  for (const query of ['编号','自定义编号','我的编号','共享钥匙 编号','联机 队号']) {
    assert.deepEqual(findSettings(list,query),list);
  }
  assert.equal(html.split('id="set-member-mark"').length,2);
  assert.equal(liveEventFor({type:'text',id:'set-member-mark'}),'input');
  assert.equal(liveEventFor({type:'text',id:'set-room-nick'}),'change');
  assert.deepEqual(['','0','ｑ','7','A','林','＠','*','AA','ß'].map(normalizeMemberMark),
    ['','0','Q','7','A','林','@',null,null,null]);
});
