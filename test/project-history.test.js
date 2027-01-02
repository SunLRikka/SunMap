'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { updateHistory } = require('../tools/project-history');

test('更新沿革只替换指定段落，缺少边界或出现重复边界时不写入', () => {
  const before = '<!-- history:start -->\n上一版\n<!-- history:end -->';
  const after = before.replace('上一版', '当前版');
  const render = () => after;
  const text = updateHistory('开头\n' + before + '\n完整致谢', render);
  assert.equal(text, '开头\n' + after + '\n完整致谢');
  assert.equal(updateHistory(text, render), text);
  for (const bad of ['', before + before, before + '<!-- history:end -->', '<!-- history:start -->' + before]) {
    assert.throws(() => updateHistory(bad, render), /唯一/);
  }
});

test('提交历史较浅的构建也能核对文档、上游和每条开发记录的固定链接', () => {
  const dir = path.join(__dirname, '../docs');
  const doc = fs.readFileSync(path.join(dir, 'project-history.md'), 'utf8');
  assert.match(doc, /github\.com\/Watermiao1\/Aquamap\/commit\/[0-9a-f]{40}/);
  assert.match(doc, /github\.com\/NepPure\/tarkov-offline-map/);
  for (const [, file] of doc.matchAll(/\]\((?!https:)([^)#]+)(?:#[^)]*)?\)/g)) {
    assert.ok(fs.existsSync(path.resolve(dir, file)), file);
  }
  const rows = doc.split('\n').filter(line => line.startsWith('| [v'));
  assert.ok(rows.length > 0);
  for (const row of rows) {
    assert.match(row, /\[v(\d+\.\d+\.\d+)\]\(https:\/\/github\.com\/SunLRikka\/SunMap\/tree\/v\1\)/);
    assert.match(row, /\[`([0-9a-f]{8})`\]\(https:\/\/github\.com\/SunLRikka\/SunMap\/commit\/\1[0-9a-f]{32}\)/);
  }
});
