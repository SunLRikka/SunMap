# 战局与交易的数据关系

「战局与交易」中的各项开关分别控制数据的读取或展示。默认值和进程间数据结构维护在 `renderer/common/field-contract.js`。控件与保存字段在 `renderer/common/settings-live.js` 的 `FIELD_SETTINGS` 中登记。新增入口先对照下表确定复用的数据和影响范围。

| 功能 | 读取与计算 | 展示和下游影响 |
| --- | --- | --- |
| 截图分流 | `main.js` 的 `copyQuestShot` 核实自动监听来源、时间和当前战局，`src/shot-classifier.js` 核实坐标、双体力条和任务画面特征 | 自动分类的后台预读和整批识别共用判断。其余尺寸、不确定画面、手选文件继续识别。关闭分流不改变截图设置 |
| 组队选图 | `src/squad-preview.js` 读取当前日志会话的组队推送，按地图 ID 和事件时间更新。旧通知、取消、换档、进局或十分钟过期时撤销 | `renderer/common/squad-preview.js` 复用任务、剧情、队员选择和清单。只预览需求，不写定位、勾选、已带、房间或路线 |
| 战局回顾 | `src/field-events.js` 以日志划分开局到回档或转移的时间段，关联文件名含坐标且修改时间相符的截图 | `renderer/common/field-review.js` 只列同层近点。玩家选择反馈后由 `field-review-points.js` 校验并按模式留在本机。分享内容见[点位反馈](point-feedback.md) |
| 网络统计 | 只取战局内最后一条有效统计的往返时间、丢包原值、发送和接收量，另计超时事件 | 回顾可单独开启网络视图。最近 30 局至少 3 局有延迟值才给中位数。缺记录显示空值 |
| 个人估时 | 按档保留明确的 PMC 战局。`renderer/common/travel-time.js` 用 60 秒以上连续赶路段，至少 2 局、5 段，间隔 0.2 至 12 秒，位移至少为折线路程的 85% | 地图与顺路优先使用本图第 20 至 80 百分位的个人速度估算。本图样本不足时回退到同模式个人速度，撤离提醒采用慢侧速度用时范围，动态提醒取较慢侧。120 米以内融合当前移动速度。切档清空，Scav 或样本不足时回退 |
| 价格说明 | `src/price-model.js` 用同模式的历史挂单、当前配方、任务与设施需求推算参照区间。`renderer/common/flea-market.js` 统一挂单筛选与手续费 | 资料库详情、账本和 F3 共用 `price:insight`。关闭说明后释放后台线程，不影响单件手续费试算和个人交易记录 |
| 跳蚤账本 | 按邮件摘要去重，按游戏档、物品 ID 和原币种统计。仅有成交推送、货币不明或混合的记录不记账 | `market-insights.js` 算价和用途，`market-insights-ui.js` 供资料库页签与物品详情复用。关闭后不读个人邮件，公开报价与用途仍可查看 |
| S1 参考 | `pass-documents.js` 读取两个赛季快照。水平距离和高度差均不超过 1.5 米时优先保留 S2。三维距离 1 米内且互为唯一最近点才关联旧图 | 主图、雷达、图例和回顾共用同一批候选。旧图标出拍摄赛季，不按旧类型填充 S2。旧点可独立关闭 |

## 玩家实测图库

在「关于 → 实测图库」手动安装或更新。首次收录立交桥、森林、海关三处圣诞树。点击对应点位，在详情中点图片可放大。安装和更新才访问 GitHub 上的 `SunLRikka/SunMap-Field`，与玩家自己的战局照片和反馈记录分开保存。删除图库后保留个人截图和文字指引。

图库按地图 ID 与 `fieldNotes.id` 匹配，同名点不共用。优先展示已有配图。下载时检查清单中的相对路径、文件大小和 SHA-256，所有文件校验通过才替换本机清单。看图时再次校验，损坏的图片可通过「更新图库」重新下载。启动时不检查远端。

维护者使用 `node tools/build-field-gallery.js` 从[本机行走证据](lock-rooms.md#本机行走证据)筛出候选。应逐张核对目标、地标及公开授权。原始索引、未选截图和轨迹仅留本机，交付内容限于 `manifest.json` 与所列 `images/` 原图。

## 数据边界

- `src/market-task-needs.js` 对任务需求按模式补入已核准的标记与藏物。账本与后台估价使用同一份补充规则，个人库存和任务进度仍从原始任务与档案读取。`renderer/common/market-demand.js` 统一按等级索引设施材料、判断派遣与献祭条件，市场快照更换后释放旧索引。
- `src/field-history.js` 在工作线程读应用日志。模式以事件毫秒时间确定，旧版只有单一已知网关才兜底。跨档、重连和时间交叠的定位不拼接。缺少完整边界不判断胜负。超过 32 MiB 的单个日志文件跳过并显示记录可能不全。
- `src/field-notes.js` 合并并发读取，按路径、功能和读取类型缓存一分钟。主图只取当前模式的战局，资料库按所选模式取成交，主进程单独使用速度摘要。跨窗响应需经过 `main.js` 的来源检查与 `preload.js` 的显式接口。开关变化不向房间广播日志或个人交易。
- 回顾与个人估时共用截图文件名和时间，均关闭时无需读取历史截图目录。要停止某项读取，可在「战局与交易」单独关闭。无需更改任务日志同步或开通服务。旧日志和原图按玩家自己的保留策略管理，清理原件后历史统计可能变化。
- 赛季根据日志版本推断，1.3 对应 S1，1.4 对应 S2。未知版本保留原始成交金额，不参与跨季估价。新赛季需同步更新版本映射、价格与配方基准、图层和测试，不能沿用当前对照。

## 修改与核验

[设置与队员选择](settings-and-members.md) 维护选人入口和同步范围。[市场快照](market-baseline.md) 维护数据来源与复核命令。[地图资源](map-assets.md) 维护图片引用和空白瓦片清单。大快照走脚本摘要，手工记录与抓取结果分开。

```powershell
node --test test/field-history.test.js test/field-review.test.js test/raid-shot-routing.test.js test/personal-eta.test.js test/squad-preview.test.js test/market-insights.test.js test/settings-discovery.test.js test/quest-members.test.js test/pass-documents.test.js
node tools/verify-all.js --only=settings-discovery,field-pipeline,field-review,market-insights,quest-share
```

界面核验使用临时目录和合成数据。改动工作线程的依赖时同步复核 `package.json` 的 `asarUnpack`。打包测试按清单提取模块并启动独立线程。

## 本地行走证据

在仓库根目录运行 `node tools/walk-evidence.js --watch`，前台每分钟增量扫描，Ctrl+C 结束。省略 --watch 只扫描一次，--recheck 从头复核。可通过 --logs 和 --shots 指定日志与截图目录。脚本只读取日志和截图文件名，不操作游戏。

记录仅保存在本机的 tmp-walk-evidence 目录。cache.json 用于增量扫描，walks.json 记录实测点和待复核的分层路径。相邻两张截图不能证明中间能直线穿过，候选折线需要复核门、危险区与高度后再引入导航数据。不要提交这两个文件。
