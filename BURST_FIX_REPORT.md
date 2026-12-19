# 2026-12-20 合并和设置持久化核验

在当前外置工作树的 burst/20261220-merge 上从 8e547b01 开始合并。四个第二父提交已核对，原始交接记录按合并顺序附后。未推送、未操作生产数据库或线上服务。

## 合并处理

- 雷达分支无冲突。截图分支的设置注册表保留路线录键、手动价方案及其管理按钮。
- 任务分支的 F3 需求先按档案和模式计算物品分类，再按前置数排序。背包保持独立筛选。合并地图导入和库存测试依赖。
- 界面分支共用设施网格，保留仓库等级锁定、角色更新和外观同步。合并注册表、发布说明与交接记录，按发布预算精简未发布节。

## 持久化修复

- 日志卡死提示的保存链路已存在，设置页遗漏回填。现按已存值回显，默认启用，双向切换均验证。
- 设施排序、图例和任务栏手动开合、路线阵营、资料库隐藏远期任务可重启恢复。任务透明度 18% 的旧值迁移只执行一次。
- 大地图和雷达缩放键支持手输保存，雷达窗口改大小、居中、录键后回填最新值。总开关关闭时保留显示偏好。离散开关立即发送，滑块松手提交尾值。
- 临近任务数和非带√跟踪补齐默认值。手动路线端点、测距和截图核对草稿仍为临时状态。

## 验证

Node v22.15.1。测试目录、依赖和临时缓存隔离在当前工作树。下表取自最终全量结果。

| 命令 | 总计 | 通过 | 失败 | 跳过 | 取消 |
| --- | ---: | ---: | ---: | ---: | ---: |
| npm test | 1853 | 1847 | 0 | 6 | 0 |
| npm --prefix server test | 52 | 52 | 0 | 0 | 0 |

test/settings-roundtrip.test.js 遍历 101 个 LIVE_FIELDS，逐项写入非默认值，经实际配置合并、异步写盘、独立上下文重载及模拟控件回填断言。另测退出同步写回、任务序列化、热键开关、战局时长、角色、主题、价格方案和资料库筛选。主进程及地图、资料库脚本语法检查和 git diff --check 通过。

首轮客户端 14 项失败，已更新旧接线断言、补全 F3 测试依赖和精简发布说明。随后一次全量在 Node 运行器读取 verify-harness 结果时反序列化失败，该文件单测 16 项通过，再次全量结果见上表。

## 未完事项

客户端按既有条件跳过的项目如下。未操作真实窗口或游戏，尚未实测多端联机、按键冲突、DPI 排版、真实截图与识别准确度。上游各自的限制及历史边界记录保留在附录。

- 真仓库冒烟：v2.1.0..v2.2.0 能生成出分类、要点与完整提交列表
- ONNX helper 常驻文件模式保留旧 wire、中文路径和结构化框（set AQUAMAP_OCR_TEST_EXE to a published helper）
- 解析器回放：真实页面解析出的步数与标称一致（没有 build/upstream/storylines 缓存（干净检出），跳过）
- 本机 ONNX OCR 回放 2026-12-12 商人总览原图
- v2.6.8 实际更新器的首跳边界（设置 AQUAMAP_UPDATE_E2E=1，需本地 v2.6.8 tag 和 .NET 8 SDK）
- 当前 C\# 执行器支持便携和 AppData 用户数据路径（设置 AQUAMAP_UPDATE_E2E=1，需本地 v2.6.8 tag 和 .NET 8 SDK）

## 本工作树提交（报告提交前）

- f2f6dca1 merge(雷达): 合入导航、楼层和路线快捷操作
- 0267b7ad merge(截图): 合入截图分发、战局计时与查价升级
- f9329efb merge(任务): 合入任务规划、档案与队伍携带数量
- 403b6d91 merge(界面): 合入资料库外观、设施网格与识别分页
- 4705854d docs(更新日志): 按功能整合四个分支的未发布说明
- 0de9f854 fix(设置): 恢复卡死提示与设施排序并防止透明度反复迁移
- a27837b7 test(库存): 在查价与预加载用例中接入物品需求分类
- 0b203e70 test(地图): 对齐雷达图层、任务头像和补录入口断言
- a2c1b15b test(截图): 核对健康锚点与统一清理条件
- a9a7f868 fix(偏好): 记住快捷开关并同步雷达与大地图键位
- a271f87e fix(任务): 区分手动开合偏好与临时展开任务栏

