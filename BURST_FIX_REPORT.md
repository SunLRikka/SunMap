# 局内地图、导航与小雷达改造

2026-12-20 · 分支 `burst/20261220-radar` · 基线 `8e547b0` · 验证版本 `efed8c79`

## 已实现

- 撤离识别兼容编号、计时、括号和中文别名。按本图、阵营与本局识别结果筛选，自动推荐优先稳定点。下拉保留手选项并标注条件。本局点和路线终点可覆盖图例隐藏。共享撤离图例沿用原有默认开启值。
- 自动楼层复用海关、立交桥、储备站的已有平面范围，补充海岸线和零号地带的范围。楼层选择、状态栏和雷达采用中文显示。海岸线指定坐标 `(-264.6, 2.8, -337.7)` 保持地面层和默认倍率。
- 雷达底栏显示速度、ETA、楼层、距离、附近房间或地标和估算倒计时。常规室内自动放大上限 2 倍，任务特写上限 2.5 倍。撤离图标 16–22 像素。雷达玩家标记置顶。
- 避让默认开启，复用 Windows 本地助手的前台与 GetCursorInfo 检测。默认 O 单击 5 秒、双击 8 秒，支持改键、隐藏或半透明穿透。手动操作可暂时恢复。
- Alt+R 切换顺路路线，Alt+T 完成同楼层优先的最近子目标。两键均可改绑或关闭。没有定位时选路线下一任务站。完成浮窗保留 4.5 秒，撤销时恢复原有数量。
- 尺子连续取点，鼠标旁、可见段中点及顶部显示读数，Esc 清空。

## 定向验证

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

## 未完事项与适用范围

- 未操作电脑界面或启动游戏。真实前台切换、指针显示与隐藏、穿透和拖拽、系统快捷键冲突、浮窗点击撤销及不同 DPI 下的文字排版尚未实机验收。
- 海关七行和本地快照各图现有名称已做定向回归。没有完整的各地图实机官中 HUD 样本，尚不能确认所有译名差异都已覆盖。
- 新补的疗养院楼界和零号地带建筑范围由房间、地标坐标估算。楼间空地、连廊和建筑边缘仍需实测校准。房间依赖本地标注覆盖。
- 倒计时按进场日志与地图标称时长估算。缺少起始时间时不显示。ETA 使用连续定位的平面速度和直线距离，预警预留 60 秒，未计入绕路、交互和等车时间。
- 仅在当前工作树开发和本地提交。未推送、未操作生产数据库或线上服务。

## 本轮本地提交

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

# 截图、战局、F3 与背包估值交付记录

本轮在 `burst/20261220-pipeline-f3` 外置工作树完成。基线为 `8e547b0`，代码验收点为 `e56b5aa3`。仅做本地提交，未推送，未操作生产数据库、线上服务或电脑界面。

## 定向验证

按提交正文提取相关文件后去重，一次运行 26 个测试文件，共 178 项通过，失败、跳过和取消均为 0。代码范围的 `git diff --check` 通过。未运行全量测试。

```powershell
$env:TEMP = $env:TMP = (Get-Location).Path
$cases = 'annotations backpack-filter backpack-hud backpack-value backpack-value-overlay game-input-health item-demand json-transfer ocr-inventory-cache ocr-jump ocr-popup ocr-popup-size ocr-price-none ocr-price-time parsers profitable-conversions quest-shot raid-clock raid-continuity raid-experience-state raid-extracts-capture raid-screenshot-job raid-trail-clear ritual-scan-deepening settings-live shot-pipeline'.Split(' ') | ForEach-Object { "test/$_.test.js" }
node --test $cases
```

## 本地提交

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

## 验收范围与使用约定

- 截图分发等待全部消费者结束，包含失败留样。只在游戏前台且指针可见时对局内手动截图估值。局外只交给激活的识别弹窗。手选原件不参与清理。
- 地图默认时长读取快照，可逐图覆盖。O 截图校时，OO 截图还识别撤离点。动态提醒使用稳定出口的直线距离，静止按 4.5 m/s 估算并预留 90 秒。缺少可用出口或坐标时动态预警不触发，可切固定 5 分钟。复盘只保留轨迹，下一局清空。
- F3 按任务和物品划分指定带√、指定不带√、可替代候选与开门钥匙。候选池不计入必囤总数。已验证 Iskra、赚点快钱 - 2（PVE）和机械钥匙。版本和阵营仅按目录中明确的限制过滤。未记录 PMC 等级时不推断购买锁定。
- 背包筛选同时影响格子与可见总价。忽略按物品 ID 生效，所有模式共用。手动价方案包含各模式价格，首项为当前方案。JSON 合并冲突保留本地数据，覆盖前确认。标注仅导入对应地图。

## 未完事项与限制

- 当前经济快照没有单独的上架等级字段。浮窗标注通用等级，独立上架门槛仍需上游数据验证。
- 按本轮范围只做单测。Windows 实机前台与指针切换、不同分辨率 HUD OCR、雷达与健康提示位置、浮窗点击和文件选择器的界面验收均未执行。
- 动态 ETA 未计入绕路、开门、负重和撤离读秒。零散日志版本的结束标记、战局重连与 OCR 识别率仍需实局验证。
