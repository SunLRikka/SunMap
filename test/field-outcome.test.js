'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readOutcome } = require('../src/field-outcome');

const exits = [
  { id:'outskirts', name:'郊区', nameEn:'Outskirts' },
  { id:'un', name:'UN 检查站', aliases:['联合国检查站'] },
  { name:'3号门', nameEn:'Gate 3' },
];
const unknown = { status:null, exitName:'' };

test('本人结算需要标题与明确结果，支持中英文合行、分行、全角符号', () => {
  for (const [status, lines] of [
    ['survived', ['战局已结束\r\n状态：幸 存', '战局结算：成功撤离', 'RAID ENDED\nSurvived!']],
    ['runthrough', ['战局结束！\n匆匆逃离', 'Raid ended - Run Through', 'RAID RESULTS\nRUN-THROUGH']],
    ['death', ['本次战局结束\n在行动中阵亡', '战局结束：死亡', 'RAID ENDED\nKilled in Action (KIA)', 'Raid ended\nKIA']],
    ['mia', ['战局结束\n在行动中失踪', 'Raid Ended\nMissing in Action', 'RAID ENDED\nStatus: MIA']],
  ]) {
    for (const text of lines) assert.deepEqual(readOutcome(text + '\n郊区', exits), {
      status, exitName:['survived','runthrough'].includes(status) ? '郊区' : '',
    }, text);
  }
});

test('任务说明、个人档案、击杀叙述、孤立结果与相互冲突的结果均待核对', () => {
  for (const text of [
    null, {}, '', '战局结束', '已定位撤离点\n郊区', '阵亡\n郊区', 'SURVIVED', '战局统计\n死亡\n12',
    '战局结束后可领取奖励\n幸存', '战局结算\n以幸存状态撤离', '战局结束\n击杀目标：阵亡',
    'Raid ended\nKilled by a Scav', '战局结束\n幸存\n阵亡\n郊区', 'RAID ENDED\nMIA\nKIA',
  ]) assert.deepEqual(readOutcome(text, exits), unknown, String(text));
});

test('倒计时仅提示已知出口，数字为零或同时出现结算文字也不判定成功', () => {
  for (const [text, name] of [
    ['撤离点03郊区\n0:00:03\n撤离倒计时 3.5', '郊区'],
    ['撤离点03UN检查站\n0:00:04\n公撤离倒计时4.7', 'UN 检查站'],
    ['停留在撤离点内\n退出04\n铁路撤离点\n0:00:01\n已定位撤离点', '铁路撤离点'],
    ['撤离点02 Primorsky大道载具撤离点\n撤离倒计时 32.8', 'Primorsky大道出租车载具撤离点'],
    ['EXFIL 01 Outskirts\nExtraction in 0.0', '郊区'],
    ['战局结束\n幸存\n郊区\n撤离倒计时\n0', '郊区'],
  ]) assert.deepEqual(readOutcome(text, [...exits, { name:'铁路撤离点' }, { name:'Primorsky大道出租车载具撤离点' }]),
    { status:null, exitName:name }, text);
});

test('只用当前地图和阵营传入的出口表，别名还原为原名，编号不能局部命中', () => {
  for (const [label, name] of [
    ['撤离点：联合国检查站', 'UN 检查站'], ['Extracted at: Gate 3', '3号门'],
    ['EXFIL 03 OUTSKIRTS', '郊区'], ['撤离点：13号门', ''], ['Gate 13', ''], ['铁路撤离点', ''],
    ['郊区\nUN检查站', ''], ['郊区 不可撤离', ''], ['郊区 ??:??:??', ''],
  ]) assert.deepEqual(readOutcome('战局结束\n幸存\n' + label, exits), { status:'survived', exitName:name }, label);
  assert.deepEqual(readOutcome('战局结束\n幸存\n郊区', null), { status:'survived', exitName:'' });
  assert.deepEqual(readOutcome('正在撤离：旧站', [{name:'甲',aliases:['旧站']},{name:'乙',aliases:['旧站']}]), unknown);
});

test('出口列表即使只命中一行，也不据此推断正在使用的出口', () => {
  for (const text of [
    '查看撤离点\n郊区', '撤离点列表：\n郊区', 'EXTRACTION POINTS\nEXFIL 03 Outskirts',
    '撤离点01郊区\n撤离点02未知', 'EXFIL 01 Outskirts\nEXFIL 02',
  ]) assert.deepEqual(readOutcome('撤离倒计时 1.6\n' + text, exits), unknown, text);
});