---

## wt-radar · 69082871

### 局内地图、导航与小雷达改造

2026-12-20 · 分支 `burst/20261220-radar` · 基线 `8e547b0` · 验证版本 `efed8c79`

#### 已实现

- 撤离识别兼容编号、计时、括号和中文别名。按本图、阵营与本局识别结果筛选，自动推荐优先稳定点。下拉保留手选项并标注条件。本局点和路线终点可覆盖图例隐藏。共享撤离图例沿用原有默认开启值。
- 自动楼层复用海关、立交桥、储备站的已有平面范围，补充海岸线和零号地带的范围。楼层选择、状态栏和雷达采用中文显示。海岸线指定坐标 `(-264.6, 2.8, -337.7)` 保持地面层和默认倍率。
- 雷达底栏显示速度、ETA、楼层、距离、附近房间或地标和估算倒计时。常规室内自动放大上限 2 倍，任务特写上限 2.5 倍。撤离图标 16–22 像素。雷达玩家标记置顶。
- 避让默认开启，复用 Windows 本地助手的前台与 GetCursorInfo 检测。默认 O 单击 5 秒、双击 8 秒，支持改键、隐藏或半透明穿透。手动操作可暂时恢复。
- Alt+R 切换顺路路线，Alt+T 完成同楼层优先的最近子目标。两键均可改绑或关闭。没有定位时选路线下一任务站。完成浮窗保留 4.5 秒，撤销时恢复原有数量。
- 尺子连续取点，鼠标旁、可见段中点及顶部显示读数，Esc 清空。

#### 定向验证

- 撤离识别与点位合并，14 项通过
  `node --test test/raid-extracts.test.js test/extract-merge.test.js`
- 楼层判定与建筑范围，14 项通过
  `node --test test/floor-names.test.js test/auto-floor.test.js test/floor-fixes.test.js`
- 导航、遥测和地图渲染，24 项通过
  `node --test test/radar-navigation.test.js test/navigation-metrics.test.js test/route-planner-map-view.test.js test/mini-quest.test.js`
- 顺路规划、双热键和尺子，38 项通过
  `node --test test/route-planner.test.js test/route-hotkeys.test.js test/measure.test.js test/raid-experience-state.test.js test/phase6-map-ui.test.js`
- 避让、快捷键与设置，45 项通过
  `node --test test/mini-avoidance.test.js test/window-state-local.test.js test/mini-radar-switch.test.js test/settings-live.test.js test/letter-hotkey.test.js test/mouse-lock-gate.test.js test/input-hook.test.js test/mini-hotkey.test.js test/mini-size-hotkey.test.js test/game-hotkey-gate.test.js`

最终共 135 项通过，失败、跳过和取消均为 0。输入钩子回归曾因嵌套回调截断源码断言而失败，提取独立处理函数后原测试通过。已检查提交差异空白错误。未运行全量测试。

#### 未完事项与适用范围

- 未操作电脑界面或启动游戏。真实前台切换、指针显示与隐藏、穿透和拖拽、系统快捷键冲突、浮窗点击撤销及不同 DPI 下的文字排版尚未实机验收。
- 海关七行和本地快照各图现有名称已做定向回归。没有完整的各地图实机官中 HUD 样本，尚不能确认所有译名差异都已覆盖。
- 新补的疗养院楼界和零号地带建筑范围由房间、地标坐标估算。楼间空地、连廊和建筑边缘仍需实测校准。房间依赖本地标注覆盖。
- 倒计时按进场日志与地图标称时长估算。缺少起始时间时不显示。ETA 使用连续定位的平面速度和直线距离，预警预留 60 秒，未计入绕路、交互和等车时间。
- 仅在当前工作树开发和本地提交。未推送、未操作生产数据库或线上服务。

#### 本轮本地提交

