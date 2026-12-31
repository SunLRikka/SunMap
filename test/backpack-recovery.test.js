'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeBackpackImage } = require('../src/backpack-value');
const { loadStashItemIcon } = require('../src/stash-shot-icons');
const { buildEconIndex } = require('../src/econ-index');
const economy = require('../data/economy-dump.json');
const { byText } = buildEconIndex(economy);
const cell = 84;

// 复用实测两轮 OCR 文本和离线图标特征，在内存中拼格子，避免把玩家整张截图写入测试。
async function scan(specs, loadItemIcon) {
  const width = 4 * cell + 16, height = 2 * cell + 16;
  const pixels = Buffer.alloc(width * height * 4);
  const pixel = (x,y,color) => pixels.set(color, (y * width + x) * 4);
  const cyan = [190,175,75,255];
  const regions = specs.map(({name,source='backpack',border='',cols,rows},i) => {
    const item = economy.items.find(item => item.name === name);
    const art = loadStashItemIcon(item);
    assert.ok(art,name);
    cols ??= item.w;
    rows ??= item.h;
    const x = 8 + i * cell, y = 8, w = cols * cell, h = rows * cell;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const at = (Math.floor(v * art.height / h) * art.width + Math.floor(u * art.width / w)) * 4;
      pixel(x + u,y + v,art.pixels.subarray(at,at + 4));
    }
    for (let u = w - 21; u < w - 10; u++) pixel(x + u,y + 7,[210,210,210,255]);
    for (let p = 0; p < cell; p++) {
      if (border.includes('top')) pixel(x+p,y+2,cyan);
      if (border.includes('left')) pixel(x+2,y+p,cyan);
      if (border === 'outside') { pixel(x+p,y,cyan); pixel(x,y+p,cyan); }
      if (border === 'corner' && p < cell/2) { pixel(x+p,y+2,cyan); pixel(x+2,y+p,cyan); }
      if (border === 'bottom' && p >= cell/2) { pixel(x+p,y+2,cyan); pixel(x+2,y+p,cyan); }
    }
    return { source, cell, x,y,w,h,cols,rows };
  });
  let saved;
  const result = await analyzeBackpackImage({ width,height,pixels,byText,loadItemIcon,
    detection:{status:'inventory',regions,slots:regions.map(box=>[box])},
    getNeeds:()=>({rows:[]}), onValuation:state=>{saved=state;},
    ocrBox:({x,h})=>{
      const [first,retry=first] = specs[Math.floor((x-8)/cell)].reads;
      return h < 20 ? first : retry;
    } });
  assert.equal(saved.occurrences.length,specs.length);
  assert.equal(result.rows.length,specs.length);
  return { rows:result.rows, occurrences:saved.occurrences };
}

const wrench = { name:'Inseq燃气管扳手', reads:['Inseo','Insea'] };
const poster = { name:'竞技场广告海报', reads:['CSENA\n海报','CTENA\n海报'] };
const tape = { name:'管道胶带', reads:['',''] };
const splint = { name:'Tigzresq 夹板', source:'pockets', reads:['igzreso','igzresa'] };
const painkiller = { name:'布洛芬止痛药', source:'pockets', reads:['8\n布','8'] };
const grizzly = { name:'Grizzly急救包', reads:['Grizziy','Grizziy'] };
const fan = { name:'CPU风扇', reads:['CPURU','CPU风房'] };

test('口袋热键挡住布洛芬、背包急救包和风扇读错一个字时按图复核', async () => {
  for (const spec of [painkiller,{...painkiller,reads:['O','8']},{...painkiller,reads:['布洛\nR','8']},grizzly,fan]) {
    const {occurrences} = await scan([spec]);
    assert.equal(occurrences[0].item?.name,spec.name);
    assert.equal(occurrences[0].count,1);
    assert.equal((await scan([spec],()=>null)).rows[0].advice,'review');
  }
});

test('单列胸挂里同名 GEN M3 弹匣缺图或图案同分，偏移复核仍留待确认', async () => {
  const spec = { name:'Magpul PMAG 30 GEN M3 5.56x45 STANAG 30发弹匣', source:'rig', reads:['GEN M3'] };
  const art = loadStashItemIcon(economy.items.find(i=>i.name===spec.name));
  for (const load of [()=>null,()=>art]) {
    const {occurrences,rows} = await scan([spec],load);
    assert.equal(occurrences[0].reason,'物品重名');
    assert.equal(rows[0].advice,'review');
  }
});

test('背包两次识别均有错字、海报混入印刷字、胶带空白、夹板被快捷键挡住，分别按图复核', async () => {
  for (const spec of [wrench,poster,tape,{...tape,reads:['','道胶带']},splint,{...splint,reads:['7 gzres0','7 igzresa']}]) {
    const {rows,occurrences} = await scan([spec]);
    const item = economy.items.find(i=>i.name===spec.name);
    assert.equal(occurrences[0].item?.id,item.id,spec.name);
    assert.equal(rows[0].itemId,item.id,spec.name);
    assert.equal(rows[0].count,1);
  }
});

test('错图、错误占格、缺图、同分候选和非口袋的残缺夹板标签均留待确认', async () => {
  for (const spec of [
    {...wrench,name:'400毫升WD-40'}, {...poster,name:'Grizzly急救包'},
    {...tape,name:splint.name}, {...splint,name:tape.name}, {...splint,source:'backpack'},
    {...wrench,cols:2,rows:1}, {...tape,reads:['其他','无关文字']},
    {...painkiller,name:splint.name}, {...painkiller,source:'backpack'}, {...painkiller,reads:['其他','8']},
    {...grizzly,name:poster.name}, {...grizzly,cols:1,rows:1}, {...fan,name:tape.name},
  ]) {
    const {rows,occurrences} = await scan([spec]);
    assert.ok(!occurrences[0].item,spec.name);
    assert.equal(occurrences[0].reason,'物品未识别',spec.name);
    assert.equal(rows[0].advice,'review',spec.name);
  }
  const sameArt = loadStashItemIcon(economy.items.find(i=>i.name===tape.name));
  for (const load of [()=>null,()=>sameArt]) assert.ok(!(await scan([tape],load)).occurrences[0].item);
});

test('游戏自动愿望边框不能证明主动保留，无需求时与普通格子采取相同建议', async () => {
  const slot = {...tape,reads:['管道胶带']};
  const {rows,occurrences} = await scan(['corner','left','top','outside'].map(border=>({...slot,border})));
  assert.ok(occurrences.every(o=>o.item?.name===slot.name));
  assert.ok(rows.every(row=>row.advice!=='keep' && row.advice===rows[0].advice));
  assert.ok(rows.every(row=>!row.reasons.includes('游戏愿望清单')));
});
