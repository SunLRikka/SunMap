# 门锁、室内通行与任务点维护

## 数据边界

客户端读取随包快照。维护时使用本地 SPT 对应的游戏构建 `1.3.5.1.48982`。地图底图、门轴和场景开口各有用途，底图偏差不应改变截图定位、联机或量距。

- `scripts/read-lock-rooms.py` 用交互 ID 配对场景门与 `SpatialAudioPortal`，从 `SpatialAudioRoom` 和 `AudioTriggerArea` 提取可确认的房间边界。无开口时，只有交互触发体足够靠近门轴才采用其中心。场景布局变化应先核对组件和坐标。
- `data/lock-rooms.json` 在加载时由 `src/lock-rooms.js` 同时校验钥匙 ID 和原始 XYZ。主地图和雷达仅在抽象图补绘房间、开口和门图标。Cardinal 公寓的入口和卧室虽用同一把钥匙，房间和容器仍独立记录。海关 USEC 仓库的两扇门分别对准各自门洞。
- `data/free-doors.json` 收录普通门的初始状态。没有可靠房名时显示未命名，玩家自定义名按地图和场景交互 ID 存在本机。门的当前开关状态不会从游戏实时读取。
- `data/navigation/*.gz` 是各图 NavMesh 的分层采样行，间距 0.4 米。规划线程按局部路段和高度取可走面，锁门需有携带依据才允许通过。路径穿过有门沿记录的开口才提示开门。采样不足或不能连通时，灰线仅指方向。海关「愿者上钩」厨房使用微波炉旁的任务判定区和厨房敞口，不借用对面宿舍门。
- `tools/build-key-economy.js` 只统计空间归属和容器模板都能确认的记录。每种容器取同图 `staticLoot` 的平均抽取次数、完整物品权重和当前商人回收价，卢布按最低堆叠量计。无报价项保留权重但不计金额，散落物不计入。估算假设所列容器都在场，实际可能缺席、为空或已被搜过。同一钥匙对应多门时只按门列出容器，避免重复估价。

## 本机行走证据

执行 `node tools/walk-evidence.js` 做一次增量采集。连续游戏时可用 `node tools/walk-evidence.js --watch` 每分钟检查一次，Ctrl+C 停止。默认探测 Steam 安装位置和 Windows 文档目录，也可传入 `--logs "<游戏 Logs 目录>" --shots "<截图目录>"`。快照、门沿、楼层或算法更新后加 `--recheck`，重新核对缓存中的历史点。

工具只读应用日志、截图文件名和修改时间。控制台只显示数量。被 Git 忽略的 `tmp-walk-evidence/cache.json` 保存匿名事件、坐标和增量索引，可在原图被清理后继续积累。`walks.json` 按地图 ID、楼层、匿名战局和连续片段分组，时间为该片段开局后的毫秒数。两个文件均包含私人轨迹，留在本机。

- `observed` 是截图文件名记录的世界坐标，Y 为相机高度。重连和转移会断开片段，缺少可靠开局信息的截图仅计入未匹配数。
- `inferred` 的 `from`、`to` 对应片段内的实测点下标，`via` 是 SPT 分层可走面推算的转折点，Y 为地面高度。相邻观察间隔必须在 0.2 至 5 秒内，水平距离至多 8 米，高差至多 1.2 米，推断速度至多每秒 9 米。跨层、危险区、无钥匙证据的锁门、无网格依据或过长绕行均不连线。
- 后续避障核验可调用 `candidatePaths(report, {mapId, floor, raid})` 提取折线，按门沿、地形和多局重复观察复核。没有转折点也不代表实测直线畅通。候选不会自动改写客户端导航数据或标记整段可通行。

```js
const { candidatePaths } = require('./src/walk-evidence');
const report = require('./tmp-walk-evidence/walks.json');
for (const map of report.maps) {
  const paths = Array.from(candidatePaths(report, { mapId:map.id }));
  console.log(map.key, paths.length, new Set(paths.map(p=>p.raid)).size);
}
```

## 本地复核

