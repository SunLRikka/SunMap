# SPT 5.0 数据盘点与点位来源

本次读取 SPT 5.0.1-RELEASE，兼容客户端 1.3.5.1.48982。共扫描 245 份服务端 JSON、Unity 构建清单中的 704 个 Locations 场景，解析其中 189 个 AI、任务、节日或含钥匙门候选的场景。仅按地图 ID 对照 SunMap 的 13 张主图，排除活动变体、训练图和重复难度。没有运行游戏、加载用户档案或修改安装目录。

**本次导出**　7 张图有数据。6 张图共 69 棵圣诞树（6 棵活动主树、63 棵装饰树），3 个 BOSS 驻留候选、6 个侦察护卫站位候选、6 条巡逻节点序列（18 个节点）。已确认的是场景位置。静态数据无法证明未惊动时的停留概率、时间、当前战局是否启用或运行时寻路轨迹。

| 地图 | 服务端目录 | AI / 树场景 level | 刷新配置 / 出生点 | BotZone / PatrolPoint | 圣诞树 | 驻留 / 护卫 / 路径 |
|---|---|---|---|---|---|---|
| 海关 | bigmap | 4 / 8 | 12 / 318 | 16 / 4314 | 12 | 0 / 0 / 0 |
| 海岸线 | shoreline | 24 / 31 | 16 / 323 | 22 / 3656 | 15 | 0 / 0 / 0 |
| 森林 | woods | 42 / 166 | 12 / 373 | 13 / 3311 | 10 | 0 / 0 / 0 |
| 立交桥 | interchange | 66 / 52 | 12 / 278 | 12 / 3604 | 8 | 0 / 0 / 1 |
| 实验室 | laboratory | 113 / — | 20 / 170 | 8 / 1741 | 0 | 0 / 0 / 0 |
| 储备站 | rezervbase | 136 / 116 | 15 / 208 | 7 / 2773 | 15 | 3 / 6 / 3 |
| 灯塔 | lighthouse | 184 / 189 | 19 / 254 | 14 / 2770 | 9 | 0 / 0 / 0 |
| 塔科夫街区 | tarkovstreets | 212 / — | 13 / 460 | 21 / 4464 | 0 | 0 / 0 / 2 |
| 中心区 | sandbox | 508 / — | 6 / 233 | 3 / 405 | 0 | 0 / 0 / 0 |
| 工厂 | factory4_day | 536 / — | 5 / 160 | 1 / 391 | 0 | 0 / 0 / 0 |
| 迷宫 | labyrinth | 555 / — | 14 / 19 | 1 / 156 | 0 | 0 / 0 / 0 |
| 码头 | terminal | 635 / — | 68 / 109 | 35 / 1571 | 0 | 0 / 0 / 0 |
| 破冰船 | icebreaker | 706 / — | 40 / 56 | 19 / 646 | 0 | 0 / 0 / 0 |

## 第二赛季圣诞树与森林浮桥

`event-points.json` 留作场景清单。地图、雷达及战局回顾共用 `field-notes.json`，每张活动图只保留一处。场景内的装饰树不参与显示，缺少覆盖记录时最多显示一个待核对的主树候选。