- `5bfe052a` fix(撤离识别): 归一化战局行并补充地图别名
- `3ace2f2f` feat(导航): 统一稳定撤离优先级并保留手选出口
- `725089f2` fix(楼层): 用建筑平面约束自动切层及雷达放大
- `eb62e457` fix(雷达): 固定标记尺寸并保持玩家置顶
- `c0fa05f9` feat(导航): 同步速度、预计到达时间和局内撤离预警
- `352613db` feat(尺子): 实时显示可见段与累计距离
- `21661d05` feat(路线): 新增全局开关和可撤销的最近目标热键
- `a53ccf60` feat(雷达): 根据前台指针和可配置按键临时避让
- `99e753d5` test(路线): 验证双热键派发与撤销还原部分进度
- `f0bfe7c3` fix(导航): 对齐雷达预警与主图手选阵营和撤离点
- `a7c574cd` fix(雷达): 跟踪已勾选任务并给玩家箭头留出空间
- `efed8c79` fix(雷达): 隔离避让按键处理并排除组合热键

## wt-pipeline-f3 · 52f6502b

### 截图、战局、F3 与背包估值交付记录

本轮在 `burst/20261220-pipeline-f3` 外置工作树完成。基线为 `8e547b0`，代码验收点为 `e56b5aa3`。仅做本地提交，未推送，未操作生产数据库、线上服务或电脑界面。

#### 定向验证

按提交正文提取相关文件后去重，一次运行 26 个测试文件，共 178 项通过，失败、跳过和取消均为 0。代码范围的 `git diff --check` 通过。未运行全量测试。

```powershell
$env:TEMP = $env:TMP = (Get-Location).Path
$cases = 'annotations backpack-filter backpack-hud backpack-value backpack-value-overlay game-input-health item-demand json-transfer ocr-inventory-cache ocr-jump ocr-popup ocr-popup-size ocr-price-none ocr-price-time parsers profitable-conversions quest-shot raid-clock raid-continuity raid-experience-state raid-extracts-capture raid-screenshot-job raid-trail-clear ritual-scan-deepening settings-live shot-pipeline'.Split(' ') | ForEach-Object { "test/$_.test.js" }
node --test $cases
```

#### 本地提交

各次通过数含重复回归用例，按上面的去重结果验收。

| 提交 | 内容 | 定向通过 |
| --- | --- | ---: |
| `4a484a3e` | feat(shots): 按指针分发截图并统一延后清理 | 36 |
| `ffa0d2da` | feat(raid): 同步战局计时与撤离预警并在回菜单后清理 | 33 |
| `d81ec62d` | feat(demand): 按模式补全四类任务需求和跳蚤未解锁保护 | 26 |
| `94a2379e` | feat(f3): 支持主价选择与需求详情跳转 | 47 |
| `e9610b6d` | feat(backpack): 同步筛选估值和格子并持久化忽略名单 | 37 |
| `8e3ee97d` | feat(settings): 支持多套手动价与四类 JSON 数据交换 | 17 |
| `4a243d4f` | fix(shots): 移除估值提前删图入口并核对原图时间 | 23 |
| `80573a78` | fix(settings): 同步回填查价和战局自定义设置 | 21 |
| `fc1d38cf` | fix(raid): 玩家离场后独立绘制复盘轨迹 | 12 |
| `e56b5aa3` | fix(f3): 跳转设施时沿用查价模式并清空旧筛选 | 13 |

#### 验收范围与使用约定

- 截图分发等待全部消费者结束，包含失败留样。只在游戏前台且指针可见时对局内手动截图估值。局外只交给激活的识别弹窗。手选原件不参与清理。
- 地图默认时长读取快照，可逐图覆盖。O 截图校时，OO 截图还识别撤离点。动态提醒使用稳定出口的直线距离，静止按 4.5 m/s 估算并预留 90 秒。缺少可用出口或坐标时动态预警不触发，可切固定 5 分钟。复盘只保留轨迹，下一局清空。
- F3 按任务和物品划分指定带√、指定不带√、可替代候选与开门钥匙。候选池不计入必囤总数。已验证 Iskra、赚点快钱 - 2（PVE）和机械钥匙。版本和阵营仅按目录中明确的限制过滤。未记录 PMC 等级时不推断购买锁定。
- 背包筛选同时影响格子与可见总价。忽略按物品 ID 生效，所有模式共用。手动价方案包含各模式价格，首项为当前方案。JSON 合并冲突保留本地数据，覆盖前确认。标注仅导入对应地图。

