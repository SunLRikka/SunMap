'use strict';

const path = require('node:path');
const fs = require('node:fs');

// SPT 的 ExitName 与底图 ID 分属两套数据，只在离线生成时按已核实的名称对照。
const names = {
  Sandbox_VExit:'警方封锁线（载具撤离点）', Gate_o:'庭院大门', EXFIL_Train:'装甲列车',
  E9_sniper:'Klimov 大街（信号弹）', E7_car:'Primorsky大道出租车载具撤离点',
  'South V-Ex':'大桥载具撤离点', ex_customs_pmc_auto:'宿舍载具撤离点',
  ex_interchange_pmc_auto:'发电站载具撤离点', 'V-Ex_light':'通往军事基地的载具撤离点',
  'Shorl_V-Ex':'通往北方的路（载具撤离点）', Alpinist:'峭壁斜坡', ex_customs_pmc_flare:'铁路通道（信号弹）',
};

function buildQuestExitTargets(templates, tasks, maps) {
  const index = {};
  for (const task of tasks) {
    const conditions = templates[task.id]?.conditions?.AvailableForFinish || [];
    for (const goal of task.objectives || []) {
      if (goal.type !== 'extract' || goal.zones?.length || goal.spots?.length) continue;
      const tests = conditions.find(c => c.id === goal.id)?.counter?.conditions || [];
      for (const test of tests) {
        if (test.conditionType !== 'ExitName') continue;
        const name = names[test.exitName?.trim()];
        if (!name) continue;
        const ids = goal.maps?.length ? goal.maps : task.maps;
        const matches = maps.filter(({detail}) => ids?.includes(detail.id)).flatMap(({detail}) =>
          (detail.extracts || []).filter(e => e.faction !== 'scav' && e.name === name));
        if (!matches.length) throw Error(task.name + ' 未找到撤离点 ' + name);
        index[goal.id] = [...new Set(matches.map(e => e.id))];
      }
    }
  }
  return index;
}

if (require.main === module) {
  const source = process.argv[2] || path.resolve(__dirname, '../../SPT/SPT_Runtime/SPT_Data/database/templates/quests.json');
  const targets = buildQuestExitTargets(JSON.parse(fs.readFileSync(source,'utf8')),
    require('../data/quests-dump.json').tasks, require('../data/maps-dump.json').maps);
  if (!Object.keys(targets).length) throw Error('没有可匹配的指定撤离点');
  fs.writeFileSync(path.join(__dirname, '../renderer/common/quest-exit-targets.js'),
    '// 由 tools/build-quest-exit-targets.js 生成。\nexport const questExitTargets = ' + JSON.stringify(targets,null,2) + ';\n');
  console.log('已核对指定出口的目标数', Object.keys(targets).length);
}
module.exports = { buildQuestExitTargets };
