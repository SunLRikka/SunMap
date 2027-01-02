# 设置与队员选择

## 设置入口

窗口尺寸随可用屏幕限制，卡片开合只改变滚动范围。问号打开关于页对应的手册章节，关闭后回到原表单。房间预览按昵称、队号、位置与标注开关即时绘制，换房前的输入留在本地。只有点击加入或创建时才写入新连接信息。

服务端 2.9.6 的 room-team 表示同房间内的临时分队。队伍名经协议校验，成员按房间 ID 同步，未选队时均属默认队。仅看本队只影响主地图成员图层，保留原有各项勾选与全房间队号。队长权限、共享范围、服务端预配置的隔离小队均不随临时分队改变。

`renderer/map.html` 中每个 `data-settings-page` 对应一个同名 `data-settings-panel`。按钮、搜索结果和引导使用同一个 `showSettingsPage()` 切页，保留表单、预览和即时保存行为。搜索支持 Ctrl+F、上下键、回车和 Esc。搜索只读标题与标签，不读取目录值、昵称或口令。新增控件优先用原生 `label`，惯用别名补在 `renderer/common/settings-discovery.js`。

| 用户入口 | 数据与动作 |
| --- | --- |
| 常用 | 游戏模式、功能开关、目录、截图、战局状态、任务、输入法与提醒。设置引导通向目录检查，战局与交易引导通向新功能。 |
| 战局与交易 | 组队选图、截图分流、撤离估时、S1 候选点、战局回顾、网络统计、价格说明、交易账本。主地图通过 `sunmap-open-review` 打开回顾，资料库通过 `openLibrary({ tab: 'ledger' })` 打开账本。 |
| 快捷键、角色与档案、外观与资料库、地图显示、背包估值、房间联机 | 原页面负责各自的业务逻辑。搜索跳到原控件，不复制控件、不自动触发按钮。 |
| 危险操作 | 单独保留原有确认流程，搜索仅定位。 |

新增战局开关时，默认值登记在 `renderer/common/field-contract.js`，控件映射登记在 `renderer/common/settings-live.js` 的 `FIELD_SETTINGS`。它并入 `LIVE_FIELDS`，沿用 `bindLiveSettings()` 保存。`paintFieldSettings()` 负责打开窗口和同步跨窗配置，局部广播仅更新提供的键。分流开关不启用自动截图，战局记录和成交记录只在本机处理。

价格说明 `priceReasons` 默认开启，控制资料库物品、跳蚤账本与 F3 的[需求解释](market-baseline.md)。关闭时停止查询并清空后台模型。它独立于个人交易账本开关和「F3 查价显示」的精简选项。精简模式默认开启，在浮窗中点「详情」可临时展开。

## 队员选择

「本图要带位置」新配置默认 `top`，已选 `sidebar` 或 `raid` 继续沿用。顶部和侧栏共用同一张清单。数量、携带状态与需求队号放在图片外。

口头协作用的 ①②③④ 由 `roomMemberBadges()` 对全体在线成员 ID 去重排序生成，包含本人和关闭任务共享的队员。只显示允许共享且符合当前筛选的需求。房间成员不变时，各端在成员选择、共享钥匙、任务点和顺路中看到同一套队号。有人进出时会重新编号。选择和同步仍按成员 ID 处理。

`renderer/common/quest-members.js` 的 `bindMemberPickers()` 统一注册入口。`null` 表示全队并包含后来加入的队友。手选保存稳定的 `self`、`peer:<成员 ID>`，不依赖昵称、颜色和列表位置。暂时离线时保留选择，重新共享后恢复。没有可用成员时，带本人视角的入口回退到自己。

| 入口 | 选择与使用范围 |
| --- | --- |
| 本图要带 `qcarry-member` | `pickCarry` 决定清单。组队预选通过 `selection()` 只读同一份选择，与正式清单共用 `carryForMembers()`。进图核对、代带和持钥信息也按所选范围展示。全队核对保留无本人任务的代带贡献，明确关闭任务共享的成员排除。 |
| 顺路跟踪 `route-members` | `pickRoute` 决定路线目标，路线记忆通过 `selection()` 和 `restore()` 保存与恢复。 |
| 队友已接 `quest-peers` | `pickPeers` 仅列共享任务的队友。选人时启用队友筛选，跳转返回时保留手选。 |

`renderer/map.js` 的 `questMembers()` 组装成员，`changedTracking()` 同步更新任务栏、携带、当前核对窗和路线。新增入口须复用上述选择及刷新逻辑。房间名册、共享权限、队长管理和报点接收独立于本机任务选择。

单测覆盖 `settings-discovery`、`settings-live`、`settings-roundtrip`、`quest-members`、`quest-preflight`、`route-memory`。界面验收用 `settings-discovery`、`settings-preview`、`quest-share` 套件。
