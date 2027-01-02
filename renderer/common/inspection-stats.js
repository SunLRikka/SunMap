import { cures, effects, getItemEffects } from './item-effects.js';

let index;
export async function inspectionStats(id) {
  index ||= fetch('app://data/inspection-stats.json').then(r=>r.json()).catch(()=>{ index=null; return {}; });
  const [catalog, usage]=await Promise.all([index,getItemEffects(id)]);
  return {...catalog[id],...usage};
}
const statLabels = {
  uses:'使用次数',units:'容量',magazine:'弹匣容量',hitpoints:'总治疗量',maxHealPerUse:'单次治疗上限',
  hpCostLightBleeding:'轻度出血消耗',hpCostHeavyBleeding:'重度出血消耗',minLimbHealth:'修复后最低生命值',maxLimbHealth:'修复后最高生命值',
  ergonomics:'人机工效',recoilVertical:'垂直后坐力',recoilHorizontal:'水平后坐力',fireRate:'射速',sightingRange:'瞄准距离',
  effectiveDistance:'有效射程',maxDurability:'最大耐久',fuse:'引信时间',minExplosionDistance:'最小爆炸距离',
  maxExplosionDistance:'最大爆炸距离',fragments:'破片数',contusionRadius:'震荡半径',recoilModifier:'后坐力修正',accuracyModifier:'精度修正',
  slashDamage:'劈砍伤害',stabDamage:'刺击伤害',hitRadius:'攻击范围',speedPenalty:'移动速度',turnPenalty:'转向速度',
  ergoPenalty:'人机工效修正',class:'防弹等级',durability:'耐久',blindnessProtection:'防闪光',
  initialSpeed:'初速',penetrationPower:'穿透力',damage:'伤害',armorDamage:'护甲伤害',stackMaxSize:'堆叠上限',
  projectileCount:'弹丸数',bulletMassGrams:'弹头质量',fragmentationChance:'破碎概率',ricochetChance:'跳弹概率',
  lightBleedModifier:'轻度出血修正',heavyBleedModifier:'重度出血修正',loadModifier:'装填修正',ammoCheckModifier:'检查弹量修正',moa:'精度'
};
const unit = {fireRate:' 发/分',sightingRange:' m',effectiveDistance:' m',fuse:' 秒',initialSpeed:' m/s',
  minExplosionDistance:' m',maxExplosionDistance:' m',contusionRadius:' m',hitRadius:' m',bulletMassGrams:' g',moa:' MOA',armorDamage:'%'};
const pct=new Set(['speedPenalty','turnPenalty','ergoPenalty','blindnessProtection','fragmentationChance','ricochetChance','lightBleedModifier','heavyBleedModifier','minLimbHealth','maxLimbHealth']);
const num=n=>Number(n.toFixed(3));
const signed=n=>(n>0?'+':'')+num(n);
export function statPairs(p) {
  const out=[];
  const add=(name,value,kind='')=>out.push([name,String(value),kind]);
  if (p.dropLimit>=0) add('战局中丢弃限制',p.dropLimit ? '最多 '+p.dropLimit+' 件':'无法丢弃','restricted');
  if (p.useTime) add('使用时间',p.useTime+' 秒');
  for (const [key,v] of [['水分',p.hydration??p.hydrationImpact],['能量',p.energy??p.energyImpact]]) {
    if (v) add(key,signed(v),v>0?'positive':'negative');
  }
  for (const cure of p.cures||[]) {
    const time=p.timing?.[cure] || (cure==='Pain'?p.painkillerDuration:0);
    const label=({Pain:'疼痛',Contusion:'脑震荡'})[cure] || cures[cure];
    if (label) add('移除'+label,time?'持续 '+time+' 秒':'✓');
  }
  for (const e of p.stimEffects||[]) {
    const label=({HealthRate:'生命恢复',HandsTremor:'双手颤栗',QuantumTunnelling:'管视效应'})[e.type] ||
      effects[e.skill || e.type];
    if (!label) continue;
    const timing=[e.delay>0 && '延迟 '+e.delay+' 秒',e.duration && '持续 '+e.duration+' 秒',
      e.chance<1 && num(e.chance*100)+'% 概率'].filter(Boolean).join(' / ');
    const val=e.value ? signed(e.value*(e.percent?100:1))+(e.percent?'%':'')+(e.type.endsWith('Rate')?'/秒':'') : '';
    add(e.type==='Skill'?'技能「'+label+'」':label,[timing,val].filter(Boolean).join('  '),e.value>0?'positive':e.value<0?'negative':'');
  }
  if (p.caliber) add('口径',p.caliber.replace(/^Caliber/,'').replace(/x/g,'×'));
  for (const [k,name] of Object.entries(statLabels)) {
    const v=p[k];
    if (!Number.isFinite(v) || ((k==='units'||k==='projectileCount')&&v===1)) continue;
    add(name,pct.has(k)?num(v*100)+'%':num(v)+(unit[k]||''));
  }
  return out;
}
export function appendStats(root,pairs) {
  for(const [key,value,kind] of pairs) {
    const row=document.createElement('div'),name=document.createElement('span'),data=document.createElement('strong');
    row.className='inspection-stat'+(kind?' '+kind:'');
    name.textContent=key;
    if (value?.nodeType) data.append(value);
    else data.textContent=value;
    row.append(name,data);
    root.append(row);
  }
}