#### 未完事项与限制

- 当前经济快照没有单独的上架等级字段。浮窗标注通用等级，独立上架门槛仍需上游数据验证。
- 按本轮范围只做单测。Windows 实机前台与指针切换、不同分辨率 HUD OCR、雷达与健康提示位置、浮窗点击和文件选择器的界面验收均未执行。
- 动态 ETA 未计入绕路、开门、负重和撤离读秒。零散日志版本的结束标记、战局重连与 OCR 识别率仍需实局验证。

## wt-tasks · 1d535241

### 任务系统与本图要带改造

分支 `burst/20261220-tasks`，起点 `8e547b01`。下表列出报告提交前的全部本轮提交。未推送、未操作生产数据库、未重启服务、未委派代理。

#### 验证

最终定向复核共 23 个测试文件，202 项通过，失败、跳过和取消均为 0。覆盖角色限制与仓库、AND/OR 和共享前置、罪证与事倍功半、可选目标、小队共享、三态参与和房间快照、攻略锚点、携带数量、查价与收集清单。未运行全量测试。

在当前工作树的 PowerShell 中复核时使用以下命令，临时变量仅需在测试进程生效。

```powershell
$env:TMP=$env:TEMP=$PWD.Path
node --test test/quest-profile.test.js test/quest-inventory.test.js test/hideout-levels.test.js test/quest-objective-scope.test.js test/quests.test.js test/quest-bring.test.js test/quest-bring-fixes.test.js test/mini-quest.test.js test/quest-participation.test.js test/quest-inventory-ui.test.js test/room-quests.test.js test/phase6-map-ui.test.js test/quest-planning.test.js test/library-collection.test.js test/library-collection-ipc.test.js test/quest-requirements.test.js test/quest-prereq-closure.test.js test/quest-privacy.test.js test/settings-live.test.js test/quest-carry-view.test.js test/quest-carry.test.js test/quest-inventory-main.test.js test/ocr-inventory-cache.test.js
```

#### 本地提交与分批核验

- `b99febef` feat(角色): 按版本和阵营筛选任务并锁定仓库保底。39 项通过（quest-profile、quest-inventory、hideout-levels）。
- `aa5e66df` fix(任务): 区分必做与可选目标并标识小队共享击杀。38 项通过（quest-objective-scope、quests、quest-bring、quest-bring-fixes、mini-quest）。
- `d3e55fb3` feat(任务): 联动本局参与三态与路线携带和共享。28 项通过（quest-participation、quest-inventory-ui、room-quests）。
- `ff68cf12` fix(攻略): 固定任务卡标题并按目标编号校准图文定位。25 项通过（phase6-map-ui）。
- `b75b9f92` feat(囤货): 按最少剩余前置分级收集需求。15 项通过（quest-planning、library-collection、library-collection-ipc）。
- `2764b683` feat(任务): 展示可跳转的前置链和等级门槛。12 项通过（quest-requirements、quest-prereq-closure）。
- `21ccb2bd` feat(任务): 同步免打扰和个人任务隐私偏好。23 项通过（quest-privacy、room-quests、settings-live）。
- `9de6caed` feat(本图要带): 按携带数量筛选并补齐放大详情操作。18 项通过（quest-carry-view、quest-carry、quest-bring-fixes）。
- `267a9b48` fix(角色): 切换版本后刷新列表和物品需求缓存。19 项通过（quest-profile、quest-inventory-main、ocr-inventory-cache）。
- `4b12a9c3` feat(查价): 同步收集清单的囤货优先级。37 项通过（quest-planning、quest-inventory-main、quest-inventory-ui、ocr-inventory-cache）。
- `d20e773d` test(任务): 隔离补录样本并验证三态房间快照。8 项通过（quest-bring-fixes、quest-privacy）。
- `bcca9328` test(任务): 核对新卡片正文与前置偏好初始化。202 项通过（上方去重复核）。

#### 交付口径与未完事项

