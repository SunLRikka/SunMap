'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classifyShot, routeShots } = require('../src/shot-classifier');
const { recognizeTraderStatusCrops } = require('../src/trader-status-ocr');
const { isFleaPage, fleaHeaderStanding } = require('../src/flea-standing-ocr');
const state = require('../renderer/common/player-state');
globalThis.AquaPlayerState = state;
globalThis.AquaTraderLevel = require('../renderer/common/trader-level');

const line = (text, x, y=32, confidence=.98) => ({
  text, confidence, box: [[x-30,y-10],[x+30,y-10],[x+30,y+10],[x-30,y+10]],
});
const frame = (...lines) => ({width:1920,height:1080,lines});

test('跳蚤声誉只认余额左侧同一行，忽略普通导航、卖家、币种和多个候选', async () => {
  const header = '跳蚤市场\n浏览\n我的报价\n新增报价';
  assert.equal(isFleaPage('角色 商人 跳蚤市场 藏身处'),false);
  assert.equal(classifyShot(header),'traders');
  assert.equal(classifyShot('FLEA MARKET MY OFFERS ADD OFFER'),'traders');
  const input = frame(line('－0,22',1050),line('₽ 123 456',1220),line('€ 1 234',1410),line('8.52',1150,250));
  const data = await recognizeTraderStatusCrops({...input,fullText:header});
  assert.equal(data.fleaStanding,-.22);
  assert.deepEqual(data.traders,[]);
  assert.equal(fleaHeaderStanding(frame(line('0.00',1030),line('4 256 789',1230))),0);
  assert.equal(fleaHeaderStanding(frame(line('7.20 ₽ 135 000',1050))),7.2);
  for (const invalid of [
    [line('7.20',1020)], [line('720',1020),line('₽ 800',1250)],
    [line('7.20',1020,32,.4),line('₽ 800',1240)],
    [line('7.20',1020),line('₽ 800',1010)],
    [line('7.20',1020),line('₽ 800',1200,70)],
    [line('7.20',1020),line('7.32',1120),line('₽ 800',1200)],
    [line('7.20',1020,330),line('₽ 800',1200,330)],
  ]) assert.equal(fleaHeaderStanding(frame(...invalid)),null);
  const routed = await routeShots([{name:'a'}],async () => classifyShot(header),async () => ({screenshots:[data]}));
  assert.equal(routed.results[0].type,'traders');
});

test('核对时可取消或修改跳蚤声誉，保留当前模式的角色和商人，冲突不能静默覆盖', async () => {
  const {collectProfileRows,playerBar} = await import('../renderer/common/player-status-editor.js');
  const proposals = collectProfileRows([{fleaStanding:0},{fleaStanding:0},{fleaStanding:1.2}]);
  assert.equal(proposals.count,2);
  assert.equal(proposals.conflicts,1);
  const html = playerBar(proposals, () => '',true);
  assert.equal((html.match(/data-proposal="flea"/g)||[]).length,2);
  assert.equal((html.match(/name="apply"/g)||[]).length,2);
  assert.match(html,/name="fleaStanding".*value="0"/);
  const status = { pmcLevel:31, traders:{}, fleaStanding:-.15 };
  assert.throws(()=>state.mergePlayerStatusReview(status,proposals.flea),/冲突/);
  const saved = state.mergePlayerStatusReview(status,[proposals.flea[0]]);
  assert.deepEqual(saved,{ ...status,fleaStanding:0,previousFleaStanding:-.15 });
  assert.deepEqual(state.mergePlayerStatusReview(saved,[{pmcLevel:32}]),{...saved,pmcLevel:32});
  assert.deepEqual(state.recordFleaStanding(saved,{...status,fleaStanding:1}),{...status,fleaStanding:1,previousFleaStanding:0});
  assert.equal(state.recordFleaStanding(saved,{...status,fleaStanding:null}).fleaStanding,undefined);
  for (const value of ['0',Infinity,-10001,10001,NaN]) {
    assert.throws(()=>state.mergePlayerStatusReview(status,[{fleaStanding:value}]),/声誉/);
    assert.equal(state.normalizePlayerStatus({fleaStanding:value}).fleaStanding,undefined);
  }
});

test('跳蚤报价上限区分版本并跳过没有增位的 100 声誉档', async () => {
  const {fleaStandingTier:t,standingHint,ledgerStandingHtml} = await import('../renderer/common/flea-standing.js');
  assert.equal(t(-12).normal,1);
  assert.equal(t(-10).special,3);
  assert.equal(t(0).left,.2);
  assert.equal(t(.2).normal,4);
  assert.equal(t(6.99).left,.01);
  assert.equal(t(7).normal,5);
  assert.equal(t(60).next,150);
  assert.equal(t(100).normal,7);
  assert.equal(t(149.98).left,.02);
  assert.equal(t(1000).next,null);
  assert.match(standingHint(1000),/最高档/);
  assert.match(ledgerStandingHtml({fleaStanding:6.2,previousFleaStanding:5.1}),/6.2.*上次 5.1.*还差 0.8.*到 7.*成功卖出/);
  assert.doesNotMatch(ledgerStandingHtml({fleaStanding:'<script>'}),/<script>/);
});

test('账本单独刷新声誉，旧模式和晚返回的结果不替换当前报价提示', async () => {
  const { createLedger } = await import('../renderer/common/market-insights-ui.js');
  const pending=[];
  const ledger=createLedger(async()=>null,null,mode=>new Promise(resolve=>pending.push({mode,resolve})));
  const target={};
  const host={firstElementChild:{dataset:{mode:'pve'},querySelector:()=>target}};
  const previous=ledger.refreshStanding(host,'pve');
  const current=ledger.refreshStanding(host,'pve');
  await ledger.refreshStanding(host,'regular');
  assert.equal(pending.length,2);
  pending[1].resolve({playerStatus:{fleaStanding:7.5}});
  await current;
  pending[0].resolve({playerStatus:{fleaStanding:2.9}});
  await previous;
  assert.match(target.innerHTML,/跳蚤声誉 7.5/);
  assert.doesNotMatch(target.innerHTML,/跳蚤声誉 2.9/);
});

test('声誉进度按实际增位档计算，未知版本列出蓝边，已选版本只给对应报价数',async()=>{
  const { standingProgressHtml, ledgerStandingHtml } = await import('../renderer/common/flea-standing.js');
  const { playerBar } = await import('../renderer/common/player-status-editor.js');
  assert.match(standingProgressHtml(105),/progress max="1" value="0.5".*105 \/ 150.*最多同时报价 15 个.*蓝边或黑边\+蓝边 16 个/);
  assert.match(standingProgressHtml(1000),/value="1".*最高档/);
  assert.doesNotMatch(standingProgressHtml(NaN),/NaN|特殊版本/);
  for (const [edition,count,maximum] of [['白边',5,15],['黑边',5,15],['蓝边',6,16],['黑边+蓝边',6,16]]) {
    const status = {fleaStanding:7,traders:{}};
    for (const html of [ledgerStandingHtml(status,edition),playerBar(status,()=>'',false,edition)]) {
      assert.ok(html.includes('同时报价 '+count+' 个'));
      assert.ok(html.includes('最多同时报价 '+maximum+' 个'));
      assert.doesNotMatch(html,/特殊版本|蓝边|黑边/);
    }
  }
});
