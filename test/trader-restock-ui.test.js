'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.AquaPlayerState = require('../renderer/common/player-state');
globalThis.AquaTraderLevel = require('../renderer/common/trader-level');
const { restockCountdown } = require('../renderer/common/trader-restock.js');
const { playRestock, importClip } = require('../renderer/common/restock-audio.js');

test('补货默认仅文字，旧拟音设置不播放，检查导入限制',async()=>{
  for(const sound of ['default','shop','mute','prapor']) assert.match(await playRestock({volume:70,sounds:[{sound}]}),/静音/);
  for(const file of [{name:'x.wav',size:0},{name:'x.ogg',size:2097153},{name:'x.exe',size:20}])
    await assert.rejects(importClip(file),/2 MB/);
});
const { playerBar } = require('../renderer/common/player-status-editor.js');

test('商人补货按本地剩余时间向上取整，过期或未知不推算下一轮', () => {
  const now = 100000;
  for (const value of [undefined, null, NaN, Infinity, now - 1, now]) {
    assert.equal(restockCountdown(value, now), '--:--:--');
  }
  assert.equal(restockCountdown(now + 1, now), '00:00:01');
  assert.equal(restockCountdown(now + 59999, now), '00:01:00');
  assert.equal(restockCountdown(now + 3600000, now), '01:00:00');
  assert.equal(restockCountdown(now + 25 * 3600000 + 120001, now), '25:02:01');
});

test('每张角色商人卡有独立提醒和一处总设置，截图核对不显示或提交提醒', () => {
  const ids = Object.values(globalThis.AquaPlayerState.TRADER_IDS);
  const manual = playerBar({ traders:{} }, () => '俄商');
  assert.equal((manual.match(/data-restock-all/g) || []).length, 1);
  assert.equal((manual.match(/role="timer"/g) || []).length, ids.length);
  assert.equal((manual.match(/class="restock-bell" type="button"/g) || []).length, ids.length);
  const review = playerBar({ traders:[{traderId:ids[0], level:2}] }, () => '俄商', true);
  assert.doesNotMatch(review, /restock|role="timer"/);
});
