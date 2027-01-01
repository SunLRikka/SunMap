import { RUB_ID, hideoutStock } from './library-collection.js';
import { recipeAccess } from './recipe-access.js';
import { offerMissingUnlocks } from './offer-unlocks.js';

// 先聚合所有选中等级，再为每件材料分配一次库存。带勾优先，富余的可以抵普通需求。
export function goalRequirements(levels) {
  const items = new Map(), stations = new Map();
  for (const lv of levels) {
    for (const r of lv.requirements || []) {
      const need = items.get(r.item) || { item:r.item, count:0, gold:0 };
      need.count += r.count;
      if (r.fir || r.foundInRaid) need.gold += r.count;
      items.set(r.item,need);
    }
    for (const dep of lv.stationLevels || []) stations.set(dep.station,Math.max(dep.level,stations.get(dep.station)||0));
  }
  return { requirements:[...items.values()], stationLevels:[...stations].map(([station,level])=>({station,level})) };
}

export function goalRecipes(market, mode, recipeMode) {
  const index = new Map();
  for (const kind of ['craft','barter']) {
    const list = market[kind+'s'] || [], selected = recipeMode(mode,list);
    for (const recipe of list) {
      if (recipe.mode && recipe.mode !== selected) continue;
      for (const {item,count} of recipe.reward || []) {
        if (!item || !(count > 0)) continue;
        if (!index.has(item)) index.set(item,[]);
        index.get(item).push({kind,recipe,count});
      }
    }
  }
  return index;
}

export function goalPlan(levels, {collection, index, context, itemById, planUpgrade, combine, gate}) {
  const mode = collection.mode;
  const level = goalRequirements(levels);
  const plan = planUpgrade(level);
  const stock = Object.create(null);
  const byId = collection.inventory?.byMode?.[mode] || {};
  const direct = new Map();
  const left = id => Math.max(0,(byId[id]?.total || 0) - (direct.get(id) || 0));
  for (const row of plan.rows) {
    const {req,stock:s} = row;
    direct.set(req.item,req.count);
    const fir = hideoutStock({...req, fir:true},collection);
    const goldHeld = Math.min(req.gold,fir.held || 0,s.held || 0);
    row.firMissing = req.gold - goldHeld;
    const available = Math.min(req.count-req.gold, Math.max(0,(s.held || 0)-goldHeld));
    row.normalMissing = req.count-req.gold-available;
    row.progress = {totalRequired:req.count,firRequired:req.gold,total:s.held || 0,fir:fir.held || 0};
    s.missing = row.normalMissing+row.firMissing;
    row.options = [];
  }
  let rubles = 0, extra = 0;
  for (const row of plan.rows) {
    const {req, stock:s, options, normalMissing, firMissing} = row;
    if (req.item === RUB_ID) rubles += req.count;
    if (!s.missing || s.currency) continue;
    const mat = (id,count,tool=false) => {
      if (!stock[id]) stock[id] = {total:left(id)};
      return {id, count, tool, item:itemById(id)};
    };
    const access = mats=>recipeAccess(mats, mode, {...context,mode,recipeStock:stock,stashBalances:collection.stashBalances},context?.cashSnapshot);
    if (normalMissing) {
      const buy = access([mat(req.item, normalMissing)]);
      if (buy.reachable) options.push({kind:buy.mats[0].source, price:buy.buyCost, count:normalMissing, mats:buy.mats});
    }
    for (const {recipe,count,kind} of index.get(req.item) || []) {
      const amount = kind === 'craft' ? s.missing : normalMissing;
      if (!amount || !recipe.require?.length || recipe.require.some(r=>r.item===req.item)) continue;
      const runs = Math.ceil(amount/count);
      const inputs = recipe.require.map(r=>mat(r.item,r.count*(r.tool ? 1 : runs),!!r.tool));
      const result = access(inputs);
      const locked = !!(gate?.(recipe,kind) || offerMissingUnlocks(kind,recipe,context).length);
      options.push({kind, recipe, count:amount, runs, price:result.buyCost, locked,
        mats:result.mats, duration:(recipe.duration||0)*runs});
    }
    options.sort((a,b)=> Number(a.locked || a.price == null)-Number(b.locked || b.price == null) ||
      b.count-a.count || a.price-b.price || (a.duration||0)-(b.duration||0));
    const best = options.find(opt=>!opt.locked && opt.price != null);
    if (!best) continue;
    row.best = best;
    extra += best.price;
    // 各种配方共用仓库。用掉的原料不能再次冲抵下一个配方，工具保留。
    if (best.recipe) for (const input of best.mats) {
      if (!input.tool) stock[input.id].total = Math.max(0,stock[input.id].total-Math.ceil(input.count));
      else stock[input.id].total = Math.max(stock[input.id].total,Math.ceil(input.count));
    }
    if (combine) row.separate = best.count < s.missing ? {totalRequired:req.gold, firRequired:req.gold, total:req.gold-firMissing, fir:req.gold-firMissing} : null;
  }
  const total = collection.stashBalances?.rub || 0;
  const budget = rubles + (combine ? extra : 0);
  const gaps = plan.rows.filter(r=>r.req.item !== RUB_ID && r.stock.missing && r.separate !== null);
  return {...plan, gaps, rubles, extra, budget, total, missing:plan.rows.filter(r=>r.stock.missing).length};
}
