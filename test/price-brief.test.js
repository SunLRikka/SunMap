'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildPriceModel,describePrice}=require('../src/price-model');
const {rankSupply}=require('../src/price-brief');
const {marketTaskNeeds}=require('../src/market-task-needs');
const data={economy:require('../data/economy-dump.json'),market:require('../data/market-dump.json'),
  requirements:marketTaskNeeds(require('../data/requirements-dump.json')),baseline:require('../data/market-baseline.json'),
  supply:require('../data/market-supply.json')};
const pve=buildPriceModel(data,'pve');
const pickles='67586af7036d7f3da60c3612', saline='59e3606886f77417674759a5';
test('同类供给分组不将缺值误算为稀缺，不同排序和同分不影响名次',()=>{
  const rows=[1,2,3,4,5,6].map(id=>({id,item:{cat:'a'}}));
  const items=Object.fromEntries([1,2,3,3,5].map((container,i)=>[i+1,{container,loose:0}]));
  rankSupply(rows.reverse(),{schema:1,source:'SPT',maps:[{}],items});
  assert.deepEqual(rows.map(r=>r.supplyRank),[undefined,1,.25,.25,-.5,-1]);
});
test('盐水溶液价格卡分开列设施需求、带勾、产出和自用替代预算',async()=>{
  const value=describePrice(pve,saline);
  const b=value.report.brief, r=b.budget;
  assert.deepEqual(b.facilities.map(f=>[f.name,f.level,f.count]),[['医疗站',2,6],['医疗站',3,10]]);
  assert.equal(b.fir,3);
  assert.equal(b.spawn.covered,b.spawn.total);
  assert.ok(b.spawn.share>.5);
  assert.equal(Math.floor((r.total-r.rest)/r.count),r.ceiling);
  const {priceReasonHtml}=await import('../renderer/common/price-reason.js');
  b.scans.unshift({at:b.scans[0].at-3600000,price:92300});
  b.spawn.maps[0]={name:'<script>'};
  const html=priceReasonHtml(value,s=>String(s).replaceAll('<','&lt;'));
  assert.match(html,/brief-plot.*<path class="price-guide".*稳定估值/);
  assert.match(html,/price-brief.*brief-plot.*医疗站 2 级 ×6.*3 级 ×10.*另需带勾 ×3.*SPT 模拟.*容器池单次抽取/);
  assert.doesNotMatch(html,/<script>|NaN|undefined/);
});
test('中文 Wiki 的两个 PvE 物品页互相矛盾时保留来源，不能称酸黄瓜需求归零',async()=>{
  const value=describePrice(pve,pickles);
  const b=value.report.brief;
  assert.ok(b.dispute);
  assert.equal(b.dispute.count,2);
  assert.equal(b.dispute.spt.taskLock,false);
  assert.match(b.dispute.spt.version,/^5\.0\.1/);
  assert.equal(b.dispute.level,4);
  assert.equal(pve.rows.get(pickles).growth,0);
  assert.equal(b.change,undefined);
  const {priceReasonHtml}=await import('../renderer/common/price-reason.js');
  const html=priceReasonHtml(value,String);
  assert.match(html,/4 级.*酸黄瓜 ×2.*Leupold.*确认材料/);
  assert.doesNotMatch(html,/中文 Wiki 材料页|SPT 商人报价 ID|未列任务锁|古董斧头 ×2/);
  assert.doesNotMatch(html,/需求下降|需求减弱|从 2 件变为 0 件/);
  const m=data.market;
  const recipe=m.barters.find(r=>r.mode==='pve' && r.reward[0]?.item===b.dispute.product);
  const current=buildPriceModel({...data,market:{...m,barters:[...m.barters,
    {...recipe,require:[{item:pickles,count:2}]}]}},'pve');
  assert.equal(describePrice(current,pickles).report.brief.dispute,undefined);
  assert.equal(describePrice(buildPriceModel(data,'regular'),pickles).report.brief.dispute,undefined);
});
test('整个配方缺失只能说明该期未收录，不能推断已移除',()=>{
  const market={...data.market,barters:data.market.barters.filter(r=>r.reward[0]?.item!=='676175789dcee773150c6925')};
  const model=buildPriceModel({...data,market},'pve');
  const row=model.rows.get(pickles);
  assert.equal(row.growth,0);
  assert.equal(row.actions[0].uncertain,true);
  assert.match(describePrice(model,pickles).details.join(' '),/本期快照未收录/);
});

test('稳定估值右侧直接对比扣费和商人，所有扫描区间可悬停，只有正毛利配方进入自用',async()=>{
  const {priceReasonHtml}=await import('../renderer/common/price-reason.js');
  const result=describePrice(pve,saline);
  const report=result.report;
  report.ask=50000; report.vendorSell=47500; report.net=45000;
  report.brief.scans=[{at:1000,price:30000},{at:2000,price:50000}];
  report.routes=[{recipeId:'good',kind:'craft',units:1,outputId:saline,materials:[]}];
  const render=profit=>priceReasonHtml(result,String,false,{recipe:()=>({complete:profit!=null,profit,cost:10,value:10+profit,mats:[]})});
  const html=render(5);
  assert.match(html,/estimate-sale.*最低挂价 50,000.*扣费后 45,000.*建议卖给商人，多得 2,500/);
  assert.equal((html.match(/class="price-hover"/g)||[]).length,2);
  assert.match(html,/data-sun-tip="[^"]*30,000 ₽".*data-sun-tip="[^"]*50,000 ₽"/);
  assert.match(html,/>自用<.*data-act="recipe-detail".*data-id="good".*毛利/);
  for (const profit of [0,-10,null]) assert.doesNotMatch(render(profit),/>自用</);
  report.net=49000;
  assert.match(render(2),/跳蚤多得 1,500/);
});
