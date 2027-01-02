'use strict';

// 记录一次可重复核对的快照，避免上游移动或同名标签改变已经公布的沿革。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const upstream = '5daa63d9';
const release = 'v4.0.2';
const repo = 'https://github.com/SunLRikka/SunMap';
const aqua = 'https://github.com/Watermiao1/Aquamap';
const milestones = [
  ['e12f1e33', 'renderer/common/route-planner.js', '按本图任务目标规划顺路路线，加入背包单格估值'],
  ['f8804748', 'ocr-helper/onnx/OcrEngine.cs', '将文字识别引擎切换到 ONNX Runtime'],
  ['d73c5268', 'src/profile-migration.js', '更名为林瞳阳地图，支持迁移旧版存档'],
  ['01f7809d', 'renderer/common/tutorials.js', '增加分节教程、混合截图核对和跨筛选任务搜索'],
  ['90e6efb2', 'renderer/common/field-review.js', '加入战局回顾，统一队员选择入口'],
  ['da7f5b83', 'renderer/common/field-review.js', '支持独立查看战局回顾，统计撤离与阵亡'],
  ['472a1e2d', 'src/squad-needs.js', '共享藏身处等级，在背包估值中提示队友需求'],
  ['0eb1c82e', 'renderer/common/route-planner.js', '指定下一站，队员可与队长共享个人路线'],
];
const resolve = ref => git('rev-parse', '--verify', ref + '^{commit}');
const link = (url, hash) => `[\`${hash.slice(0, 8)}\`](${url}/commit/${hash})`;
const tags = (...args) => git('tag', '--sort=version:refname', '--merged', release, '--no-merged', upstream, ...args)
  .split(/\r?\n/).filter(t => /^v\d+\.\d+\.\d+$/.test(t));

function renderHistory() {
  const base = git('merge-base', upstream, release);
  const version = JSON.parse(git('show', base + ':package.json')).version;
  const delta = git('diff', '--name-only', base, upstream);
  if (delta !== 'README.md') throw new Error('上游快照差异已变，请复核共同起点说明');
  const count = git('rev-list', '--count', '--no-merges', upstream + '..' + release);
  const rows = milestones.map(([ref, file, description]) => {
    const id = resolve(ref);
    const [tag] = tags('--contains', id);
    if (!tag || git('diff', '--name-only', id + '^', id, '--', file) !== file) {
      throw new Error('无法核对里程碑 ' + ref + ' ' + file);
    }
    return `| [${tag}](${repo}/tree/${tag}) | ${description} | ${link(repo, id)} |`;
  });
  return [
    '<!-- history:start -->',
    `两边最近的共同提交是 ${link(aqua, base)}，其中 [package.json](${aqua}/blob/${base}/package.json) 标注版本 ${version}。两个仓库有重名的版本标签，核对时以提交为准。`,
    '',
    `本次对照淼图 ${link(aqua, resolve(upstream))} 和 SunMap [${release}](${repo}/tree/${resolve(release)})。淼图快照相对共同起点只修改了 README。SunMap 分支有 **${count} 条非合并提交**和 **${tags().length} 个客户端版本标签**。[在 GitHub 查看差异](${repo}/compare/${base}...${resolve(release)})`,
    '',
    '| SunMap 版本 | 部分开发记录 | 查看提交 |',
    '| --- | --- | --- |',
    ...rows, '<!-- history:end -->',
  ].join('\n');
}

function updateHistory(original, render = renderHistory) {
  const section = /<!-- history:start -->[\s\S]*?<!-- history:end -->/g;
  if (original.match(section)?.length !== 1 || original.match(/<!-- history:(?:start|end) -->/g)?.length !== 2) {
    throw new Error('需要唯一的沿革区段');
  }
  return original.replace(section, render);
}

if (require.main === module) {
  const file = path.join(root, 'docs/project-history.md');
  const original = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const result = updateHistory(original);
  if (process.argv[2] === '--write') fs.writeFileSync(file, result);
  else if (original !== result) throw new Error('沿革未通过复核，请检查标签和提交后运行 --write');
  console.log('已核对项目沿革与 ' + milestones.length + ' 条开发记录');
}

module.exports = { updateHistory };