- 未设置角色时采用白边、USEC。PvE 和 PvP 独立，PvPS 沿用 PvP 阵营。仓库使用有效等级保底，切回白边恢复原记录。
- 按本地攻略标注补入 12 个黑边专属任务和 2 个阵营任务。已补入 Reshala、Shturman 两个指定共享击杀目标。未逐条核验其他未标注的专属或共享条件。
- 任务清单同级优先显示带√需求。无法关联任务 ID 的普通需求归入远期，不显示推测的前置数。背包估价沿用独立保护设置。
- 钥匙按全队共享，消耗品按成员的实际携带数核算。旧版仅有勾选记录时视为该成员已带齐。未做真实多客户端混合版本、重连与迟加入联调。
- 仅做定向单元测试和文件检查。未启动 Electron 或操作界面，实际布局、图片加载后的滚动位置、剪贴板与游戏内表现未做真机验收。

#### 边界偏差

前期运行既有测试时未重定向系统临时目录，测试在工作树外写入了临时样本。其中旧补录用例会在系统临时目录留下 `qpatch-*` 样本。未到工作树外检查或清理。后续测试将 TMP 和 TEMP 指向当前工作树，补录用例改为在项目内创建样本并在结束后自动清理，已清除本轮工作树内的已知临时样本。

## wt-ui-arch · 179466fe

### 资料库、角色设施与截图识别重构

2026-12-20 · `burst/20261220-ui-arch` · 起点 `8e547b0`

#### 交付内容

- 资料库与仪式圈共享深色、Wiki 浅色两套配色。「外观与资料库」支持即时预览和持久化，已打开的资料库通过配置广播更新。字号以根字号为基准，仪式圈档位和数值列重新排版。
- 设置、资料库和识别核对复用 `playerBar` 与 `mountHideoutGrid`。商人信任度用可点击的罗马数字角标。设施按 `HIDEOUT_ORDER` 排序，已建优先保留组内顺序。核对时区分跳过与归零。
- 五个截图识别分页由 `RECOGNITION_TABS` 生成。统一操作指引、状态底栏、后台完成条与离开守卫。任务和剧情共用作业槽，识别结果按实际分页核对。更新了 `AGENTS.md` 的复用规范和既有验收脚本。

#### 验证

在 `876791e` 合并去重后运行 15 个定向测试文件。共 127 项，通过 127 项，失败 0 项，跳过 0 项，取消 0 项。`git diff --check 8e547b0 HEAD` 通过。报告写入前工作树干净，本轮无超过 1 MiB 的新增文件。

```powershell
$env:TEMP = $env:TMP = (Get-Location).Path
node --test test/library-appearance.test.js test/settings-live.test.js test/ritual-scan-deepening.test.js test/player-bar.test.js test/library-offer-unlocks.test.js test/player-state.test.js test/hideout-grid.test.js test/hideout-levels.test.js test/hideout-load-retry.test.js test/library-collection.test.js test/recognition-shell.test.js test/phase6-map-ui.test.js test/stash-shot.test.js test/quest-shot-ui.test.js test/ocr-scan-jobs.test.js
```

#### 本地提交

- `15cee13` feat(资料库): 增加 Wiki 浅色主题与字号实时预览
- `09a86be` refactor(角色): 复用 PMC 与商人好感卡片
- `2704c70` refactor(藏身处): 共用设施顺序与等级网格
- `bc37b0d` refactor(截图识别): 统一五个分页的状态、底栏与离开守卫
- `4a86583` test(界面): 对齐共享底栏与设施卡片的验收选择器
- `58ea40d` fix(资料库): 统一深色预览与价格状态配色
- `876791e` fix(截图识别): 后台完成条避让当前批次

#### 未完与验证边界

- 设施顺序依据仓库现有市场快照的 26 个设施建立。测试覆盖完整性、重排和新设施兜底。尚未逐项对照游戏当前底栏，无法确认实际顺序完全一致。
- 按本轮授权只做定向单测。未打开或操作 Electron 界面，实际窗口中的极端字号排版、跨窗同步、真实截图识别和悬浮条位置尚未实机验收。验收脚本只核对语法与选择器。
- 未执行全量测试、推送、线上服务重启或生产数据库操作。
