'use strict';

const { parseStashBalances, stashAdvice, stashEstimate, stashOffer } = require('./stash-assets');
const { isFleaPage } = require('./flea-standing-ocr');
const { ritualValue, MAX_ITEMS } = require('../renderer/common/ritual-plan');

// 只给资料库可售数量和当前净卖价，不传仓库布局或任务明细。
function ritualStock({ inventory, needs, mode, items, pricing, conditions }) {
  const rows = [];
  if (!needs.ready) return rows;
  for (const [id, entry] of Object.entries(inventory)) {
    const item = items.get(id);
    if (!item || !Number.isSafeInteger(entry.total) || entry.total < 1 || !ritualValue(item, mode).base) continue;
    const offer = stashOffer(item, mode, pricing);
    const advice = stashAdvice(needs(id),offer);
    if (!advice.canSell || advice.customKeep || advice.craftMaterial || advice.reserved || entry.quantityUncertain) continue;
    const slots = conditions.get(id);
    if (slots?.some(slot => slot.uncertain)) continue;
    const cost = stashEstimate(offer,entry.total,slots).currentPrice;
    if (Number.isSafeInteger(cost) && cost > 0) rows.push({ id, count: Math.min(entry.total,MAX_ITEMS), cost });
  }
  return rows;
}

// 卖出邮件和 items/moving 请求均不能证明玩家买了某件物品。只认跳蚤页顶部三币余额。
function walletFromScreen({ lines, width, height }, names = []) {
  if (!Array.isArray(lines) || !isFleaPage(lines.map(l=>l.text).join(' '))) return null;
  const header = lines.filter(l => l.box?.length === 4 &&
    l.box.every(([x,y])=>x >= width*.42 && y <= height*.16));
  const balances = parseStashBalances({lines:header});
  if (!balances) return null;
  const messages = lines.filter(l => l.confidence >= .86).map(l=>String(l.text).normalize('NFKC').replace(/\s/g,'').toLowerCase());
  const matched = names.filter(name=>messages.some(text=>/已购买报价|已购入|已经购买了报价商品|purchased|bought/.test(text) &&
    text.includes(name.normalize('NFKC').replace(/\s/g,'').toLowerCase())));
  return { ...balances, matched };
}

function compareWallets(before, after) {
  if (before.usd !== after.usd || before.eur !== after.eur) return { error:'外币也有变动，请按整包实付记账' };
  if (before.rub <= after.rub) return { error:'未检测到卢布减少，请在购买后再截一张' };
  return { before:before.rub, after:after.rub, amount:before.rub-after.rub, matched:after.matched || [] };
}

// 只处理玩家主动开始后新建的截图。按截图顺序识别，换页、换模式和新一轮都作废旧回调。
function createReceiptMonitor({ scan, publish, current, now = Date.now }) {
  let active;
  function start(session) {
    active = { ...session, since:now(), queue:Promise.resolve(), pending:0 };
  }
  function valid(job) {
    return job && active === job && now()-job.since < 600000 && current(job);
  }
  function enqueue(shot) {
    const job = active;
    if (!valid(job) || job.pending >= 4 || (shot.fileCreatedAt && shot.fileCreatedAt < job.since)) return;
    job.pending++;
    job.queue = job.queue.then(async () => {
      if (!valid(job)) return;
      const wallet = await scan(shot, job.before ? job.names : []);
      if (!valid(job)) return;
      if (!wallet) return publish(job,{error:'未读到跳蚤余额，请截取含顶部三种货币的完整页面'});
      if (!job.before) {
        job.before = wallet;
        return publish(job,{before:wallet.rub});
      }
      const result = compareWallets(job.before,wallet);
      if (result.amount) active = null;
      publish(job,result);
    }).catch(()=>{ if (valid(job)) publish(job,{error:'读取截图失败，可重新截图或填写实付'}); })
      .finally(()=>{job.pending--;});
    return job.queue;
  }
  return { start, enqueue, stop() { active = null; } };
}

module.exports = { ritualStock, walletFromScreen, compareWallets, createReceiptMonitor };
