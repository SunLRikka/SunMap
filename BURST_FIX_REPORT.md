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
