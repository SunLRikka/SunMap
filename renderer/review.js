import { mountFieldReview, attachReviewTasks } from './common/field-review.js';
import { loadMapsWithPass } from './common/pass-documents.js';
import { tasksForMode } from './common/quest-filter.js';
const api = window.api;
let maps, config;
const review = mountFieldReview({ api, standalone:true,
  modeLabel:mode=>mode==='regular'?'PVP':mode.toUpperCase(),
  async loadMapsDump(mode,settings) {
    const [dump,quests] = await (maps ??= Promise.all([loadMapsWithPass(),fetch('app://data/quests-dump.json').then(r=>r.json())])
      .catch(error=>{ maps=null; throw error; }));
    // 同一个基础地图可跨角色缓存。任务和本机门名只属于当前回顾。
    const local={maps:dump.maps.map(({detail})=>({detail:{...detail}}))};
    return attachReviewTasks(local,tasksForMode(quests.tasks,mode,settings));
  }
});
function update(s) {
  config = s.config || config;
  if (config) review.update(config,s.gameMode);
}
update(await api.getState());
api.onState(update);
document.getElementById('btn-field-review').click();
