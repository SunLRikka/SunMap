'use strict';

// 用上季相对手册价的溢价和两季配方消耗变化，估计本季相对上季的价格倍数。
// 四组交叉拟合，预测本品时整组挂价都不参加训练。只在建模时拟合一次，不随鼠标查询重算。
function seasonalIndex(rows) {
  const folds = 4;
  const byId = new Map();
  for (const r of rows.values()) {
    if (!r.old || !Number.isFinite(r.premium) || !Number.isFinite(r.growth)) continue;
    const group = parseInt(r.id.slice(-2),16) % folds;
    if (!Number.isInteger(group)) continue;
    const logBase = Math.log(r.old) - r.premium;
    const x = [1, r.premium, logBase - 10, r.growth, Math.log1p(r.trade), Math.log1p(r.craft),
      Math.log1p(r.supply), Number(r.buy), Math.log1p(r.direct + r.facilities), Math.log1p(r.indirect || 0),r.supplyRank ?? 0];
    const y = r.reference ? Math.log(r.reference / r.old) : null;
    byId.set(r.id, { x,y,group,category:r.item?.cat });
  }
  const coefficients = Array.from({length:folds}, (_,g) =>
    fit([...byId.values()].filter(row=>row.group !== g && Number.isFinite(row.y))));
  return row => {
    const item = byId.get(row.id);
    const model = item && coefficients[item.group];
    if (!model) return null;
    const offset = model.categories.get(item.category) || 0;
    const amount = Math.round(row.old * Math.exp(dot(item.x,model.beta) + offset));
    return Number.isSafeInteger(amount) && amount > 0 ? { amount, low:model.low, high:model.high } : null;
  };
}

function dot(x,y) { return x.reduce((s,v,i) => s+v*y[i],0); }

// 对数空间的稳健岭回归，离群挂单对拟合的影响递减。小样本不做跨品类推断。
function fit(samples) {
  if (samples.length < 200) return null;
  const n = samples[0].x.length;
  let beta = Array(n).fill(0);
  for (let step=0;step<4;step++) {
    const matrix = Array.from({length:n},(_,i)=>{
      const row = new Float64Array(n+1);
      row[i] = i ? 1 : 0;
      return row;
    });
    for (const {x,y} of samples) {
      const weight = Math.min(1,Math.log(1.5) / Math.abs(y-dot(x,beta)));
      for (let i=0;i<n;i++) {
        for (let j=0;j<n;j++) matrix[i][j] += weight*x[i]*x[j];
        matrix[i][n] += weight*x[i]*y;
      }
    }
    for (let i=0;i<n;i++) {
      const pivot = matrix[i][i];
      if (!(pivot > 1e-9)) return null;
      for (let j=i;j<=n;j++) matrix[i][j] /= pivot;
      for (let k=0;k<n;k++) if (k!==i) {
        const scale = matrix[k][i];
        for (let j=i;j<=n;j++) matrix[k][j] -= scale*matrix[i][j];
      }
    }
    beta = matrix.map(line=>line[n]);
  }
  // 稀有钥匙、藏品与普通配件的跨季变化幅度不同。类别残差只在训练组内估计，
  // 小类别向全局收缩，不能让一两笔高价挂单把整类抬高。
  const groups = new Map(), categories = new Map();
  for (const {category,x,y} of samples) {
    if (!category) continue;
    if (!groups.has(category)) groups.set(category,[]);
    groups.get(category).push(y-dot(x,beta));
  }
  for (const [id,values] of groups) {
    const n = values.length;
    if (n < 5) continue;
    values.sort((a,b)=>a-b);
    const median = (values[(n-1)>>1]+values[n>>1])/2;
    categories.set(id,median*n/(n+10));
  }
  const residuals = samples.map(({x,y,category})=>y-dot(x,beta)-(categories.get(category)||0)).sort((a,b)=>a-b);
  const ratio = q => Math.exp(residuals[Math.floor((residuals.length-1)*q)]);
  return { beta, categories, low:Math.min(1,ratio(.25)), high:Math.max(1,ratio(.75)) };
}

module.exports = {seasonalIndex};
