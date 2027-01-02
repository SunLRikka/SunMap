import { itemDescriptions } from './item-descriptions.js';

export const cures = {
  LightBleeding:'轻度出血', HeavyBleeding:'重度出血', Fracture:'骨折', Pain:'疼痛', Contusion:'挫伤',
  LostLimb:'损毁的肢体', Intoxication:'中毒',
};
export const effects = {
  EnergyRate:'能量', HydrationRate:'水分', HealthRate:'生命值', StaminaRate:'耐力',
  HandsTremor:'手部震颤', QuantumTunnelling:'隧道视野', MaxStamina:'最大耐力', Removeallbloodlosses:'止血',
  WeightLimit:'负重上限', DamageModifier:'伤害修正', Antidote:'解毒', BodyTemperature:'体温', Pain:'疼痛',
  Intellect:'智力', Attention:'专注力', StressResistance:'抗压能力', Endurance:'耐力', MagDrills:'弹匣训练',
  Immunity:'免疫力', Strength:'力量', Metabolism:'新陈代谢', Health:'健康', Vitality:'生命力',
  Memory:'记忆力', Perception:'感知', Charisma:'魅力',
};
const signed = n => (n > 0 ? '+' : '') + n;

export function effectLines(props) {
  const rows = [], changes = [];
  const energy = props.energy ?? props.energyImpact, water = props.hydration ?? props.hydrationImpact;
  if (energy) changes.push('能量 ' + signed(energy));
  if (water) changes.push('水分 ' + signed(water));
  if (props.maxHealPerUse) changes.push('每次最多恢复 ' + props.maxHealPerUse + ' 生命值');
  if (props.useTime) changes.push('使用时间 ' + props.useTime + ' 秒');
  if (changes.length) rows.push(changes.join('　'));
  const heal = props.cures?.map(key=>cures[key]).filter(Boolean).join('、');
  if (heal) rows.push('治疗' + heal + (props.painkillerDuration ? '　持续 ' + props.painkillerDuration + ' 秒' : ''));
  for (const e of props.stimEffects || []) {
    const name = effects[e.type === 'Skill' ? e.skill : e.type];
    if (!name) continue;
    const value = e.percent ? signed(Math.round(e.value * 100)) + '%' : signed(e.value);
    const rate = e.type.endsWith('Rate') ? '/秒' : '';
    rows.push([name + (e.value ? ' ' + value + rate : ''), e.delay && e.delay + ' 秒后生效',
      e.duration && '持续 ' + e.duration + ' 秒', e.chance < 1 && Math.round(e.chance*100) + '% 概率'].filter(Boolean).join('　'));
  }
  return rows;
}

let index;
export async function getItemEffects(id) {
  index ||= fetch('app://data/item-effects.json').then(r=>r.json()).catch(()=>{ index=null; return {}; });
  return (await index)[id];
}
export async function showItemEffects(host, id) {
  const props = await getItemEffects(id);
  if (!props || !host.isConnected) return;
  const description = (await itemDescriptions())[id];
  if (!host.isConnected) return;
  for (const text of [description, ...effectLines(props)]) {
    if (!text) continue;
    const line = document.createElement(text === description ? 'p' : 'div');
    line.textContent = text;
    host.append(line);
  }
}
