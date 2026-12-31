'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('X 光检查室六处坐标按编号对齐，保留楼层与攻略图，排除随机池，不移动门锁',()=>{
  const data = require('../src/maps-data');
  const id='64ccc246ff54fb38131acf29';
  data.load(require.resolve('../data/maps-dump.json'));
  const detail=data.getByKey('streets-of-tarkov');
  const points = detail.lootLoose.filter(p=>p.wikiKind==='key' && p.items.some(t=>t.id===id))
    .sort((a,b)=>a.wikiDetails.ordinal-b.wikiDetails.ordinal);
  assert.equal(points.length,6);
  assert.deepEqual(points.map(p=>p.wikiFloorLayer),[1,1,2,1,2,2].map(i=>i===1?'Ground_Level':'Second_Floor'));
  assert.ok(points.every(p=>p.wikiDetails.images.length && p.wikiDetails.locationHint));
  assert.deepEqual(points[1].position,{x:219.362,y:1.7529,z:171.8531});
  assert.match(points[1].wikiDetails.description,/鱼缸.*本子/);
  assert.match(points[5].wikiDetails.description,/候诊椅/);
  assert.equal(detail.locks.filter(l=>l.key?.id===id).length,1);
  const keys = new Set(require('../data/economy-dump.json').items.filter(i=>i.types?.includes('keys')).map(i=>i.id));
  const list = require('../src/key-spawns').buildKeySpawnIndex([{detail}],keys).get(id);
  assert.deepEqual(list.map(p=>p.ordinal),[1,2,3,4,5,6]);
});

test('账本按当季材料还原 RPK 弹鼓，历史配方无当期毛利，当前配方可跳转',()=>{
  const economy = require('../data/economy-dump.json');
  const baseline = require('../data/market-baseline.json');
  const market = require('../data/market-dump.json');
  const {seasonRecipeCards}=require('../renderer/common/market-insights-ui');
  const id='59faf98186f774067b6be103', product = '5bed625c0db834001c062946';
  const current='57347d9c245977448b40fa85';
  const name=economy.items.find(x=>x.id===product).name;
  for(const mode of ['pve','regular']){
    const calls=[];
    const html=seasonRecipeCards(id,{slot:1,product:name,before:[2],after:[]},{
      mode,economy,market,baseline,escapeHtml:String,
      priceContext:{ image:key=>'app://data/item-icons/'+key+'.webp',recipe:r=>{
        calls.push(r);return {complete:true,cost:1000,profit:500};
      }}});
    const [past,now]=html.split('当前配方');
    assert.match(past,/中文 Wiki.*英文 Wiki/);
    assert.ok(past.includes(id+'.webp') && !past.includes(current));
    assert.doesNotMatch(past,/毛利/);
    assert.equal(calls.length,1);
    assert.ok(now.includes(current+'.webp') && !now.includes(id));
    assert.match(now,/recipe-detail/);
    assert.match(now,/毛利/);
    assert.ok([past,now].every(part=>part.includes(product+'.webp') && part.includes('×2')));
  }
});
