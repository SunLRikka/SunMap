'use strict';

// 仅放行关于页声明中的指定上游链接，保留对下载、赞助、设置等其余入口的检查。
function checkBrand(entry, text) {
  if (entry === 'renderer/map.html') {
    const origin = '<p id="about-origin">基于 <a href="https://github.com/Watermiao1/Aquamap">淼图（Aquamap）</a>';
    const about = text.match(/<dialog id="about-dialog">[\s\S]*?<\/dialog>/)?.[0];
    if (!about?.includes(origin)) return false;
    text = text.replace(origin, '').replace(/<ul class="about-feats" id="third-party-sources">[\s\S]*?<\/ul>/, '');
  }
  return !/淼图|Aqua ?Map|原项目地址|二次开发|1048014387|ifdian|Water_?miao|NepPure/i.test(text);
}

module.exports = { checkBrand };
