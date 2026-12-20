'use strict';

/** 三狗提醒：点过「不再提示」的用户，能在「三狗报告」里重新打开（用户 2026-11-23）。 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');

test('自动三狗提示开关继续在设置中生效，手动报告可单独查看', () => {
  const html = read('renderer/map.html');
  const main = read('main.js');
  const js = read('renderer/map.js');
  assert.match(html, /id="set-goon-alert"/);
  assert.ok(main.includes('if (!settings || settings.goonAlert === false) return'));
  assert.ok(js.includes('showGoonAlert(await api.goonReports(), true)'));
});
