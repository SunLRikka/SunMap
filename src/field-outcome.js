'use strict';

const { nameIndex, matchName } = require('./raid-extracts');

// 任务说明、击杀记录、角色统计也会出现「幸存」「阵亡」。需要结算标题和独立的本人结果同时出现。
const resultTitle = /^(?:(?:本次|本场)?战局(?:已?结束|结算|结果)|raid(?:ended|results?))[:!。-]*/i;
const resultLabels = [
  ['survived', /^(?:幸存|幸存撤离|成功撤离|撤离成功|生还|survived)$/i],
  ['runthrough', /^(?:匆匆逃离|匆忙撤离|仓促撤离|快速撤离|匆忙逃离|run[-‐‑–—]?through)$/i],
  ['death', /^(?:(?:在)?(?:战斗|行动)中(?:阵亡|死亡|被击杀)|阵亡|死亡|被击杀|killedinaction|kia)(?:\(kia\))?$/i],
  ['mia', /^(?:(?:在)?(?:战斗|行动)中失踪|失踪|missinginaction|mia)(?:\(mia\))?$/i],
];

function resultStatus(lines) {
  let title = false;
  const found = new Set();
  for (const line of lines) {
    const value = line.replace(resultTitle, '').replace(/^(?:战局状态|撤离状态|结果|状态|raidstatus|status):/i, '')
      .replace(/[!。.]$/, '');
    const match = resultLabels.find(([, pattern]) => pattern.test(value));
    // OCR 有时把标题和结果合为一行。排除「战局结束后…」这类普通说明。
    if (resultTitle.test(line) && (!value || match)) title = true;
    if (match) found.add(match[0]);
  }
  return title && found.size === 1 ? [...found][0] : null;
}

function namedExit(lines, exits) {
  // 与本局撤离点识别共用别名、编号和英文名。不能把 HUD 上整张出口清单中的某一项当作撤离地点。
  if (lines.some(s => /^(?:(?:找到|寻找|查看|前往|定位)撤离点|撤离点列表|(?:findthe|available)?(?:extraction|exfil)points):?$/i.test(s))) return '';
  if (lines.filter(s => /^(?:撤离点?|退出|exfil|exit)#?[0-9ODΩ]\d/i.test(s)).length > 1) return '';
  const names = nameIndex(exits.filter(e => e?.name).map((e, i) => e.id ? e : { ...e, id:'local-' + i }));
  const candidates = new Set();
  for (const line of lines) {
    const value = line.replace(/^(?:撤离点|撤离地点|撤离位置|正在撤离|extractionpoint|exfil|extractedat):/i, '');
    const hit = matchName(value, names);
    if (hit && !hit.status) candidates.add(hit.extract.name);
  }
  return candidates.size === 1 ? [...candidates][0] : '';
}

// 战局结算截图只提供核对建议。由战局回顾确认并单独选取位置后才进入本机统计。
// status 可为 survived / runthrough / death / mia，无法识别时为 null。
// exitName 仅取结算画面或正在撤离提示中的出口名，缺少依据时为空字符串。
function readOutcome(text, exits = []) {
  const lines = typeof text === 'string' ? text.normalize('NFKC').split(/[\r\n]+/)
    .map(line => line.replace(/\s+/g, '')).filter(Boolean) : [];
  // 末帧常常还差一两秒，甚至几十秒。即使倒计时显示 0，也可能在结束前被击杀或离开。
  const counting = lines.some(s => /(?:撤离倒计时|extractionin|exfilin):?(?:\d|$)|^正在撤离(?:$|:)|^(?:停留在撤离点内|stayintheextractionpoint)$/i.test(s));
  const status = counting ? null : resultStatus(lines);
  const suggest = counting || status === 'survived' || status === 'runthrough';
  const exitName = suggest && Array.isArray(exits) ? namedExit(lines, exits) : '';
  return { status, exitName };
}

module.exports = { readOutcome };
