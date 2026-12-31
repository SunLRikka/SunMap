'use strict';
// 只读取安装包的公开静态目录。物品 ID 以当前快照为准，避免混入废弃模板和个人档案。
// 单独更新物品说明和任务道具可用 node tools/export-item-labels.js [SPT数据库] --catalog-only
// --upstream=目录 可指定已有的 regular-items.json 和 regular-items_zh.json 缓存，全程离线。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const db = path.resolve(args.find(a => !a.startsWith('--')) || path.join(root, '../SPT/SPT_Runtime/SPT_Data/database'));
const read = file => JSON.parse(fs.readFileSync(path.join(db, file), 'utf8'));
const { items } = require('../data/economy-dump.json');
const out = path.join(root, 'data/item-labels');
fs.mkdirSync(out, { recursive: true });
const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value) + '\n');
const ch = read('locales/global/ch.json');
const byItem = lookup => Object.fromEntries(items.map(item => [item.id,lookup(item)]).filter(([,v]) => v));

// 任务快照另外供地图读取，保留原有 ID、译名、链接和离线图。只有数据维护时才读本机 SPT。
const taskFile = path.join(root, 'data/task-items.json');
const taskData = JSON.parse(fs.readFileSync(taskFile, 'utf8'));
const templates = read('templates/items.json');
const en = read('locales/global/en.json');
for (const [id, item] of Object.entries(taskData.items)) {
  const props = templates[id]?._props;
  if (!props || !ch[id+' Description']?.trim()) continue;
  Object.assign(item, { short:ch[id+' ShortName'], nameEn:en[id+' Name'], shortEn:en[id+' ShortName'],
    description:ch[id+' Description'].trim(), w:props.Width, h:props.Height, weight:props.Weight, bg:props.BackgroundColor });
}
taskData.detailsSource = 'SPT templates/items.json, locales/global/{ch,en}.json';
fs.writeFileSync(taskFile, JSON.stringify(taskData, null, 2) + '\n');