从仓库根目录运行，下例使用 PowerShell。Python 环境需安装 UnityPy 和 Shapely。本次分别使用 1.25.4 和 2.2.0。报告目录应放在项目可清理路径，场景清单无需提交。

```powershell
$dir = 'test-artifacts/next-map'
New-Item -Type Directory -Force -Path $dir | Out-Null
$env:PYTHONUTF8 = '1'
python -B scripts/read-lock-rooms.py ../SPT --check
python -B scripts/build-door-sections.py ../SPT --check
node scripts/calibrate-door-gaps.js --check
python -B scripts/read-spt-navigation.py ../SPT --check
python -B scripts/read-quest-scenes.py ../SPT > "$dir/scenes.json"
node scripts/build-marked-room-zones.js ../SPT "$dir/scenes.json" --check
node tools/build-key-economy.js --check
node scripts/audit-lock-rooms.js > "$dir/lock-audit.json"
node scripts/audit-task-keys.js ../SPT/SPT_Runtime/SPT_Data/database > "$dir/task-keys-audit.json"
```

更新快照时，按上面顺序对需要重建的脚本去掉 `--check`。入口变更后先复查 `node scripts/audit-door-anchors.js`，仅在确认自动门锁推断发生变化时用 `--write-keys` 更新 `data/task-lock-keys.json`，再重建估价。任务范围变化时，用 `scripts/quest-spatial-audit.js` 的 `inspect(spt, dir, taskIds)` 和 `checklist` 复核对应任务行。全量空间复核另需与街区救护车匹配的低模区块。

## 核对结果和限制

- 13 张主图共 234 个可信锁点，200 个有场景开口，另有 26 个可从实体碰撞体确认方向。普通门共 2395 扇，2012 扇有门沿，另有 361 扇可从实体碰撞体确认方向。22 扇普通门与 8 个锁点缺少可靠方向，沿用原标记。
- 门扇校正按场景组件、门轴和尺寸验证。初始开启的门须先验证铰链角并还原关门方向。抽象图仅在同层、方向、宽度和连续截面均匹配时将标记移到墙缝中间，目前有 16 处。校正只用于绘图，不改变导航、联机和开锁的交互坐标。
- 储备站 4 座可核实的岗哨按碰撞体剖面绘制二层平台及墙体，Atlas 仅在平台轮廓内修正高度。未配对的第五座保留旧轮廓。其他楼层未从墙体断口推断新房间、门或窗。
- 91 扇锁门、86 把钥匙关联 264 个独立容器位置，共 79 组同图同类物资池。抽屉可有多个同坐标组件，估价按可分别搜索的组件计。79 把钥匙满足单门估算条件。
- 2843 个出生点中有 15 个每日 Boss 点距 SPT 出生点超过 5 米。789 个散落点中有 2 个与同模板物资池距离偏大。日更数据和本地快照来源不同，均保留原始记录，差异见 `lock-audit.json`。
- 任务核对覆盖 611 个任务。72 个任务有 114 条目标与钥匙关联，其中 19 个目标的 20 条关联由入口补出。逐条核对携带清单、开锁需求和估价。超过 30 米或缺同图门锁的条目列入 `exceptions`，需查对应场景，不能自动套用最近的门。
- 「化学品 - 1」以任务条件核对四个必做和一个可选目标，0013 文件夹按攻略标记 ID 配图、按场景组核对三个刷新点。「化学品 - 2」才需要 220 钥匙开门。「金色失物」取得和放置均在 303 室。「逐光而行 - 光之暗面」以任务的 `zoneIds` 匹配放置触发盒，储备站三选一、街区二选一、海关 314 固定，三个目标各放一份材料。原始坐标变化时旧覆盖失效。

回归可运行 `node --test test/lock-rooms.test.js test/free-doors.test.js test/indoor-route.test.js test/task-key-audit.test.js test/door-anchors.test.js test/key-route.test.js test/quest-list-refresh.test.js`。获得隔离界面验收授权后，运行 `tools/verify-door-anchors.js` 和 `tools/verify-quest-share.js`，核对开门指引、任务展开、队友编号及取钥匙顺序。
