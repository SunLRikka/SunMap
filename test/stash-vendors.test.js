'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeLibraryFilters, createLibraryFilterStore } = require('../renderer/common/library-filters');

async function stash(t, stashTrader = '') {
  const { createStashView } = await import('../renderer/common/library-stash.js');
  for (const [key,value] of Object.entries({window:{addEventListener(){}},localStorage:{getItem(){}}})) {
    const before = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>before ? Object.defineProperty(globalThis,key,before) : delete globalThis[key]);
  }
  const cards = {querySelectorAll:()=>[]};
  const panel = {querySelectorAll:()=>[],querySelector:s=>({'.stash-cards':cards,'.stash-info':{}})[s]};
  const host = {style:{setProperty(){}},querySelectorAll:()=>[],
    querySelector:s=>s==='.stash-panel' ? panel : panel.querySelector(s)};
  const store = createLibraryFilterStore({regular:{stashFilter:'sell',stashTrader}},async()=>{});
  const view = createStashView({host,setQuery(){}});
  const rows = [
    {traderId:'doctor',traderSlug:'therapist',source:'医生'},
    {traderId:'dealer',traderSlug:'prapor',source:'俄商'},
    {traderId:'other',source:'<未知>'},
    {traderId:null,source:'跳蚤净价'},
  ].map((r,i)=>({...r,id:String(i),name:'物品'+i,total:1,subtotal:10-i,canSell:true}));
  const show = (time,stashRows=rows) => view({mode:'regular',layout:{time},saleStatus:'ready',
    stashRows,...store('regular')},'');
  show(1);
  return {
    show, rows, filters:store('regular').filters,
    click:dataset=>panel.onclick({target:{closest:()=>({dataset})}}),
    choose:value=>panel.onchange({target:{matches:s=>s==='.stash-trader',value}}),
    html:()=>host.innerHTML,
    check(option,expected) {
      const html = host.innerHTML;
      const menu = html.match(/<select class="stash-trader"[^>]*>([\s\S]*?)<\/select>/)[1];
      assert.equal(menu.match(/value="([^"]*)" selected/)[1],option);
      const lit = [...html.matchAll(/data-vendor="([^"]+)"[^>]+aria-pressed="true"/g)].map(m=>m[1]);
      assert.deepEqual(lit,expected);
      const ids = [...html.matchAll(/class="stash-card"[^>]+data-item-id="([^"]+)"/g)].map(m=>m[1]).sort();
      assert.deepEqual(ids,rows.filter(r=>expected.includes(r.traderId || 'flea')).map(r=>r.id));
    },
  };
}

test('全部亮起，按渠道逐个排除、熄灭全部、跨批次恢复并逐个点回',async t=>{
  const s = await stash(t);
  const toggle = vendor=>s.click({vendor});
  s.check('',['doctor','dealer','other','flea']);
  assert.equal(s.html().match(/class="stash-portrait stash-flea"/g).length,2);
  assert.match(s.html(),/&lt;未知&gt;/);
  toggle('doctor');
  s.check('multi',['dealer','other','flea']);
  assert.deepEqual(s.filters.stashTrader,['dealer','other','flea']);
  s.show(2);
  s.check('multi',['dealer','other','flea']);
  toggle('dealer');
  toggle('other');
  s.check('flea',['flea']);
  toggle('flea');
  s.check('none',[]);
  assert.deepEqual(s.filters.stashTrader,[]);
  s.show(3);
  s.check('none',[]);
  toggle('doctor');
  s.check('doctor',['doctor']);
  toggle('other');
  toggle('dealer');
  s.check('direct',['doctor','dealer','other']);
  toggle('flea');
  s.check('',['doctor','dealer','other','flea']);
});

test('下拉预设同步灯和结果，旧单选与缺失渠道不覆盖偏好，清空筛选恢复全部',async t=>{
  const s = await stash(t,'direct');
  s.check('direct',['doctor','dealer','other']);
  s.choose('doctor');
  s.check('doctor',['doctor']);
  s.choose('flea');
  s.check('flea',['flea']);
  s.choose('none');
  s.check('none',[]);
  s.choose('');
  s.check('',['doctor','dealer','other','flea']);
  s.choose('direct');
  s.click({vendor:'doctor'});
  s.show(2,[s.rows[1]]);
  assert.deepEqual(s.filters.stashTrader,['dealer','other']);
  s.show(3);
  s.check('multi',['dealer','other']);
  s.click({clearFilters:''});
  assert.equal(s.filters.stashTrader,'');
  s.click({filter:'sell'});
  s.check('',['doctor','dealer','other','flea']);
});

test('渠道多选按模式保留，拒绝无效 ID 和异常长度',()=>{
  const raw = {regular:{stashTrader:['a','flea']},pve:{stashTrader:[]},pvps:{stashTrader:'direct'}};
  for (const invalid of [[1],[''],['x\n'],[{}],Array(33).fill('a')]) {
    assert.deepEqual(normalizeLibraryFilters(raw,{regular:{stashTrader:invalid}}),raw);
  }
});
