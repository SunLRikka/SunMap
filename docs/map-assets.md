# 地图资源核对

核对范围为便携包 `data/**/*` 下与底图、标记和点位说明直接相关的七个目录。运行 `node tools/audit-map-assets.js` 可重新生成下表，追加 `--details` 可查看未匹配文件、快照保留文件、缺图路径和重复字节数。脚本只读本地项目文件。

| data 下的目录 | 图片数 | 运行时引用或动态保留 | 仅快照保留 | 未匹配 | 缺图 | 同内容副本 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `maps` | 15 | 15 | 0 | 0 | 0 | 0 |
| `tiles` | 2465 | 2465 | 0 | 0 | 15 | 1570 |
| `icons` | 87 | 83 | 4 | 0 | 0 | 1 |
| `task-shots` | 1685 | 1368 | 317 | 0 | 0 | 4 |
| `season-images` | 359 | 349 | 10 | 0 | 0 | 0 |
| `storyline-images` | 409 | 409 | 0 | 0 | 0 | 0 |
| `storyline-icons` | 10 | 10 | 0 | 0 | 0 | 0 |

同内容副本按目录内同大小文件的 SHA-256 分组统计，每组扣除一份。这个数字与前面的引用分类有重叠。仓库保留快照原件。发行包排除未展示的双后缀历史任务封面、仅供抓图核对的 `task-shots/manifest.json` 和离线校准工具的 `wiki-marker-calibration.json`。`verify-asar.js` 检查打包结果。

## 资源为什么要保留

- 底图按 `src/maps-data.js` 加载后的 SVG 路径与楼层图片核对，包括森林地下层 `Woods-Underground.svg` 和 `laboratory-abstract.svg` 嵌入的三张实验室楼层图。
- 瓦片按 `src/tiles.js` 的目录规则和 `satelliteLayout` 的缩放级别、坐标范围逐层展开。同内容副本共 461716 字节，每个坐标都有独立路径，按文件内容去重会让离线请求失败。
- 标记核对渲染代码中的文件名和容器、Boss、角色、赛季图标的动态命名。`quest_item.png`、`quest_objective.png`、`spawn_bloodhound.png`、`spawn_rogue.png` 共 15279 字节，仍登记在图标清单和抓取脚本中。`lock.png` 和 `wiki_key.png` 虽然内容相同，两个用途仍会分别查找对应文件。
- 任务图片从攻略 `data-shot`、刷新点和简报收集。历史快照另有 284 张 `.webp.webp` 封面和 33 张仅由攻略 `shots` 字段保留的图片。修改双后缀前应同步调整封面命名和抓取脚本。
- 第一赛季 419 条记录对应 359 个本地图像路径。242 张用于独立参考点，107 张用于一米内互为唯一最近邻的第二赛季点。画面只说明旧赛季视角，不能据此确认本季刷新或文件类型。其余 10 张保留在原始快照中。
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
