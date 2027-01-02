'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
globalThis.AquaTraderLevel = require('../renderer/common/trader-level');
const { playerBar, mountTraderStatusScan } = require('../renderer/common/player-status-editor.js');

test('核对页按实际内容折叠 PMC、技能、商人，手工编辑沿用公共角色栏', () => {
  const traderId = globalThis.AquaPlayerState.TRADER_IDS.prapor;
  const data = { pmcLevel:22, pmcXp:623003, skills:{ Strength:{level:3,xp:10} } };
  const review = playerBar({ ...data, traders:[{ traderId, level:2 }] }, () => '俄商', true);
  const groups = [...review.matchAll(/<details class="profile-review-group"><summary><input [^>]+data-profile-all[^>]*> (.*?)<\/summary>/g)];
  assert.deepEqual(groups.map(m => m[1]), ['PMC 等级与经验 · 1', '技能 · 1', '商人 · 1']);
  assert.equal(review.match(/name="apply"/g).length, 3);
  assert.equal(review.match(/class="profile-progress"/g).length, 2);
  const partial = playerBar({ pmcLevel:22 }, () => '', true);
  assert.match(partial, /name="pmcXp"[^>]+value=""/);
  assert.equal(partial.match(/<details/g).length, 1);
  const manual = playerBar({ ...data, traders:{} }, () => '');
  assert.doesNotMatch(manual, /profile-review-group|profile-progress|name="apply"/);
  assert.match(manual, /data-experience/);
});

function mount(t, old, shot) {
  const original = globalThis.document;
  globalThis.document = { createElement() { return { dataset:{} }; } };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  const saved = [], rows = [];
  function row(skill, values) {
    const group = { open:false };
    const fields = { apply:{ checked:true } };
    for (const [name, number] of Object.entries(values)) fields[name] = {
      value:String(number ?? ''), name, validity:{valid:true}, before() {}, hasAttribute:() => false,
      get valueAsNumber() { return this.value ? Number(this.value) : NaN; },
      closest() { return group; }, focus() { this.focused = true; },
    };
    const track = () => ({ bar:{ nextElementSibling:{} }, querySelector() { return this.bar; } });
    const now = track(), was = track(), delta = {};
    const element = {
      dataset:skill ? {proposal:'skill', skill} : {proposal:'pmc'}, now, was, fields, delta, group,
      querySelectorAll: () => [], addEventListener(type, fn) { this[type] = fn; },
      querySelector(key) {
        const name = key.match(/^\[name="?([\w]+)"?\]$/)?.[1];
        return fields[name] || ({ '.skill-progress':now, '.previous-progress':was, '.progress-delta':delta })[key];
      },
      edit(name, value) { fields[name].value = String(value); this.input({target:fields[name]}); },
    };
    rows.push(element);
  }
  if (shot.pmcLevel) row(null, { pmc:shot.pmcLevel, pmcXp:shot.pmcXp });
  for (const [id, skill] of Object.entries(shot.skills || {})) row(id, {skillLevel:skill.level, skillXp:skill.xp});
  const review = { replaceChildren() {}, querySelector() { return {addEventListener() {}}; },
    querySelectorAll(k) { return k === '.player-review-source' ? [this] : k === '[data-proposal]' ? rows : []; } };
  const panel = { querySelector: k => k === '.player-status-review' ? review : {} };
  const scan = mountTraderStatusScan(panel, { mode:'pve', currentStatus:() => old, onBusy() {},
    api:{ applyTraderStatusScan: async (mode, data) => saved.push([mode, data]) } });
  scan.review([shot]);
  return { rows, scan, saved };
}

test('PMC 22 级 623003 经验与旧档逐条对照，修改值即时重算，折叠不影响按勾选保存', async t => {
  const { rows:[pmc,skill], scan, saved } = mount(t, { pmcLevel:21,pmcXp:553267 },
    { pmcLevel:22,pmcXp:623003,skills:{Strength:{level:2,xp:5}} });
  assert.equal(pmc.was.bar.value, 48106);
  assert.equal(pmc.now.bar.value, 45025);
  assert.equal(pmc.now.bar.max, 78369);
  assert.equal(pmc.delta.textContent, '经验 +69,736 · 升级还差 33,344');
  assert.equal(skill.was.hidden, true);
  pmc.edit('pmcXp', 553267);
  assert.equal(pmc.now.hidden, true);
  assert.match(pmc.delta.textContent, /核对/);
  pmc.edit('pmc', 21);
  assert.equal(pmc.now.hidden, false);
  assert.equal(pmc.dataset.change, 'same');
  pmc.edit('pmcXp', 553266);
  assert.equal(pmc.dataset.change, 'down');
  assert.match(pmc.delta.textContent, /经验 -1 /);
  skill.fields.apply.checked = false;
  assert.equal(pmc.group.open, false);
  assert.deepEqual(saved, []);
  await scan.applyReview();
  assert.deepEqual(saved, [['pve', [{pmcLevel:21,pmcXp:553266}]]]);
});

test('技能跨级按实际门槛计差，小数、零经验、缺值和精英状态不混用', t => {
  const { rows:[skill,elite] } = mount(t, { skills:{ Strength:{level:2,xp:26.1}, Health:{level:50,xp:99.5} } },
    { skills:{ Strength:{level:3,xp:7.2}, Health:{level:51} } });
  assert.deepEqual([skill.was.bar.max,skill.now.bar.max], [30,40]);
  assert.equal(skill.dataset.change, 'up');
  assert.equal(skill.delta.textContent, '经验 +11.1 · 升级还差 32.8');
  skill.edit('skillXp', 0);
  assert.equal(skill.delta.textContent, '经验 +3.9 · 升级还差 40');
  skill.edit('skillXp', '');
  assert.equal(skill.now.hidden, true);
  assert.equal(skill.delta.textContent, '');
  assert.match(elite.now.bar.nextElementSibling.textContent, /精英/);
  assert.equal(elite.delta.textContent, '经验 +0.5');
});

test('核对有误时先展开对应小类再聚焦，不把未识别的经验设成零', async t => {
  const { rows:[pmc], scan, saved } = mount(t, {}, { pmcLevel:22 });
  assert.deepEqual(scan.readReview().rows, [{pmcLevel:22}]);
  assert.equal(pmc.now.hidden, true);
  pmc.fields.pmc.validity.valid = false;
  await scan.applyReview();
  assert.equal(pmc.group.open, true);
  assert.equal(pmc.fields.pmc.focused, true);
  assert.deepEqual(saved, []);
});
