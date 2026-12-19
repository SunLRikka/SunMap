# 资料库、角色设施与截图识别重构

2026-12-20 · `burst/20261220-ui-arch` · 起点 `8e547b0`

## 交付内容

- 资料库与仪式圈共享深色、Wiki 浅色两套配色。「外观与资料库」支持即时预览和持久化，已打开的资料库通过配置广播更新。字号以根字号为基准，仪式圈档位和数值列重新排版。
- 设置、资料库和识别核对复用 `playerBar` 与 `mountHideoutGrid`。商人信任度用可点击的罗马数字角标。设施按 `HIDEOUT_ORDER` 排序，已建优先保留组内顺序。核对时区分跳过与归零。
- 五个截图识别分页由 `RECOGNITION_TABS` 生成。统一操作指引、状态底栏、后台完成条与离开守卫。任务和剧情共用作业槽，识别结果按实际分页核对。更新了 `AGENTS.md` 的复用规范和既有验收脚本。

## 验证

在 `876791e` 合并去重后运行 15 个定向测试文件。共 127 项，通过 127 项，失败 0 项，跳过 0 项，取消 0 项。`git diff --check 8e547b0 HEAD` 通过。报告写入前工作树干净，本轮无超过 1 MiB 的新增文件。

```powershell
$env:TEMP = $env:TMP = (Get-Location).Path
node --test test/library-appearance.test.js test/settings-live.test.js test/ritual-scan-deepening.test.js test/player-bar.test.js test/library-offer-unlocks.test.js test/player-state.test.js test/hideout-grid.test.js test/hideout-levels.test.js test/hideout-load-retry.test.js test/library-collection.test.js test/recognition-shell.test.js test/phase6-map-ui.test.js test/stash-shot.test.js test/quest-shot-ui.test.js test/ocr-scan-jobs.test.js
```

## 本地提交

- `15cee13` feat(资料库): 增加 Wiki 浅色主题与字号实时预览
- `09a86be` refactor(角色): 复用 PMC 与商人好感卡片
- `2704c70` refactor(藏身处): 共用设施顺序与等级网格
- `bc37b0d` refactor(截图识别): 统一五个分页的状态、底栏与离开守卫
- `4a86583` test(界面): 对齐共享底栏与设施卡片的验收选择器
- `58ea40d` fix(资料库): 统一深色预览与价格状态配色
- `876791e` fix(截图识别): 后台完成条避让当前批次

## 未完与验证边界

- 设施顺序依据仓库现有市场快照的 26 个设施建立。测试覆盖完整性、重排和新设施兜底。尚未逐项对照游戏当前底栏，无法确认实际顺序完全一致。
- 按本轮授权只做定向单测。未打开或操作 Electron 界面，实际窗口中的极端字号排版、跨窗同步、真实截图识别和悬浮条位置尚未实机验收。验收脚本只核对语法与选择器。
- 未执行全量测试、推送、线上服务重启或生产数据库操作。
