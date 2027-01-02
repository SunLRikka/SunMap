'use strict';

// 在隔离的联机套件中注入一件已识别的软管。仍走主进程的真实房间、设置、估值窗口和消息通道。
const path = require('node:path');
const { app } = require('electron');
const dir = process.env.TAKOV_USER_DATA;
const itemId = process.env.SUNMAP_VERIFY_BAG_ITEM;
if (!dir || !path.basename(dir).startsWith('carry-preflight-') || process.env.TAKOV_VERIFY_QUIET !== '1'
    || !/^[a-f0-9]{24}$/.test(itemId)) throw Error('仅限隔离背包验收');
app.setAppPath(path.resolve(__dirname,'../..'));
app.setPath('sessionData',dir);
const mod = require('../../src/backpack-hud');
const create = mod.createBackpackHud;
mod.createBackpackHud = options => {
  const hud = create({...options, eligible:() => true, isGameForeground:null});
  const context = {mode:'pve'};
  const timer = setInterval(() => {
    if (!options.peerHints(new Set([itemId]),context)?.has(itemId)) return;
    clearInterval(timer);
    hud.show({context,payload:{status:'inventory',phase:'final',imageSize:{width:640,height:480},
      gridLayout:{bounds:{x:0,y:0,width:640,height:480}},display:{backpackShowPeerNeeds:true,backpackGridEnabled:false},
      rows:[{itemId,name:'波纹软管',iconUrl:'app://data/item-icons/'+itemId+'.webp',advice:'value',
        source:'backpack',width:2,height:1,bounds:{x:90,y:120,w:100,h:50}}]}});
  },100);
  timer.unref();
  return hud;
};
require('../../main');
