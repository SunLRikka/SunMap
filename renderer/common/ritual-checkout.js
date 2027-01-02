// 采购单只属于当前配方。报价和仓库物品不记为实付，整包按实际购入件数分摊。
export function createRitualCheckout({api,make,button,money,purchaseSummary}) {
  const purchases = new Map();
  const receiptError = error => String(error?.message || '读取截图失败，可重试或填写实付')
    .replace(/^Error invoking remote method ['"]ritual:receipt['"]:\s*(?:Error:\s*)?/, '');
  let key, token, timer, first, watching = false, opened = false, receipt = {}, message = '', update;
  function leave() {
    clearTimeout(timer);
    if (watching) void api.ritualReceipt({action:'stop'}).catch(()=>{});
    if (watching) message = '已停止读取新截图';
    watching = false;
    token = null;
  }
  function reset() {
    leave();
    purchases.clear();
    first = null;
    receipt = {};
    message = '';
  }
  api.onRitualWallet?.(result=>{
    if (!watching || token!==result.token) return;
    if (result.error) message = result.error;
    else {
      receipt = { ...result };
      message = '';
      if (result.amount) { watching=false; leave(); }
    }
    update?.();
  });
  function draw(parent,plan,mode) {
    const budget = purchaseSummary(plan);
    const next = JSON.stringify([mode,budget.rows.map(r=>[r.id,r.count]).sort()]);
    if (next!==key) { reset(); key=next; }
    if (!budget.rows.length || plan.items.some(row=>row.incompatible)) return;
    const ids = budget.rows.map(r=>r.id);
    const wrap = make('details','','ritual-checkout');
    const summary = make('summary');
    const toolbar = make('div','','ritual-toolbar');
    const text = make('p','','ritual-result');
    text.setAttribute('role','status');
    const inputs = [];
    const before = make('input'), after = make('input');
    for (const [box,label] of [[before,'购买前余额'],[after,'购买后余额']]) {
      box.type='text';
      box.inputMode='numeric';
      box.placeholder=label;
      box.setAttribute('aria-label',label);
      box.addEventListener('input',()=>{
        leave();
        first=null;
        const a=number(before), b=number(after);
        receipt = {before:a,after:b,amount:a>b && b!=null ? a-b : null};
        message = a!=null && b!=null && !receipt.amount ? '未检测到卢布减少' : '';
        update();
      });
    }
    function number(box) {
      const value=String(box.value??'').trim().replace(/[ ,，₽]/g,'');
      return /^\d{1,10}$/.test(value) ? Number(value) : null;
    }
    function watch() {
      if (watching) { leave(); update(); return; }
      token=crypto.randomUUID();
      const current=token;
      watching=true;
      receipt={};
      message='';
      timer=setTimeout(()=>{
        if (token!==current) return;
        leave(); message='截图等待已结束，可重新开始'; update();
      },600000);
      update();
      api.ritualReceipt({action:'watch',mode,token,ids}).catch(error=>{
        if (current!==token) return;
        leave(); message=receiptError(error); update();
      });
    }
    async function pick() {
      if (watching) leave();
      const current=token=crypto.randomUUID();
      try {
        const value=await api.ritualReceipt({action:'import',mode,token,ids,after:!!first});
        if (current!==token || value.canceled) return;
        if (!first) {
          first=value;
          receipt={before:value.rub};
          message='请选择购买后截图';
        } else if (first.usd!==value.usd || first.eur!==value.eur || first.rub<=value.rub) {
          message='余额不符合单次卢布采购，请核对截图顺序和外币余额';
        } else {
          receipt={before:first.rub,after:value.rub,amount:first.rub-value.rub,matched:value.matched};
          message='';
          first=null;
        }
      } catch (error) { if (current===token) message=receiptError(error); }
      finally { if (current===token) update(); }
    }
    const start=button('截图记账',()=>{first=null;watch();},'ritual-watch');
    const browse=button('导入购买前截图',pick);
    const confirm=button('仅本单，确认实付',()=>{
      if (receipt.amount) receipt.confirmed=true;
      update();
    });
    const clear=button('清空本单',()=>{
      reset();
      for (const {qty,amount} of inputs) qty.value=amount.value='';
      update();
    });
    toolbar.append(start,browse,before,make('span','→'),after,confirm,clear);
    const hint=make('p','买前、买完各截一次跳蚤市场，保留右上角余额。期间只买本单物品。也可直接填余额或逐项记账。','ritual-tip');
    const rows=make('div','','ritual-orders');
    for (const row of purchaseSummary(plan,purchases).rows) {
      const line=make('div','','ritual-order');
      const qty=make('input'), amount=make('input');
      const extra=make('span');
      for (const [box,label,value] of [[qty,'实买件数',row.qty],[amount,'实付总额 ₽',row.paid]]) {
        box.type='text';
        box.inputMode='numeric';
        box.placeholder=label;
        box.value=value || '';
        box.setAttribute('aria-label',row.name+' '+label);
        box.addEventListener('input',()=>{
          purchases.set(row.id,{qty:number(qty),amount:number(amount)});
          update();
        });
      }
      inputs.push({qty,amount,extra});
      line.append(make('strong',row.name+' × '+row.count),qty,amount,extra);
      rows.append(line);
    }
    update=()=>{
      const bill=purchaseSummary(plan,purchases);
      const complete=!bill.missing;
      start.textContent=watching?'停止截图记账':'截图记账';
      browse.textContent=first?'导入购买后截图':'导入购买前截图';
      if (document.activeElement!==before) before.value=receipt.before??'';
      if (document.activeElement!==after) after.value=receipt.after??'';
      const difference=receipt.amount;
      const mismatch=complete && difference && bill.paid!==difference;
      confirm.hidden=!difference || complete || !!receipt.confirmed;
      const label=complete ? '本次实付 '+money(bill.paid) : receipt.confirmed ? '本次实付 '+money(difference) : bill.paid ? '已记录 '+money(bill.paid) : '';
      const balance=difference ? '余额减少 '+money(difference) : '';
      const result=[label,((!complete && !receipt.confirmed)||mismatch) && balance,
        bill.extra ? '本轮分摊 '+money(bill.used)+' · 多买 '+bill.extra+' 件' : ''].filter(Boolean);
      summary.textContent=['本次采购',...result].join('　·　');
      text.textContent=message || (watching ? receipt.before==null ? '等待购买前截图 · 10 分钟内有效' : '已读到购买前余额，买完后再截一张' :
        mismatch ? '余额差和实付不一致，请核对' : receipt.matched?.length ? '识别到购买提示　'+receipt.matched.join('、') :
        difference && !complete && !receipt.confirmed ? '请核对这段时间是否只购买了本单物品' : '');
      bill.rows.forEach((row,i)=>{
        const {qty,amount,extra}=inputs[i];
        extra.textContent=row.extra ? '多买 '+row.extra+' 件' : row.qty ? (row.qty===row.count?'已买齐':'还差 '+(row.count-row.qty)+' 件') :
          qty.value||amount.value ? '请填有效件数与总额' : '整包填总件数和总价';
      });
    };
    update();
    wrap.open=opened;
    wrap.ontoggle=()=>{if(wrap.isConnected) opened=wrap.open;};
    wrap.append(summary,hint,toolbar,text,rows);
    parent.append(wrap);
  }
  return { draw, leave };
}
