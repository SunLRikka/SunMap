const topics = {
  game: ['自动切图和截图定位', '一键检测会查找游戏的日志、截图文件夹和已保存的截图键。找不到时，选择游戏安装目录下的 Logs 和文档里的 Escape from Tarkov/Screenshots。Steam 版日志通常在 build/Logs。', '请录入与游戏相同的截图键，按键后 SunMap 读取截图文件名中的位置和朝向。日志用于切换地图、识别模式和同步任务。按 O 后的截图用于校时，双击 O 还可识别撤离点。'],
  features: ['背包与上交估价', '局内打开背包或搜刮界面，局外打开商人上交窗口。按游戏截图键查看估价，Esc 收起提示。'],
  room: ['房间与共享权限', '粘贴邀请，或填写与你的队友相同的服务器、端口和房间号。邀请不含口令。测试连接只验证服务能否使用，点击加入才会共享数据。口令不同会进入不同房间。换房时点取消可恢复原地址。', '本机开房只需房间号。局域网选择队友能访问的网卡，开房后复制邀请。离开房间不会关闭本机服务，停止服务会让其他成员断开。', '队号可填一位数字、字母或汉字，@ 取昵称首字。留空、重号、旧服务端或关闭任务共享时自动编号。颜色用于位置和标注，纯绿色保留给全队可用的撤离点。预览中的位置是示例，实际位置随截图更新。', '队友可以看到你开启的共享内容。设施只发送等级和材料缺口，不发送仓库清单或截图。队友可以保留离线记录，在线关闭设施共享会撤回。', '队长管理报点和顺路，离房时自动移交。队长开启位置和任务共享后可共享路线，队员可暂停跟随。队友筛选只列出共享了任务的人。最近保存的 48 个报点可同步给房间成员。', '允许队长调整任务时，队长可以查看子目标，修改参与、暂停和跳过状态。经本机签名验证的林瞳阳担任队长时还可勾选或撤销子目标完成。关闭后所有队长都不能代改。'],
};

export function mountHandbook(dialog, openAbout) {
  const root = document.getElementById('handbook-topics');
  const build = (key, [heading, ...notes]) => {
    const item=document.createElement('details');
    item.id='manual-'+key;
    const summary=document.createElement('summary');
    summary.textContent=heading;
    item.append(summary);
    for (const note of notes) {
      const p=document.createElement('p');
      p.textContent=note;
      item.append(p);
    }
    root.append(item);
  };
  for (const [key, content] of Object.entries(topics)) build(key, content);
  // 只有静态帮助可以收进手册。动态反馈、风险说明与操作按钮留在原处。
  for (const card of dialog.querySelectorAll('.settings-card:not(.room-card,.settings-danger)')) {
    const groups=new Map();
    for (const hint of card.querySelectorAll('.hint:not([id],[role],[hidden],.warn,.bad,.ok)')) {
      if (hint.childElementCount || hint.attributes.length!==1 || hint.closest('[id^="sp-"],#display-preview,.settings-guide') ||
          hint.textContent.length < 18 || /删除|不可恢复|不可撤|隐私|上传|风险|覆盖|泄露/.test(hint.textContent)) continue;
      const prev=hint.previousElementSibling;
      if (!prev || !prev.matches('label.row, .row, .hint, summary')) continue;
      const group=groups.get(prev) || {anchor:prev, notes:[]};
      group.notes.push(hint.textContent.trim());
      groups.set(hint,group);
    }
    for (const group of new Set(groups.values())) {
      const {anchor,notes}=group;
      const key='help-'+root.childElementCount;
      const title=card.querySelector('h3')?.textContent.replace(/[▶▼]/g,'').trim();
      const label=Array.from(anchor.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ');
      const heading=[title,label].filter(Boolean).join(' · ');
      build(key,[heading,...notes]);
      const b=document.createElement('button');
      b.type='button';
      b.className='settings-help';
      b.dataset.handbook=key;
      b.textContent='?';
      b.title=notes[0].split(/[。；]/)[0].slice(0,42);
      b.setAttribute('aria-label','查看说明 '+heading);
      const wrap=document.createElement('div');
      wrap.className='setting-with-help';
      if (anchor.matches('summary')) anchor.append(b);
      else { anchor.before(wrap); wrap.append(anchor,b); }
      for (const [node,v] of groups) if (v===group) node.hidden=true;
    }
  }
  dialog.addEventListener('click',event=>{
    const target=event.target.closest('[data-handbook]');
    if (!target) return;
    event.preventDefault();
    const item=document.getElementById('manual-'+target.dataset.handbook);
    if (!item) return;
    openAbout();
    root.parentElement.open=true;
    for (const other of root.children) other.open=other===item;
    item.firstElementChild.focus({preventScroll:true});
    item.scrollIntoView({block:'start'});
  });
  const images=['book','wave','photo','peek','checklist','relief'];
  const pick = () => {
    const pool=images.slice();
    for (const key of ['one','two']) {
      const [name]=pool.splice(Math.floor(Math.random()*pool.length),1);
      dialog.style.setProperty('--guide-'+key,'url("../mascots/'+name+'.png")');
    }
  };
  dialog.addEventListener('toggle',event=>{ if (event.newState==='open') pick(); });
  pick();
}
