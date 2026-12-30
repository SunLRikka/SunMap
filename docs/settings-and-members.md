# 设置与队员选择

## 设置入口

`renderer/map.html` 中每个 `data-settings-page` 对应一个同名 `data-settings-panel`。按钮、搜索结果和引导使用同一个 `showSettingsPage()` 切页，保留表单、预览和即时保存行为。搜索支持 Ctrl+F、上下键、回车和 Esc。搜索只读标题与标签，不读取目录值、昵称或口令。新增控件优先用原生 `label`，惯用别名补在 `renderer/common/settings-discovery.js`。

| 用户入口 | 数据与动作 |
| --- | --- |
| 常用 | 游戏模式、功能开关、目录、截图、战局状态、任务、输入法与提醒。设置引导通向目录检查，战局与交易引导通向新功能。 |
| 战局与交易 | 组队选图、截图分流、撤离估时、S1 候选点、战局回顾、网络统计、交易账本。主地图通过 `sunmap-open-review` 打开回顾，资料库通过 `openLibrary({ tab: 'ledger' })` 打开账本。 |
| 快捷键、角色与档案、外观与资料库、地图显示、背包估值、房间联机 | 原页面负责各自的业务逻辑。搜索跳到原控件，不复制控件、不自动触发按钮。 |
| 危险操作 | 单独保留原有确认流程，搜索仅定位。 |

新增战局开关时，默认值登记在 `renderer/common/field-contract.js`，控件映射登记在 `renderer/common/settings-live.js` 的 `FIELD_SETTINGS`。它并入 `LIVE_FIELDS`，沿用 `bindLiveSettings()` 保存。`paintFieldSettings()` 负责打开窗口和同步跨窗配置，局部广播仅更新提供的键。分流开关不启用自动截图，战局记录和成交记录只在本机处理。

## 队员选择

`renderer/common/quest-members.js` 的 `bindMemberPickers()` 统一注册入口。`null` 表示全队并包含后来加入的队友。手选保存稳定的 `self`、`peer:<成员 ID>`，不依赖昵称、颜色和列表位置。暂时离线时保留选择，重新共享后恢复。没有可用成员时，带本人视角的入口回退到自己。

| 入口 | 选择与使用范围 |
| --- | --- |
| 本图要带 `qcarry-member` | `pickCarry` 决定清单。组队预选通过 `selection()` 只读同一份选择，与正式清单共用 `carryForMembers()`。进图核对、代带和持钥信息也按所选范围展示。全队核对保留无本人任务的代带贡献，明确关闭任务共享的成员排除。 |
| 顺路跟踪 `route-members` | `pickRoute` 决定路线目标，路线记忆通过 `selection()` 和 `restore()` 保存与恢复。 |
| 队友已接 `quest-peers` | `pickPeers` 仅列共享任务的队友。选人时启用队友筛选，跳转返回时保留手选。 |

`renderer/map.js` 的 `questMembers()` 组装成员，`changedTracking()` 同步更新任务栏、携带、当前核对窗和路线。新增入口须复用上述选择及刷新逻辑。房间名册、共享权限、队长管理和报点接收独立于本机任务选择。

单测覆盖 `settings-discovery`、`settings-live`、`settings-roundtrip`、`quest-members`、`quest-preflight`、`route-memory`。界面验收用 `settings-discovery`、`settings-preview`、`quest-share` 套件。
