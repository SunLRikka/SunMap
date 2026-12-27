'use strict';

// 只收录英文 Wiki 地图信息框中的人数和时长。分时、分等级的数据单独列出，不覆盖倒计时。
const fs = require('node:fs');
const path = require('node:path');
const cache = process.argv.find(arg => arg.startsWith('--cache='))?.slice(8);
const source = 'https://escapefromtarkov.fandom.com';
const output = path.resolve(__dirname, '../data/wiki-map-facts.json');

async function collect() {
  const facts = {};
  for (const { detail: d } of require('../data/maps-dump.json').maps) {
    if (d.id.startsWith('halloween-')) continue;
    const title = new URL(d.wiki).pathname.split('/').pop();
    if (!/^[A-Za-z_]+$/.test(title)) throw Error(d.key);
    const url = new URL('/api.php', source);
    url.search = new URLSearchParams({ action: 'parse', format: 'json', prop: 'wikitext|revid', page: title, redirects: 1 });
    const page = cache ? JSON.parse(fs.readFileSync(path.join(cache, 'en-' + title + '.json'))) :
      (await fetch(url, { signal: AbortSignal.timeout(25000), headers: {
        'User-Agent': 'SunMap (+https://github.com/SunLRikka/SunMap; open-source offline companion)',
      } }).then(r => r.json())).parse;
    if (page?.title !== title.replaceAll('_', ' ') || !page.revid) throw Error('页面不匹配 ' + title);
    function field(key) {
      const line = page.wikitext['*'].split('\n').find(s => s.startsWith('|' + key + ' '));
      const value = line.split('=').at(-1).trim().replace(/\s*<br\s*\/?>/gi, ' / ')
        .replace('Day: ', '白天 ').replace('Night: ', '夜间 ').replaceAll(' minutes', ' 分钟')
        .replace('Level <21: ', '21 级以下 ').replace('Level 21+: ', '21 级起 ').replace(' (only from own group)', '（仅本队）');
      if (!/^[0-9\u4e00-\u9fff（） /-]+$/.test(value)) throw Error('信息框待核实 ' + title);
      return value;
    }
    facts[d.id] = { source: d.wiki, revision: page.revid, players: field('players'), duration: field('duration') };
  }
  fs.writeFileSync(output, JSON.stringify(facts, null, 2) + '\n');
  console.log('英文 Wiki 地图信息框', Object.keys(facts).length);
}
collect().catch(error => { console.error(error.message); process.exitCode = 1; });
