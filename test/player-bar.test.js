const { test } = require('node:test');
const assert = require('node:assert/strict');
globalThis.AquaTraderLevel = require('../renderer/common/trader-level.js');
globalThis.AquaPlayerState = require('../renderer/common/player-state.js');

test('手工与核对共用商人角标、头像、未解锁态和零声望', async () => {
  const { playerBar } = await import('../renderer/common/player-status-editor.js');
  const traderId = globalThis.AquaPlayerState.TRADER_IDS.prapor;
  const row = { traderId, level: 3, standing: 0 };
  for (const review of [true, false]) {
    const html = playerBar({ pmcLevel: 18, traders: review ? [row] : { [traderId]: row } }, () => '<俄商>', review);
    assert.match(html, /trader-portraits\/prapor.webp/);
    assert.match(html, /&lt;俄商&gt;/);
    assert.match(html, /data-level="3" aria-pressed="true">III/);
    assert.match(html, /未解锁/);
    assert.match(html, /value="0"/);
    assert.doesNotMatch(html, /<select|LL I/);
    assert.equal((html.match(/name="apply"/g) || []).length, review ? 2 : 0);
  }
});
