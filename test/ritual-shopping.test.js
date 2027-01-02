'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {planRitual,purchaseSummary}=require('../renderer/common/ritual-plan');
const {ritualStock,walletFromScreen,compareWallets,createReceiptMonitor}=require('../src/ritual-shopping');
const product=(id,base,avg)=>({id,name:id,minFlea:0,p:{pve:{base,avg,offers:6,sell:[{t:'A',p:23}]}}});
const items=[product('a',51,25),product('b',43,22),product('c',100,55)];
const plan=options=>planRitual({items,mode:'pve',threshold:206,...options});

test('自备指定精确件数，不重复添加同款，不得超格或献祭禁用品',()=>{
  const fixed=new Map([['a',2],['b',1]]);
  const result=plan({fixed});
  assert.deepEqual(result.items.map(x=>[x.id,x.count,x.cost]),[['a',2,0],['b',1,0],['c',1,55]]);
  assert.equal(plan({fixed,threshold:140}).costSum,0);
  assert.equal(plan({fixed,limit:3}),null);
  assert.equal(plan({fixed:new Map([['a',6]])}),null);
  assert.equal(plan({fixed,items:items.map(i=>({...i,canSacrifice:false}))}),null);
  assert.equal(plan({fixed,excluded:new Set(['a'])}),null);
});

test('同款库存与补购分开，整包实付只分摊用掉的数量',()=>{
  const stock=new Map([['a',{cost:14,count:2}]]);
  const result=plan({items:items.slice(0,1),stock,threshold:204});
  assert.equal(result.costSum,78);
  const {rows,...totals}=purchaseSummary(result,new Map([['a',{qty:5,amount:150}]]));
  assert.deepEqual(totals,{cash:50,stock:28,paid:150,used:60,extra:3,missing:0});
  assert.equal(rows[0].count,2);
  for (const qty of [-1,1.5,0,Infinity,999999]) {
    assert.equal(purchaseSummary(result,new Map([['a',{qty,amount:50}]])).missing,2);
  }
});

test('混合有界库存与不限数量的跳蚤报价，按五格内所有组合穷举核对',()=>{
  const stock=new Map([['a',{cost:17,count:1}],['c',{cost:43,count:2}]]);
  for (let limit=1;limit<=5;limit++) for(let threshold=1;threshold<=520;threshold+=13) {
    let min=Infinity;
    for(let a=0;a<=limit;a++) for(let b=0;b<=limit-a;b++) for(let c=0;c<=limit-a-b;c++) {
      if (51*a+43*b+100*c>=threshold) min=Math.min(min,25*a-8*Math.min(a,1)+22*b+55*c-12*Math.min(c,2));
    }
    assert.equal(plan({stock,limit,threshold})?.costSum??Infinity,min);
  }
});

test('仓库只用确定可卖的库存，保留品、用料、不确定和未加载不参与',()=>{
  const needs=Object.assign(id=>({canSell:true,customKeep:id==='b'}),{ready:true});
  const options={mode:'pve',needs,items:new Map(items.map(i=>[i.id,i])),pricing:{pmcLevel:1},
    inventory:{a:{total:7},b:{total:2},c:{total:2}},conditions:new Map([['c',[{uncertain:true}]]])};
  assert.deepEqual(ritualStock(options),[{id:'a',cost:23,count:5}]);
  for(const flag of ['craftMaterial','reserved','customKeep']) {
    assert.deepEqual(ritualStock({...options,needs:Object.assign(()=>({canSell:true,[flag]:true}),{ready:true})}),[]);
  }
  needs.ready=false;
  assert.deepEqual(ritualStock(options),[]);
});

test('跳蚤截图只取顶部三种货币，排除其他页和混合付款',()=>{
  const line=(text,x=50,y=30)=>({confidence:.98,text,box:[[x,y],[x+100,y],[x+100,y+20],[x,y+20]]});
  const lines=[line('跳蚤市场'),line('₽ 1,000,000',1200),line('€ 15',1400),line('$ 7',1600),line('₽ 111',1500,500)];
  const image={lines,width:1920,height:1080};
  assert.equal(walletFromScreen(image),null);
  lines.push(line('我的报价'),line('已购入 沙拉'));
  const before=walletFromScreen(image,['沙拉','其他']);
  assert.deepEqual(before,{rub:1000000,eur:15,usd:7,matched:['沙拉']});
  assert.equal(compareWallets(before,{...before,rub:880000}).amount,120000);
  assert.ok(compareWallets(before,before).error);
  assert.ok(compareWallets(before,{...before,usd:6,rub:900000}).error);
  lines[1].confidence=.2;
  assert.equal(walletFromScreen(image),null);
});

test('跳蚤页支持卢布与外币合框，货币顺序、数量、同排和置信度仍要可靠',()=>{
  const field=(text,x,y=90,confidence=.94)=>({text,confidence,box:[[x,y],[x+130,y],[x+130,y+27],[x,y+27]]});
  const check=(...rows)=>walletFromScreen({width:2560,height:1440,lines:[
    field('跳蚤市场',1280,25),field('新报价单',1550),field('42.18 ▲',1790),...rows
  ]});
  const expected={rub:654321,eur:2345,usd:7654,matched:[]};
  const two=field('P654 321 €2 345',1950);
  const dollars=field('$7 654',2270);
  assert.deepEqual(check(dollars,two),expected);
  assert.deepEqual(check(field('Р654 321 €2 345 $7654',1990)),expected);
  assert.deepEqual(check(field('P654321',1950),field('€2345 $7 654',2110)),expected);
  for(const text of ['P654 321 €2345','P65 43 €2345 $7654','XP654321 €2345 $7654',
    'P654321 $7654 €2345','P654321 €2345 €2345 $7654','P654321 €2345 $7654 过期'])
    assert.equal(check(field(text,1950)),null,text);
  assert.equal(check(two,field('$7654',2270,154)),null);
  assert.equal(check(two,field('$7654',2270,90,.45)),null);
  assert.equal(check(two,dollars,field('P1024',1550)),null);
});

test('截图按序结算一次，停止、换单、超时和过期图片不会污染采购',async()=>{
  let now=5000,release;
  const out=[];
  const monitor=createReceiptMonitor({now:()=>now,current:()=>true,publish:(job,r)=>out.push(r),
    scan:async({rub})=>rub?{rub,eur:1,usd:1}:new Promise(resolve=>{release=resolve;})});
  monitor.start({});
  const old=monitor.enqueue({});
  await Promise.resolve();
  monitor.start({});
  release({rub:123});
  await old;
  await monitor.enqueue({fileCreatedAt:100,rub:1000});
  await Promise.all([100,80,60].map(rub=>monitor.enqueue({rub})));
  assert.deepEqual(out,[{before:100},{before:100,after:80,amount:20,matched:[]}]);
  monitor.start({});
  now+=600001;
  await monitor.enqueue({rub:900});
  monitor.start({});
  monitor.stop();
  await monitor.enqueue({rub:800});
  assert.equal(out.length,2);
});
