# 任务系统与本图要带改造

分支 `burst/20261220-tasks`，起点 `8e547b01`。下表列出报告提交前的全部本轮提交。未推送、未操作生产数据库、未重启服务、未委派代理。

## 验证

最终定向复核共 23 个测试文件，202 项通过，失败、跳过和取消均为 0。覆盖角色限制与仓库、AND/OR 和共享前置、罪证与事倍功半、可选目标、小队共享、三态参与和房间快照、攻略锚点、携带数量、查价与收集清单。未运行全量测试。

在当前工作树的 PowerShell 中复核时使用以下命令，临时变量仅需在测试进程生效。

```powershell
$env:TMP=$env:TEMP=$PWD.Path
node --test test/quest-profile.test.js test/quest-inventory.test.js test/hideout-levels.test.js test/quest-objective-scope.test.js test/quests.test.js test/quest-bring.test.js test/quest-bring-fixes.test.js test/mini-quest.test.js test/quest-participation.test.js test/quest-inventory-ui.test.js test/room-quests.test.js test/phase6-map-ui.test.js test/quest-planning.test.js test/library-collection.test.js test/library-collection-ipc.test.js test/quest-requirements.test.js test/quest-prereq-closure.test.js test/quest-privacy.test.js test/settings-live.test.js test/quest-carry-view.test.js test/quest-carry.test.js test/quest-inventory-main.test.js test/ocr-inventory-cache.test.js
```

## 本地提交与分批核验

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

## 交付口径与未完事项

- 未设置角色时采用白边、USEC。PvE 和 PvP 独立，PvPS 沿用 PvP 阵营。仓库使用有效等级保底，切回白边恢复原记录。
- 按本地攻略标注补入 12 个黑边专属任务和 2 个阵营任务。已补入 Reshala、Shturman 两个指定共享击杀目标。未逐条核验其他未标注的专属或共享条件。
- 任务清单同级优先显示带√需求。无法关联任务 ID 的普通需求归入远期，不显示推测的前置数。背包估价沿用独立保护设置。
- 钥匙按全队共享，消耗品按成员的实际携带数核算。旧版仅有勾选记录时视为该成员已带齐。未做真实多客户端混合版本、重连与迟加入联调。
- 仅做定向单元测试和文件检查。未启动 Electron 或操作界面，实际布局、图片加载后的滚动位置、剪贴板与游戏内表现未做真机验收。

## 边界偏差

前期运行既有测试时未重定向系统临时目录，测试在工作树外写入了临时样本。其中旧补录用例会在系统临时目录留下 `qpatch-*` 样本。未到工作树外检查或清理。后续测试将 TMP 和 TEMP 指向当前工作树，补录用例改为在项目内创建样本并在结束后自动清理，已清除本轮工作树内的已知临时样本。
