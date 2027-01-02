# 地图资源核对

核对范围为便携包 `data/**/*` 下与底图、标记和点位说明直接相关的七个目录。运行 `node tools/audit-map-assets.js` 可重新生成下表，追加 `--details` 可查看未匹配文件、快照保留文件、缺图路径和重复字节数。脚本只读本地项目文件。

| data 下的目录 | 图片数 | 运行时引用或动态保留 | 仅快照保留 | 未匹配 | 缺图 | 同内容副本 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `maps` | 16 | 16 | 0 | 0 | 0 | 0 |
| `tiles` | 2465 | 2465 | 0 | 0 | 15 | 1570 |
| `icons` | 89 | 85 | 4 | 0 | 0 | 1 |
| `task-shots` | 1685 | 1368 | 317 | 0 | 0 | 4 |
| `season-images` | 359 | 353 | 6 | 0 | 0 | 0 |
| `storyline-images` | 409 | 409 | 0 | 0 | 0 | 0 |
| `storyline-icons` | 10 | 10 | 0 | 0 | 0 | 0 |

同内容副本按目录内同大小文件的 SHA-256 分组统计，每组扣除一份。这个数字与前面的引用分类有重叠。仓库保留快照原件。发行包排除未展示的双后缀历史任务封面、仅供抓图核对的 `task-shots/manifest.json` 和离线校准工具的 `wiki-marker-calibration.json`。`verify-asar.js` 检查打包结果。

## 资源为什么要保留

- 底图按 `src/maps-data.js` 加载后的 SVG 路径与楼层图片核对，包括森林地下层 `Woods-Underground.svg` 和 `laboratory-abstract.svg` 嵌入的三张实验室楼层图。
- 旧快照缺少末路时，加载 `data/map-end-of-line.json` 和 `data/maps/EndOfLine.svg`。全量更新包含同一地图 ID 或 `endofline` 后自动采用新快照。抽象图包含地面和七个附加楼层，1M 检修层、3M 和 4M 螺旋通道按夹层顺序显示。按需加载的 2D 分层图有 11 层，3D 预估 28 个区块。隔离验收 `node tools/verify-atlas.js` 会从地图下拉菜单逐层检查，并在分层图和模型的首次请求处截停下载。
- 瓦片按 `src/tiles.js` 的目录规则和 `satelliteLayout` 的缩放级别、坐标范围逐层展开。同内容副本共 461716 字节，每个坐标都有独立路径，按文件内容去重会让离线请求失败。
- 标记核对渲染代码中的文件名和容器、Boss、角色、赛季图标的动态命名。`quest_item.png`、`quest_objective.png`、`spawn_bloodhound.png`、`spawn_rogue.png` 共 15279 字节，仍登记在图标清单和抓取脚本中。`lock.png` 和 `wiki_key.png` 虽然内容相同，两个用途仍会分别查找对应文件。
- 任务图片从攻略 `data-shot`、刷新点和简报收集。历史快照另有 284 张 `.webp.webp` 封面和 33 张仅由攻略 `shots` 字段保留的图片。修改双后缀前应同步调整封面命名和抓取脚本。
- 第一赛季 419 条记录对应 359 个本地图像路径。204 张用于独立参考点，149 张用于与第二赛季重叠的旧点。关闭相邻的全部第二赛季图标后，可查看这些旧点。其中 139 张也会显示在一米内互为唯一最近邻的第二赛季点上。画面只说明旧赛季视角，不能据此确认本季刷新或文件类型。其余 6 张保留在原始快照中。
- 剧情图片和图标同时检查主线及分支版本，包括步骤图集和攻略正文中的链接。

## 震中和储备站瓦片缺口

只核对随包索引中最初缺图的 17 个坐标，图源为 Kaedeori CDN 的 `2026-10-24.1` 版地图。`groundzero/main_summer/3/5/1.png`、`reserve/5th/3/5/4.png` 已按原路径补回。两张均通过 PNG 解码、同层尺寸、可见像素、重复内容和落盘校验。

以下坐标在图源中全透明或仅有零星近透明黑点，保留缺图记录。路径相对于 `data/tiles`，未生成替代图片。

