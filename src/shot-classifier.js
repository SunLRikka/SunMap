'use strict';

const traders = [/俄商|普拉波|帕拉波|prapor/i, /医生|治疗师|therapist/i, /黑商|销赃人|fence/i,
  /滑雪|skier/i, /维和|peacekeeper/i, /机械师|枪匠|mechanic/i, /服装商|拉格曼|ragman/i, /耶格|猎人|jaeger/i];

function classifyShot(text, grid = false) {
  const s = String(text || '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
  // 底部导航同时有交易、角色、藏身处，不能用单个导航词判断当前页。
  if (/主要目标|主线目标|mainobjectives|可选目标/.test(s) && /章节|剧情|chapter|storyline/.test(s)) return 'story';
  // 交易页上方也会有一整排商人头像，先判断商人任务的专有控件。
  if (/显示已完成|显示未解锁/.test(s) && /行动任务|核心任务|准备就绪|进行中/.test(s)) return 'trader';
  if (/商人总览|traderoverview/.test(s) || traders.filter(re => re.test(s)).length >= 3 &&
      /声望|忠诚|信誉|standing|loyalty|商人|traders|[+-]?\d[.,]\d\d/.test(s)) return 'traders';
  // 滚动到底栏右侧后，发电机、工作台等早期设施可能全部在屏外。
  if (/建造条件|升级条件/.test(s) && /圣诞树|太阳能|情报中心|武器架|图书馆|比特币矿/.test(s)) return 'hideout';
  if (/已建成|未建造|已建造|待建造|已建区|builtareas/.test(s) ||
      [/发电机|generator/, /工作台|workbench/, /医疗站|medstation/, /通风|vents/, /卫生间|lavatory/].filter(re => re.test(s)).length >= 2) return 'hideout';
  if (/任务|quests|tasks/.test(s) && /接受任务|交付任务|完成任务|任务奖励|任务详情|acceptquest|finishquest/.test(s)) return 'trader';
  if (/任务列表|进行中的任务|任务名称|activetasks|questlist/.test(s) ||
      /任务|tasks|quests/.test(s) && /地点|进度|location|progress/.test(s)) return 'character';
  if (grid || /仓库|stash/.test(s) && /装备|战术胸挂|口袋|pockets|gear|背包/.test(s)) return 'stash';
  return null;
}

async function routeShots(files, identify, recognize) {
  const groups = new Map(), results = [], skipped = [], skippedGroups = [], unknown = [];
  for (const file of files) {
    let type;
    try { type = await identify(file); } catch { /* 单张坏图不影响同批其他截图。 */ }
    if (!type) { unknown.push(file.name); skipped.push(file.name); continue; }
    if (!groups.has(type)) groups.set(type, []);
    groups.get(type).push(file);
  }
  if (unknown.length) skippedGroups.push({ names: unknown, reason: '未识别出截图类型' });
  for (const [type, batch] of groups) {
    try {
      const result = await recognize(type, batch);
      if (!result || result.ok === false) throw new Error(result?.error || '无结果');
      results.push({ type, names: batch.map(file => file.name), result });
    } catch (error) {
      const names = batch.map(file => file.name);
      skippedGroups.push({ names, reason: error.message });
      skipped.push(names.join('、') + '（' + error.message + '）');
    }
  }
  return { results, skipped, skippedGroups };
}

module.exports = { classifyShot, routeShots };