- 森林、海关、立交桥保留玩家实机点位。2026 年 12 月 30 日到 2027 年 1 月 2 日的森林进图日志与坐标截图能对上岸边岩石、栈桥转折、船和箱顶。节日场景 level522 的 `q_ny_hide_christmas_tree_wood` 与树的位置相符。本机 Tarkov Loot Map 低模区块 `s_-1_1` 包含岸边岩石和植被，未含 level522 的节日桥面，抽象图另行[补绘](map-assets.md)。
- 灯塔、储备站、海岸线采用第二赛季玩家图和 [TimeSaver 的圣诞活动路线](https://timesaver.gg/blog/tarkov-christmas-event) 中的地标交叉定位，保留搜索圈。灯塔半沉的木屋与木栅栏符合 level183 的废弃码头，搜索中心取 level524 的 `q_ny_hide_christmas_tree_light`。储备站取 level518 的 `q_ny_hide_christmas_tree_rez`，位于白骑士和 E2 碉堡之间的空地。
- 海岸线旧版 level29 的 `q_ny_hide_christmas_tree_shorl` 位于连廊另一侧，与第二赛季画面不符。本次以玩家图中的疗养院正门直升机、花坛和救护车为准，参考 level36 的直升机及医疗车确定搜索范围。

## 服务端 JSON 可直接读取

下列相对路径位于 SPT_Runtime/SPT_Data。对配置、地图、Bot 模板、任务、物品、全局参数和英文词条做不区分大小写的关键词检索。文件命中数为 christmas 7、tree 23、ornament 2、gift 41、event 73、khorovod 20、PatrolWay 0、Waypoints 0、BotZone 23。关键词命中包含子串，需回到对应字段确认用途。

- database/locations/<目录>/base.json 覆盖 26 个目录。BossLocationSpawn 共 418 条，提供 BossName、BossZone、BossChance、BossEscortType、Supports。SpawnPointParams 共 4088 条，可直接取 Position、Rotation、Categories、BotZoneName 与 CorePointId。OpenZones 是区域名列表。上述出生点不能证明谁驻留在哪里。
- database/bots/types/bosskojaniy.json、followerkojaniy.json、bossgluhar.json、followergluharscout.json 等提供角色模板，configs/bot.json 与 configs/location.json 提供规则。没有发现可直接逐点导出具名未惊动路径的服务端 PatrolWay 或 Waypoints 表。
- configs/seasonalevents.json 中 CHRISTMAS 启用、KHOROVOD 关闭，christmasContainerIds 列出 5 个容器 ID。eventLoot 与 database/locales/global/en.json 对应 Christmas tree ornament (Red)、Christmas tree ornament (Silver)、Christmas tree ornament (Violet)。configs/gifts.json、database/templates/items.json、各图 looseLoot.json 和 staticContainers.json 提供礼物、物品或掉落信息。没有把容器、彩球掉落或装饰礼盒当作树根，未确认单颗彩球固定坐标。活动实际生效还受检测开关、日期和战局控制。
- database/locations/<目录>/allExtracts.json 和 base.json 的 exits 可核对撤离名称、阵营、时间及条件。base.json 的 doors 共 0 条。database/templates/quests.json 的 VisitPlace.target、zoneIds 是判定区标识，任务范围仍需结合场景触发器。

## Unity 场景与筛选依据

以 EscapeFromTarkov_Data/ 为根。StreamingAssets/Windows/maps/woods_preset.bundle 是 ScenesPreset 引用表。globalgamemanagers 的 BuildSettings.scenes 关联 level 编号，globalgamemanagers.assets 的 MonoScript 解析组件类型。逐级应用 Transform 的缩放、四元数旋转、平移，保留 x、y（高度）、z。每个点的 evidence 给出 level、GameObject ID 和层级路径，source 为 extracted。high 指明确模型或具名角色，medium 指结合区域和角色推断的归属，两者均不表示遭遇概率。

- 节日树来自 NewYear_Event 下含 TreeInteractive 碰撞组件的 Christmas_Pine 模型根。主树还要求位于 INTERACTIVE_Light 下且距独立 ChristmasTreePoI 不足 1 米。69 个树根在保存的层级中未激活。静态 3D 地形没有运行游戏的活动环境逻辑，无法保证显示这些物件。使用独立覆盖层，无法据此断言一定由动态 Prefab 创建。
- 森林 level42 的 bossKojaniy（Shturman）与 followerKojaniy 对应 ZoneWoodCutter。区内 18 个出生点中 6 个允许 Boss。已解析 4 条有效普通路线（Patrol (1) ×5、Patrol.reserve ×5、Patrol ×8、ZoneWoodCutter.Auto.15.reserved ×3）。没有专属角色绑定。KojaniyTargetLoot 是战利品目标，因此森林的驻留、护卫和专属路径均留空。
- 只接受启用的 BotZone 所引用的 PatrolWay / PatrolWayWithName，再按其序列化引用顺序读取启用的 PatrolPoint。储备站 BossGluhar 与 Scout 分别匹配同区 bossGluhar 和 Supports 中的 followerGluharScout。单节点仅作驻留候选，多节点只作路线。立交桥只取 Boss_Killa_way 的 BossWay1，剔除 alarm。街区只收录同区唯一配置为 bossKolontay 的 Patrol_Boss。灯塔 BossGluhar 模板与当地刷新配置不符，AIPlaceInfoLogicZryachiy 是区域，街区 AIPlaceInfoLogicBoar 的位置未指明个体，均不做驻留标记。
- 本轮核对 315 条有效 AI 场景巡逻配置，按角色归属收录 bossKilla（1 条，8 个节点）、bossGluhar（3 条，6 个节点）、bossKolontay（2 条，4 个节点）。Gluhar 的节点含具名侦察护卫，信息卡标明具体角色。虚线只连接同一路径的相邻节点，箭头表示场景顺序。
- 立交桥 ZoneTagilla 的 9 处出生位中有 6 处允许普通 Bot。区内 Patrol 没有角色绑定，不能据此认定为 Tagilla 的巡逻节点。其他 Boss 同样不从出生区或普通 Bot 的通用路径推断巡逻。

## 与 SunMap 快照交叉核对

仅比较 maps-dump.json 与 quests-dump.json，不回写底图。服务端撤离数优先用 allExtracts，否则用 exits。名称含内部 ID 和本地化差异，场景撤离按三维距离小于 1 米核对，钥匙门还要求钥匙模板 ID 相同。统计以 SPT 场景对象为分母，允许多个触发器对应同一位置。

| 地图 | 服务端撤离 | 撤离位置匹配 / 触发器 | 同钥匙同位置 / 带钥匙门 | SunMap 门锁 |
|---|---|---|---|---|
| 海关 | 20 | 12 / 30 | 32 / 34 | 35 |
| 海岸线 | 13 | 14 / 19 | 32 / 32 | 32 |
| 森林 | 19 | 18 / 20 | 4 / 4 | 4 |
| 立交桥 | 8 | 8 / 10 | 14 / 14 | 15 |
| 实验室 | 10 | 8 / 10 | 17 / 17 | 17 |
| 储备站 | 10 | 10 / 11 | 34 / 34 | 34 |
| 灯塔 | 12 | 11 / 12 | 14 / 14 | 14 |
| 塔科夫街区 | 17 | 11 / 12 | 50 / 51 | 50 |
| 中心区 | 7 | 10 / 11 | 4 / 4 | 4 |
| 工厂 | 8 | 9 / 10 | 4 / 4 | 4 |
| 迷宫 | 1 | 2 / 2 | 8 / 8 | 8 |
| 码头 | 5 | 0 / 0 | 2 / 3 | 2 |
| 破冰船 | 1 | 1 / 1 | 11 / 11 | 11 |

共 114 / 148 个撤离触发器、226 / 230 个带钥匙门匹配。待核门锁按钥匙 ID 分列为 海关 6aa2f73005eae7bedb0ad83e、6aa2f6565d82e97ee9076820；塔科夫街区 63a39e0f64283b5e9c56b282；码头 68a4b745b63e97cc5a056a07。车尾箱不参与。

任务按任务 ID、目标 ID 配对 422 / 431 个带判定区目标。已配对的 528 个判定区中，370 个在同图 ExperienceTrigger 或 PlaceItemTrigger 找到同名标识，294 个中心距离小于 1 米。待核目标示例为 6760470877d1b7790af5de11（1.8 米）、675c1c980fd114390c638b89（6.9 米）、675c14f54662a2fae349dbb9（1.0 米）。触发器原点、碰撞盒中心和多边形中心可能不同，差异不直接判为错误。

## 本机物品模型检视

默认点开物品图片显示大图。在「设置 → 功能开关 → 物品检视 · 本机 3D 模型」选择自己的 SPT 根目录，检测通过后会切为优先 3D。目录应同时包含 SPT 数据库和 `EscapeFromTarkov_Data`。可随时改回「查看大图」或断开目录。断开只清除连接与内存缓存，不修改游戏文件。

在 Windows 上使用安装在标准目录的 Python。实测 Python 3.11 与 UnityPy 1.25.4，若缺少组件，在自己的 Python 环境中运行 `py -3.11 -m pip install UnityPy==1.25.4`，回到设置点击「重新检测」并选「优先查看 3D 模型」。仅检视模型需要 Python、UnityPy 和 WebGL 2。

点开资料库或仓库检视中的物品图片时，读取器按物品 ID 查找 `database/templates/items.json` 的 `_props.Prefab.path`，再按 `StreamingAssets/Windows/Windows.json` 定位本地网格和贴图。读取器仅在本机执行，不启动游戏和 SPT，不外发、打包或导出模型。拖动旋转，滚轮缩放，双击复位，点「看大图」可随时切换。

当前显示静态基础物品，不含额外枪械装配、骨骼动画或游戏材质特效。依赖不全、仅有蒙皮网格、模型超限或渲染失败时回退大图。可设 `SUNMAP_SPT_MODEL_TEST` 为本机 SPT 根目录并运行 `node --test test/item-model.test.js` 验证 Salewa 与 AK-74N，默认测试不读取任何游戏目录。

## 复现

使用 Node.js 和 Python 3（本次 UnityPy 1.25.4）。在 SunMap 根目录执行：

    node scripts/import-boss-tactical-points.js "D:\Code\trakov\SPT" --check

去掉 --check 后只更新 data/event-points.json、data/boss-tactical-points.json 和本报告。脚本不启动 SPT，场景子进程使用 -B 禁止写字节码。重跑后检查数据差异与图例测试。
