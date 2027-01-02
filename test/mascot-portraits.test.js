'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { mascotActive, traderPortraitUrl } = require('../renderer/common/mascot-portraits.js');
const { normalizeMascotSettings }=require('../src/raid-mascots.js');
test('大图查看器只为随包的Boss 换装图放行本地 SVG', async () => {
  const { safeWikiImage } = await import('../renderer/common/phase6-map-ui.js');
  for (const src of ['app://data/icons/cos_povodyr-follower.png','app://data/icons/cos_big-pipe.svg']) assert.equal(safeWikiImage(src),src);
  for (const src of ['app://data/icons/other.svg','app://data/maps/cos_prapor.svg',
    'app://data/trader-portraits/sub/cos_prapor.svg','app://other/icons/cos_birdeye.svg',
    'app://other/trader-portraits/chibi-prapor.webp','app://data:1234/trader-portraits/chibi-prapor.webp']) {
    assert.equal(safeWikiImage(src),null);
  }
});

test('商人固定使用原头像，去掉旧换装配置，保留首领开关',()=>{
  const cfg={mascotBossUnlocked:true,mascotBoss:true,mascotTrader:true,mascotTraderStyle:'chibi'};
  normalizeMascotSettings(cfg);
  assert.ok(mascotActive(cfg) && cfg.mascotBoss && !cfg.mascotTrader && !cfg.mascotTraderStyle);
  for(const {slug} of Object.values(require('../data/quests-dump.json').traders)) {
    const url=traderPortraitUrl(slug);
    if(slug==='survivor') assert.equal(url,'');
    else assert.ok(url.endsWith('/'+slug+'.webp') && fs.existsSync(path.join(__dirname,'..','data','trader-portraits',slug+'.webp')));
  }
  for(const bad of ['chibi-prapor','../prapor','<b>']) assert.equal(traderPortraitUrl(bad),'');
});
test('补全黑色军团及向导护卫的头像映射',async()=>{
 const {bossCostume}=await import('../renderer/common/boss-costume.js');
 assert.equal(bossCostume('black-division'),'cos_black-div.png');
 assert.equal(bossCostume('povodyr-follower'),'cos_povodyr-follower.png');
});
