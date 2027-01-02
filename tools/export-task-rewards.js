#!/usr/bin/env node
'use strict';

// 离线重建：node tools/export-task-rewards.js <缓存目录> [SPT 数据库目录]
// 首次运行加 --refresh 只下载 tarkov.dev 三档任务和英文 Wiki 的补充页，不访问中文 Wiki。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { applyQuestsOverlay, createQuestCatalog } = require('../src/quests-data');
const { christmasTreeStationId, christmasGate, holidayIds } = require('../renderer/common/christmas-rules');
const { skills } = require('../renderer/common/progress-data');
const data = path.resolve(__dirname, '../data');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const modes = { regular:'regular', pve:'pve', pvps:'pvp-season' };
const money = { Roubles:'₽', Dollars:'$', Euros:'€' };
const fmt = n => n.toLocaleString('en-US');

function makeRewards(folder, db, refresh = false) {
  const quests = read(path.join(data, 'quests-dump.json'));
  applyQuestsOverlay(quests, data);
  const catalog = createQuestCatalog(quests.tasks);
  const items = read(path.join(data, 'economy-dump.json')).items;
  const byId = new Map(items.map(i => [i.id, i]));
  const byEn = new Map(items.map(i => [i.nameEn?.toLowerCase(), i.id]));
  const traders = new Map(quests.traders.map(t => [t.id, t.name]));
  const zh = read(path.join(db, 'locales/global/ch.json'));
  const spt = read(path.join(db, 'templates/quests.json'));
  const market = read(path.join(data, 'market-dump.json'));
  const stations = new Map(market.hideout.modules.map(m => [m.id, zh[m.name] || m.normalizedName]));
  const wiki = read(path.join(data, 'task-guides.json')).guides;
  const recipeNames = { craft:'解锁藏身处制作', barter:'解锁交换配方' };
  const result = { source:'json.tarkov.dev / SPT / Escape from Tarkov Wiki', revisions:{}, names:{}, common:{}, regular:{}, pve:{}, pvps:{} };
  const missing = [];
  function source(name, url) {
    const file = path.join(folder, name + '.json');
    if (refresh) {
      const buf = execFileSync('curl', ['-fsS','--max-time','90',url], { maxBuffer:64*1024*1024 });
      const raw = JSON.parse(buf);
      if (!raw.data?.tasks && !raw.query?.pages) throw Error(name + ' 下载异常');
      fs.mkdirSync(folder, { recursive:true });
      fs.writeFileSync(file, buf);
    }
    return read(file);
  }
  const raw = Object.fromEntries(Object.entries(modes).map(([mode, code]) =>
    [mode, source(code+'-tasks', 'https://json.tarkov.dev/'+code+'/tasks').data.tasks]));
  // 英文 Wiki 的圣诞任务明确按模式拆分，部分上游赛季条目反而给出了常驻奖励。
  const titleOf = t => t.prestigeStage ? 'New Beginning (Prestige '+t.prestigeStage+')'
    : t.wiki?.includes('fandom.com/wiki/') ? decodeURIComponent(t.wiki.split('/wiki/')[1]).replaceAll('_',' ')
    : t.nameEn?.replace(/ \[Season PvP\]$/, '');
  const supplement = quests.tasks.filter(t => Object.values(holidayIds).includes(t.id) ||
    t.name.includes('PVP 赛季') || t.nameEn === "The Guiding Hand - In Beast's Skin");
  const pages = new Map();
  function addPages(name, titles) {
    const url = 'https://escapefromtarkov.fandom.com/api.php?action=query&format=json&prop=revisions&rvprop=ids%7Ccontent&rvslots=main&redirects=1&titles=';
    const doc = source(name, url + encodeURIComponent([...new Set(titles)].join('|')));
    for (const page of Object.values(doc.query.pages)) if (page.revisions) pages.set(page.title, page.revisions[0]);
  }
  addPages('reward-english-api', supplement.map(titleOf));
  addPages('prestige-api', quests.tasks.filter(t=>t.prestigeStage).map(titleOf));

  function build(t, mode, recipes) {
    const groups = {};
    const add = (key, row) => { (groups[key] ||= []).push(row); };
    const label = (id, fallback) => zh[id+' name'] || zh[id+' Name'] || fallback;
    function item(key, id, count, detail, recipe) {
      const it = byId.get(id);
      if (key === '物品' && money[it?.nameEn]) return add('游戏币', '+' + fmt(count) + ' ' + money[it.nameEn]);
      if (key === '物品') {
        const previous = groups[key]?.find(x=>x.id===id);
        if (previous) { previous.count += count; return; }
      }
      result.names[id] = it?.name || quests.items[id] || quests.wikiRewardNames?.[id] || label(id, '任务物品');
      add(key, { id, count, detail, recipe });
    }
    const seen = new Set();
    function unlock(tab, id, vendor, level, count, recipe) {
      const key = [tab,vendor,id,level].join(':');
      if (seen.has(key)) return;
      seen.add(key);
      const vendorLabel = (tab === 'craft' ? stations : traders).get(vendor);
      const detail = [vendorLabel, level && level+'级'].filter(Boolean).join(' ');
      item(recipeNames[tab] || '解锁购买配方', id, count, detail, recipe);
    }
    const holiday = Object.values(holidayIds).includes(t.id);
    const src = raw[mode][t.id];
    const guide = wiki[t.id]?.rewardsHtml || t.wikiBrief?.rewardsHtml;
    const standing = (name, n) => add('商人好感', name + ' ' + (n > 0 ? '+' : '') + n);
    // 本次活动英文 Wiki 有明确的常驻 / 赛季分表，按实际产物复用资料库的圣诞树门槛。
    if (holiday || (!src && !guide && !spt[t.id]?.rewards?.Success?.length)) {
      const name = titleOf(t);
      const rev = pages.get(name);
      if (rev) {
        result.revisions[name] = rev.revid;
        const body = rev.slots.main['*'];
        let rewards = body.slice(body.search(/==\s*Rewards/i)).split(/\n==[^=]/)[0];
        if (rewards.includes('====PvP S====')) rewards = rewards.split('====PvP S====')[mode === 'pvps' ? 1 : 0];
        // 这些页面没有逐个给出赛季 / PvE 的专属值，只作同名任务参考。
        if (!holiday && (t.prestigeStage || t.name.includes('PVP 赛季'))) groups.reference = true;
        for (const line of rewards.split(/\r?\n/).filter(s=>s.startsWith('* '))) {
          const text = line.slice(2).replace(/\[\[([^\]]+)\]\]/g,'$1').replace(/<[^>]+>|''+/g,'');
          const amount = Number(text.match(/^\+?([\d,]+)/)?.[1].replaceAll(',',''));
          if (text.includes(' EXP')) add('经验值', amount);
          else if (/^\d[\d,]* (Roubles|Dollars|Euros)$/.test(text)) add('游戏币', '+'+fmt(amount)+' '+money[text.split(' ').at(-1)]);
          else if (/ GP coins?$/.test(text)) item('物品',byEn.get('gp coin'),amount);
          else if (/ Rep [+-]/.test(text)) {
            const [name, delta] = text.split(' Rep ');
            standing(quests.traders.find(t=>t.nickname===name)?.name || name, Number(delta));
          } else if (/^Unlocks craft/.test(text)) continue;
          else if (text.startsWith('Unlocks Ref')) add('解锁商人','竞技场裁判');
          else if (text.includes('Parquet')) add('藏身处装饰','拼花地板');
          else if (text.includes('Arena|')) add('其他','《逃离塔科夫：竞技场》3 天试用');
          else if (text.includes('End of the Line')) add('解锁转移点','森林 · End of the Line');
          else if (/^\d+× /.test(text)) {
            const en = text.split('× ')[1].trim().toLowerCase();
            const id = byEn.get(en+' default') || byEn.get(en);
            if (!id) throw Error('未匹配物品 ' + en);
            item('物品', id, amount);
          } else throw Error('未解析英文 Wiki 奖励 ' + text);
        }
      }
    } else if (src) {
      if (src.experience > 0) add('经验值',src.experience);
      const r = src.finishRewards;
      for (const row of r.traderStanding) standing(traders.get(row.trader),row.standing);
      for (const row of r.items) item('物品',row.item,row.count);
      for (const row of r.skillLevelReward) add('技能等级',(skills[row.skill] || row.skill)+' +'+row.level);
      for (const id of r.traderUnlock) add('解锁商人',traders.get(id));
      for (const id of r.traderDialogueUnlock || []) add('解锁对话',traders.get(id));
      for (const id of r.achievement || []) add('成就',label(id,'任务成就'));
      for (const row of r.customization || []) add('藏身处装饰',label(row.id,row.customizationType));
      for (const row of r.offerUnlock) {
        const match = recipes.some(r=>r.traderId===row.trader && r.reward[0].item===row.item);
        if (match) continue;
        const exchange = guide?.split('<i></i>').find(part=>part.includes('解锁交换配方') && part.includes(row.item));
        const offers = exchange && market.barters.filter(x=>x.mode===mode && x.traderId===row.trader &&
          x.reward[0].item===row.item && x.level===row.level);
        unlock(exchange ? 'barter' : 'buy', row.item, row.trader, row.level, undefined, offers?.map(x=>x.id));
      }
      for (const row of r.craftUnlock) {
        const match = recipes.some(r=>r.stationId===row.station && r.reward[0].item===row.item);
        if (match) continue;
        const crafts = market.crafts.filter(x=>x.mode===mode && x.stationId===row.station &&
          x.reward[0].item===row.item && x.level===row.level);
        unlock('craft',row.item,row.station,row.level,row.count,crafts.map(x=>x.id));
      }
    } else if (!guide) {
      // 下架的万圣节任务不再随在线快照下发，保留静态库中公开的完成奖励。
      for (const row of spt[t.id]?.rewards?.Success || []) {
        if (row.isHidden || (row.gameMode?.length && !row.gameMode.includes(modes[mode]))) continue;
        const id = row.items?.find(it=>it._id===row.target)?._tpl;
        if (row.type==='Experience') add('经验值',row.value);
        if (row.type==='Item' && id) item('物品',id,row.value);
        if (row.type==='Achievement') add('成就',label(row.target,'任务成就'));
        if (row.type==='AssortmentUnlock' && id) unlock('buy',id,row.traderId,row.loyaltyLevel);
      }
    }
    for (const row of recipes) {
      const tab = row.stationId ? 'craft' : 'barter';
      const vendor = row.stationId || row.traderId;
      const { item:id, count } = row.reward[0];
      const same = recipes.filter(r => (r.stationId || r.traderId) === vendor && r.reward[0].item === id && r.level === row.level);
      // 相同产物有两套材料时，两套都交给玩家选，不能只跳到第一条。
      unlock(tab,id,vendor,row.level,count,same.map(r=>r.id));
    }
    // 例如「口干舌燥」的两条医疗站配方只在攻略中给出了关联，不能混入圣诞树的同名产物。
    const section = guide?.split('<i></i>').find(s=>s.trim().startsWith('解锁藏身处制作'));
    for (const [,name,lvl,id] of (section || '').matchAll(/<span>([^<]+) <span>(\d+)级<\/span><\/span><span>制作<\/span><a data-item="([a-f0-9]{24})"/g)) {
      if (groups.解锁藏身处制作?.some(row=>row.id===id)) continue;
      const matches = market.crafts.filter(r=>r.mode===mode && stations.get(r.stationId)===name && r.level===+lvl && r.reward[0].item===id);
      if (matches.length) unlock('craft',id,matches[0].stationId,+lvl,undefined,matches.map(r=>r.id));
    }
    // 默认预设和基础装备各有一个 ID，中文攻略仍会列基础装备。
    const baseItems = (groups.物品 || []).map(o=>byId.get(o.id)?.nameEn)
      .filter(n=>n?.endsWith(' Default')).map(n=>byEn.get(n.slice(0,-8).toLowerCase()))
      .filter(id=>id && guide?.includes(id));
    if (baseItems.length) groups.baseItems = baseItems;
    if (!guide && !Object.keys(groups).length) missing.push([mode,t.name]);
    return groups;
  }
  for (const mode of Object.keys(modes)) {
    const tree = christmasTreeStationId(market,mode);
    const byTask = new Map();
    for (const recipe of [...market.crafts,...market.barters]) {
      if (recipe.mode !== mode) continue;
      const gate = tree && recipe.stationId === tree ? christmasGate(recipe,mode) : recipe;
      const task = gate.ambiguousTask || gate.taskUnlock;
      for (const id of [task].flat().filter(Boolean)) {
        if (!byTask.has(id)) byTask.set(id,[]);
        byTask.get(id).push(recipe);
      }
    }
    for (const task of catalog.forMode(mode,{})) {
      const groups = build(task,mode,byTask.get(task.id) || []);
      if (Object.keys(groups).length) result[mode][task.id] = groups;
    }
  }
  // 共用条目只保存一次；差异按完整模式分开，禁止稀疏合并带入别档的活动奖励。
  for (const [id, group] of Object.entries(result.regular)) {
    if (Object.keys(modes).every(mode=>JSON.stringify(result[mode][id])===JSON.stringify(group))) {
      result.common[id]=group;
      for (const mode of Object.keys(modes)) delete result[mode][id];
    }
  }
  if (missing.length) throw Error('缺少任务奖励 ' + JSON.stringify(missing));
  return result;
}

if (require.main === module) {
  const [, , folder, db] = process.argv.filter(a=>a!=='--refresh');
  if (!folder) throw Error('请指定任务奖励原始快照目录');
  const out = makeRewards(folder, db || path.resolve(__dirname,'../../SPT/SPT_Runtime/SPT_Data/database'), process.argv.includes('--refresh'));
  fs.writeFileSync(path.join(data,'task-rewards.json'), JSON.stringify(out)+'\n');
  console.log('任务奖励', Object.fromEntries(Object.entries(out).map(([k,v])=>[k,Object.keys(v).length])));
}
module.exports = { makeRewards };