| 路径 | 核对结果 |
| --- | --- |
| `groundzero/2nd/3/2/0.png` | 全透明 |
| `groundzero/2nd/3/4/2.png` | 全透明 |
| `groundzero/2nd/3/6/3.png` | 15 个黑色像素，最大不透明度 5/255 |
| `groundzero/garage/3/4/7.png` | 全透明 |
| `groundzero/garage/3/5/0.png` | 全透明 |
| `groundzero/garage/3/5/1.png` | 全透明 |
| `groundzero/garage/3/5/2.png` | 9 个黑色像素，最大不透明度 45/255 |
| `groundzero/garage/3/5/3.png` | 全透明 |
| `groundzero/garage/3/5/4.png` | 全透明 |
| `groundzero/garage/3/5/5.png` | 全透明 |
| `groundzero/garage/3/5/6.png` | 全透明 |
| `groundzero/garage/3/5/7.png` | 全透明 |
| `reserve/5th/3/4/4.png` | 全透明 |
| `reserve/5th/3/4/7.png` | 全透明 |
| `reserve/5th/3/5/2.png` | 全透明 |

后续更新底图或快照时，先核对资源来源、动态路径和获取脚本，再更新清单、上表及测试。运行 `node --test test/map-assets.test.js` 复核本地包输入。

## 抽象矢量图的本地维护

房间、门洞、容器与通行区域的更新和复核见[门锁、室内通行与任务点维护](lock-rooms.md)。

`data/maps/*.svg` 保留上游原图。主图和雷达载入 SVG 时，`renderer/common/local-svg.js` 按地图 ID、世界坐标和楼层合并本地补绘，再叠加门锁房间。切到卫星、分层图片或 3D 时不加载这层。海关数据在 `renderer/common/customs-structures.js`，含 36 节在轨车体和 12 栋活动房，其中地面 11 栋，二层 1 栋。门洞取自墙体碰撞边界。Tarcone 主管办公室钥匙位于两栋并排活动房中短边开门的那栋，`src/key-guides.js` 按地图、物品和原标记坐标匹配固定刷点，保留原始攻略快照。

本机有对应版本的 SPT 和 UnityPy 时，用 `python -B scripts/build-customs-structures.py ../SPT --check` 对照场景。更新轮廓时去掉 `--check`。脚本只写入平面坐标、对象编号和楼层判定所需的中心点，客户端无需 SPT。调整 `CABINS` 前先核对原图、锁房层和现场形状，避免重复描墙。

森林地面层的浮桥、小船、集装箱平台与红箱轮廓在 `renderer/common/woods-pontoon.js`。使用 `python -B scripts/build-woods-pontoon.py ../SPT --check` 复核 SPT 5.0.1 的 level522。木板与栈桥按从岸到湖的顺序连接，桥尾搭在箱门上。原图更新后核对岸线、桥尾和树的位置，避免重复补绘。本季活动结束时从 `data/field-notes.json` 移除 `woods-2026-tree`，主图和雷达会随之撤下整组补绘。新一期活动需重新核实场景和点位。

`node tools/check-local-svg.js` 核对当前底图与 `tools/local-svg-bases.json` 的指纹。`npm run fetch:data` 写入正式目录前使用同一检查，单纯资源版本、换行和物资更新可直接合并。原图、投影或楼层变化时会在写入前停止。

1. 用 `node tools/fetch-all.js --auto --out=test-artifacts/svg-review/maps.json --svgDir=test-artifacts/svg-review/maps` 隔离抓取，两个目标都要指定。用 `node tools/check-local-svg.js --out=test-artifacts/svg-review/maps.json --svgDir=test-artifacts/svg-review/maps` 定位变化。
2. 比对新旧原图、楼层和投影，移除上游已补回的对象，更新本地轮廓。确认合并范围后，对上一步的核对命令追加 `--accept`，只更新基线指纹。再执行 `npm run fetch:data`，若上游又有变化会再次停止。
3. 运行 `node --test test/local-svg.test.js test/map-assets.test.js`。获得隔离界面验收授权后运行 `node tools/verify-atlas.js`，核对活动房与已有建筑的覆盖、楼层切换和钥匙落位。上游若只补了部分对象，同步更新对应计数和定位断言。
