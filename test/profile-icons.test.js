'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validWebp } = require('../tools/fetch-item-icons');
const { skills } = require('../renderer/common/progress-data.js');
const { profileIcon } = require('../renderer/common/profile-icons.js');
const { missingSkillIcons } = require('../renderer/common/missing-skill-icons.js');
const dir = path.join(__dirname, '../data/profile-icons');

test('每个技能和档案状态均指向本地原图，仅缺主图的技能共用原版技能标志', () => {
  const symbols = ['pmc', 'experience', 'locked', 'unlocked', 'loyalty', 'standing', 'flea'];
  const missing = new Set(missingSkillIcons);
  assert.equal(missing.size, missingSkillIcons.length);
  for (const id of missing) assert.ok(Object.hasOwn(skills, id), id);
  const used = new Set();
  for (const id of [...symbols, ...Object.keys(skills)]) {
    const file = (missing.has(id) ? 'skill' : id) + '.webp';
    assert.ok(profileIcon(id).includes('src="app://data/profile-icons/' + file + '"'), id);
    used.add(file);
  }
  assert.deepEqual(fs.readdirSync(dir).sort(), [...used].sort());
  for (const invalid of ['../Health', 'constructor', '__proto__', 'unlocked" onerror="alert(1)']) {
    assert.equal(profileIcon(invalid), '');
  }
});

test('技能主图保留 90×90 原始尺寸，每张图标均为独立的无损 WebP', () => {
  const seen = new Set();
  for (const file of fs.readdirSync(dir)) {
    const buf = fs.readFileSync(path.join(dir, file));
    assert.ok(validWebp(buf), file);
    assert.equal(buf.toString('ascii', 12, 16), 'VP8L', file);
    assert.equal(buf[20], 0x2f, file);
    const packed = buf.readUInt32LE(21);
    const dims = [1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff)];
    if (Object.hasOwn(skills, path.basename(file, '.webp'))) assert.deepEqual(dims, [90, 90], file);
    else if (file === 'flea.webp') assert.deepEqual(dims, [28, 28], '游戏菜单的跳蚤市场图标');
    else assert.ok(dims.every(side => side >= 16), file);
    const key = buf.toString('base64');
    assert.equal(seen.has(key), false, '重复图标 ' + file);
    seen.add(key);
  }
});
