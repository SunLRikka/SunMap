'use strict';

/**
 * 图例「任务区域 / 任务物品刷新点」自己的 1x~4x 倍率是尺寸倍率：
 * 任务区域多边形保持真实范围，只放大正中心的圆角方块；刷新点圈按自己的倍率放大。
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

test('任务区域中心方块 / 刷新点圈按图例倍率放大', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'common', 'map-view.js'), 'utf-8');
  const at = js.indexOf('  #renderQuests(');
  assert.ok(at > 0, '找不到 #renderQuests');
  const body = js.slice(at, js.indexOf('\n  }', at));
  const part = js.split('  #questPart(item, part) {')[1].split('\n  }')[0];
  assert.match(part,/questLegendKey\(item.kind, part\)/);
  assert.match(part,/questLegendKey\(item.kind,part,id\)/);
  assert.match(part,/Math.max\(\.\.\.keys.map\(k => this.markerGroupScale\(k\)\)\)/);
  for (const key of ['zone','spot']) {
    assert.ok(body.includes("this.#questPart(item,'" + key + "')"), '按玩家和任务类型确定图例倍率');
  }
  assert.match(body, /const questBox = \(this\.mini \? QUEST_BOX \* 0\.6 : QUEST_BOX\) \* \(zone\?\.scale \|\| 1\)/);
  assert.match(body, /const spotR = \(this\.mini \? 4 : 6\.5\) \* \(spot\?\.scale \|\| 1\)/);
  assert.ok(!/sx \+ \(raw\.x - sx\) \* zoneScale/.test(body), '区域多边形又被放大了（用户只要中心方块放大）');
  assert.doesNotMatch(body, /zoneStroke|spotStroke/, '又退回只改描边');
});