// SPT 尚未收录的新物品使用抓价时已缓存的中文翻译。预设必须按上游 baseItem 关联，不能猜同名武器。
const upstream = args.find(a => a.startsWith('--upstream='))?.slice('--upstream='.length) || path.join(root, 'build/upstream');
const cache = name => {
  const file = path.join(upstream, 'regular-' + name + '.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).data : {};
};
const raw = cache('items').items || {};
const translations = cache('items_zh');
const descFile = path.join(out, 'description.json');
const previous = fs.existsSync(descFile) ? JSON.parse(fs.readFileSync(descFile, 'utf8')) : {};
const description = id => ch[id+' Description']?.trim() || translations[id+' Description']?.trim();
const desc = byItem(({id, name, types}) => {
  const own = description(id);
  if (own && /[\p{Script=Han}]/u.test(own)) return own;
  if (own === 'Its bark is loud, but it has no bite. Also, it will be gone soon.') return '声响很大，却没有杀伤力。它很快就会消失。';
  const base = raw[id]?.properties?.baseItem;
  if (types.includes('preset') && base && description(base)) return '基础物品说明\n' + description(base);
  // 这两批活动箱的中英文 Description 都为空，说明仅摘录名称中的活动、年份和品质。
  const event = /^(Twitch 2024夏季掉宝|LATAM 2025 掉宝活动箱)（([^）]+)）$/.exec(name);
  if (event) return event[1].replace(/箱$/, '') + '奖励，品质为' + event[2] + '。';
  return previous[id] || own;
});
const { buildStoryItems } = require('../renderer/common/story-items');
const stories = buildStoryItems(require('../data/storylines.json'), require('../data/storylines-branches.json'));
for (const id of [...stories.keys(), ...Object.keys(taskData.items)]) {
  if (!desc[id] && description(id)) desc[id] = description(id);
}
write(descFile, desc);
if (args.includes('--catalog-only')) {
  console.log({ descriptions:Object.keys(desc).length, tasks:Object.keys(taskData.items).length });
  return;
}
const globals = read('globals.json').config;
// 从已知名词提取楼名，避免只拿到「东楼」而丢失兵营或疗养院，也不按房间号猜楼。
const places = [
  /[双两三二]层宿舍楼|疗养院[东西]楼|大型红色仓库|集装箱宿舍|拖车停车场|加油站|军事基地检查站|水电站|疗养院|变电站|检查哨站/,
  /兵营[东西南北]楼|东部营房|外围安保人员宿舍|教学楼|后勤与维修中心|地下仓库|地下指挥中心|防空地堡|雷达站|军医院|军用车辆与装备检修中心|空域管理中心/,
  /OLI|KIBA|Goshan|IDEA|EMERCOM|LexOs车行|Concordia|Zmeevsky \d+|Primorsky \d+(?:-\d+)?|Aspect|Chekannaya \d+|Unity Credit/i,
  /城市金融机构|房屋管理处|\d+号儿童综合诊所|第\d+中学|TerraGroup主大楼|不动产管理处|污水处理厂|诊所|海关办公区/,
];
const buildings = byItem(({ id, types, name }) => {
  if (!types.includes('keys')) return;
  const text = (ch[id+' Description'] || '').split(/[，。]|附近|的桥旁边/)[0] + ' ' + name;
  if (/附近|的桥旁边/.test(ch[id+' Description'])) return;
  for (const pattern of places) {
    const match = text.match(pattern);
    if (match) return match[0];
  }
});
write(path.join(out, 'buildings.json'), buildings);
const locales = { ch:'简体中文',en:'English',ru:'Русский',jp:'日本語',kr:'한국어',fr:'Français',ge:'Deutsch',
  es:'Español',it:'Italiano',pl:'Polski',po:'Português',cz:'Čeština',hu:'Magyar',sk:'Slovenčina',ro:'Română',
  th:'ไทย',vi:'Tiếng Việt',tu:'Türkçe','es-mx':'Español (México)',in:'Bahasa Indonesia' };
const languages = {};
for (const [lang, label] of Object.entries(locales)) {
  const dict = read('locales/global/'+lang+'.json');
  const entries = byItem(({id,short,shortEn}) => lang === 'ch' ? short : lang === 'en' ? shortEn : dict[id+' ShortName']?.trim());
  if (Object.keys(entries).length < 1000) continue;
  languages[lang] = label;
  write(path.join(out, lang+'.json'), entries);
}
const skills = Object.fromEntries(Object.keys(globals.SkillsSettings).filter(key => ch[key] && !/^(Bot|WeaponSkill)/.test(key))
  .map(key => [key, ch[key]]));
Object.assign(skills, { TroubleShooting:'故障排除', Lockpicking:'开锁' });
const levels = globals.exp.level.exp_table.map(x => x.exp);
// SkillsSettings 也包含仅有翻译的占位项。初始技能顺序以普通档案为准，阵营取并集。
const profile = read('templates/profiles.json').Standard;
const startingSkills = [...new Set([profile.bear, profile.usec].flatMap(side =>
  side.character.Skills.Common.map(row => row.Id).filter(id => Object.hasOwn(skills, id))))];
const training = Object.fromEntries(Object.entries(ch)
  .filter(([key]) => key.endsWith('LevelingUpDescription'))
  .map(([key, text]) => [startingSkills.find(id => (id + 'LevelingUpDescription').toLowerCase() === key.toLowerCase()), text])
  .filter(([id, text]) => id && text));
fs.writeFileSync(path.join(root,'renderer/common/progress-data.js'), '// 由 tools/export-item-labels.js 从 SPT 静态数据导出。\n' +
  '(() => {\n  const data = '+ JSON.stringify({skills,levels,languages,startingSkills,training},null,2) + ';\n' +
  "  if (typeof module !== 'undefined' && module.exports) module.exports = data;\n  else globalThis.SunMapProgress = data;\n})();\n");
console.log({ descriptions:Object.keys(desc).length, buildings:Object.keys(buildings).length,
  languages:Object.keys(languages).length, skills:Object.keys(skills).length });
