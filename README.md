<img align="right" src="renderer/guide.png" width="128" alt="林瞳阳举着地图招手">

# 林瞳阳地图 (SunMap)

**[下载 Windows x64 免安装版](https://github.com/SunLRikka/SunMap/releases/latest)**　·　[升级与迁移](#更新与迁移)　·　[更新日志](CHANGELOG.md)　·　[反馈问题](https://github.com/SunLRikka/SunMap/issues)

《逃离塔科夫》的地图和任务助手。进局自动切图，按游戏截图键看自己在哪。出发前核对要带的钥匙和任务物品，局内跟队友规划顺路目标，捡到东西按 <kbd>F3</kbd> 看该留还是卖。

[![Build & Release (Windows)](https://github.com/SunLRikka/SunMap/actions/workflows/build.yml/badge.svg)](https://github.com/SunLRikka/SunMap/actions/workflows/build.yml)
[![License MITNC-1.0 + MIT](https://img.shields.io/badge/license-MITNC--1.0%20%2B%20MIT-blue.svg)](LICENSE)
[![爱发电](https://img.shields.io/badge/%E8%B5%9E%E5%8A%A9-%E7%88%B1%E5%8F%91%E7%94%B5-765C86.svg)](https://ifdian.net/a/SunLRikka)

**升级前**　3.2.3 起在「关于」检查更新。手动换目录或从 2.8.0 及更早版本升级，请先看[存档迁移步骤](#更新与迁移)，再启动新版。

## 第一局，先找到自己

1. **解压。** 在发布页的 Assets 选 `SunMap-版本号-win-x64.zip`，[核对 SHA-256](docs/地图与组队.md#校验下载包和保留截图) 后完整解压到可写的空文件夹，打开 `SunMap.exe`。
2. **核对目录。** 打开「设置 → 常用」。游戏日志用来切图和同步任务，截图目录用来定位。想保留游戏原图，请先关闭「自动删除已处理的截图」。
3. **进局定位。** 看到 <img src="docs/guide/position-status.png" width="97" alt="截图监听中"> 后，按一次**游戏内绑定的截图键**。地图上的箭头显示位置和朝向。每张游戏截图更新一次，系统截屏没有坐标。

点顶栏「教程」，选一节后点「带我操作」。也可以直接看[首次设置图解](docs/地图与组队.md#第一局先找到自己)。

### 局内速查

| 想做什么 | 先试这一步 | 图文手册 |
| --- | --- | --- |
| [进图找路](#地图上先看哪几个标记) | <kbd>F6</kbd> 开雷达，<kbd>F7</kbd> 开顺路，连按两次 <kbd>O</kbd> 看本局出口 | [按键与路线](docs/地图与组队.md#局内速查) |
| [做任务](#出发前核对任务和背包) | 在任务栏点任务名，看「本图要带」 | [勾选与备装](docs/任务与物资.md#本图要带) |
| [和队友分工](#和队友一起用) | 在「设置 → 房间联机」创建或加入房间 | [组队与共享](docs/地图与组队.md#和队友一起用) |
| [查价或留物资](#战局与交易) | 指向物品，等名称显示后按 <kbd>F3</kbd> | [查价与仓库](docs/任务与物资.md#f3-查价) |

快捷键默认只在游戏位于前台时响应。已改键或从旧版升级，请按「设置 → 快捷键」里的绑定操作。

## 地图上先看哪几个标记

<img align="right" src="docs/guide/map-area.png" width="246" alt="黄色任务区旁的绿色撤离图标，标注了付费和载具条件">

先找自己的箭头，再看**黄色任务区**和**绿色 PMC 撤离点**。点标记能看条件和参考图。点「加入顺路」把它排进任务路线，点「导航」只去这一处。

### 想看的标记被挤掉了？

在右侧图例勾选类别，再点图钉。金色强制显示，蓝色优先，灰色恢复自动避让。[找钥匙和调整图例](docs/地图与组队.md#想看的标记被挤掉了) · [切换底图和使用 3D](docs/地图与组队.md#卫星图和-3d)

### 分清撤离和转移

连按两次 <kbd>O</kbd>，等右上角的列表展开。**橙色的「前往…」会转去另一张地图。** 要结束本局，请核对撤离点名称、装备和付费条件。地图上有标记，仍要以游戏内本局开放情况为准。[看出口示例与撤离偏好](docs/地图与组队.md#分清撤离和转移)

## 出发前，核对任务和背包

海关「油料快车」标了四个位置，要带几个 MS2000 指示器？**带一个就够。** 四处任选一处。遇到多个备选点，按「本图要带」的数量备装。

游戏日志默认同步常规任务的接取、完成和失败。**「我已带」**用来分配物资，**「本局参与」**控制这局去哪，**「已完成」**会保存目标进度。暂时不去某处，取消「本局参与」即可。[查看任务与清单图解](docs/任务与物资.md#出发前核对任务和背包)

### 用截图补进度

先核对 PvE、常规 PvP 或赛季 PvP。缺少记录时，打开顶栏「截图识别」，在游戏里截图或手动导入。各页都支持边收集边识别，收齐后点「结束收集并核对」。手选原件会保留。[补任务、剧情、商人等级和库存](docs/任务与物资.md#用截图补进度)

## 和队友一起用

想看哪些任务能合作，先用任务栏的「小队共享」筛选，单人也能查。想看队友具体接了什么，加入房间后选「队友已接」。

房主打开「设置 → 房间联机」，点「创建房间」，启动并加入后复制邀请。队友在「加入房间」粘贴邀请，口令另发。加入后也能点「复制邀请」转发。新配置默认共享位置、轨迹、标注、勾选的任务和藏身处材料需求，只加入信任的房间。

在「本图要带」选队员，共用钥匙由一个人带，消耗品按人核对。房主退出桌面应用会停掉内嵌服务，移交队长不会迁移服务。[房间与队长规则](docs/地图与组队.md#和队友一起用) · [独立服务端](server/README.md)

## 战局与交易

先看 <kbd>F3</kbd> 的任务和设施缺口，再比较**商人回收价**和**跳蚤成交后到手的钱**。在资料库打开「手续费试算」，填入挂价和减免，就能看挂多少才追平商人。

> **举例**　按 2026-12-30 的 PvE 快照，耶格回收一瓶私酒给 88,000 ₽。假设挂 100,000 ₽ 成交，没有手续费减免时只到手 **82,096 ₽**。要追平耶格，至少得挂 105,740 ₽。实际报价、品相和商人解锁条件以游戏内为准。

- **备材料。** 打开「资料库 → 藏身处」，选设施查看下一级还差什么、哪些能买、约花多少。交幸运 Scav 垃圾箱前先清空，即使游戏里已经显示 1/1。[看懂备料清单](docs/任务与物资.md#藏身处备料)
- **看用途。** 任务交付和放置分开列，升级材料会标出哪些须在战局中找到。常规 PvP 和 PvE 还可查看设施运行消耗与仪式圈可替换的用料。[核对物资需求](docs/任务与物资.md#物品用途怎么读)
- **核对报价。** 资料库和 F3 详情里，跳蚤价下有点线时，悬停查看挂单量或扫描时间提示。挂价不保证成交。自己的成交记录在「资料库 → 跳蚤账本」，按原币种汇总。[价格依据和局限](docs/market-baseline.md)
- **回看战局。** 选择有定位截图的战局，核对当时附近的文件和容器。两张截图之间的行走路线不会补画。[战局回顾与点位反馈](docs/地图与组队.md#战局回顾与点位反馈)

### 1.4.0.0 第二赛季

赛季服跳蚤用欧元结算，资料库里的卢布价只供估值。升级保留旧赛季存档，切角色前先核对游戏模式和已有进度。[赛季撤离、文件与交易规则](docs/地图与组队.md#1400-第二赛季)

### 想让林瞳阳陪你捡宝？

在「关于」里开关陪伴、宝物庆祝和身体状态提示。[查看识别条件和 Boss 换装](docs/地图与组队.md#想让林瞳阳陪你捡宝)

## 更新与迁移

<img align="right" src="renderer/guides/success.png" width="104" alt="林瞳阳举手庆祝更新成功">

**更新客户端**　3.2.2 及更早的 3.x 版本从「设置」检查更新，3.2.3 起从「关于」检查更新。下载并校验完成后，点「重启并安装」并确认。

**回退版本**　先备份 `SunMap_data`，再打开「关于」→「回退版本」，选择旧版并下载。校验完成后确认目标版本，再重启软件。旧版可能无法读取新设置。

程序会自动选择可用的增量包，校验失败时改用完整 ZIP。请给下载和解压留足空间。手动下载只选 `.zip`，无需打开 `.delta`。

<details>
<summary>3.0.0 确认安装后没有重启</summary>

重新检查更新，确认目标版本至少为 **3.1.1**，再下载并安装。如果自动更新仍然失败，可按下方步骤手动安装并保留进度。

</details>

<details>
<summary>自动更新失败，怎样手动安装并保留进度？</summary>

1. 退出地图，备份原程序旁的整个 `SunMap_data`。原位置不可写时，存档可能在 `%APPDATA%\SunMap`。
2. 从[发布页](https://github.com/SunLRikka/SunMap/releases/latest)下载完整 ZIP，核对 SHA-256，解压到**新的空目录**。覆盖解压到旧目录可能继续启动旧版本。
3. 使用便携存档时，在首次启动前，把备份的 `SunMap_data` 复制到新 `SunMap.exe` 旁。核对版本、任务和标注后，再处理旧副本。

</details>

<details>
<summary>从 2.8.0 及更早版本迁移</summary>

首次跨版本迁移需要手动下载完整 ZIP。退出旧版，备份整个旧数据目录。解压到新文件夹，**首次启动前**把旧程序旁的 `*_data` 目录原样复制到新 `SunMap.exe` 旁，保留原目录名。曾使用系统目录保存配置的用户可直接启动。

首次启动会复制并校验设置、任务进度、标注、库存和本地存储，保留旧目录。已有的新档案优先。迁移失败时，请检查空间、写入权限和文件占用后重试。

</details>

## 遇到问题

| 现象 | 先试这一步 |
| --- | --- |
| 进局没切图 | 在「设置 → 常用」核对游戏日志目录。选到 Logs 这一层，确认里面有本次游戏会话，并检查底栏的日志连接状态。 |
| 任务没同步 | 先核对游戏模式。在「设置 → 常用 → 任务与剧情」确认「日志识别任务」开启，点「重新读取」。缺少旧通知时用截图补录。 |
| 切了图但没箭头 | 核对截图目录，确认是游戏生成的原始文件名，进局后重新截一张。 |
| 识图少了几行 | 等列表展开，移开遮挡的弹窗再试。反馈时附客户端版本、分辨率、地图和具体行号，图片请遮盖个人信息。 |
| 队友状态不同步 | 核对服务端版本、房间号、共享开关和当前地图，必要时重新入房。 |
| 查不到更新或下载中断 | 在「更新网络」切换系统代理、直连或手动代理。只填 HTTP 或 SOCKS5 地址和端口，不填账号密码。 |

地图、资料快照和文字识别可离线使用。更新、刷新资料或价格、加载点位参考图、加入房间时需要网络。更新代理只影响版本检查和下载。

**QQ 问题反馈群 `1132420060`** · 在 QQ 搜索群号加入，交流使用问题、反馈 Bug 和查看更新通知。

[构建和验证](docs/稳定版维护.md) · [服务端部署](server/README.md) · [提交问题](https://github.com/SunLRikka/SunMap/issues)

## 资料库与性能

资料库会复用最近看过的行情列表。换模式、改筛选或刷新报价时，会按新条件重建列表。打开「来源」只需读取物价快照，刷新后会释放上一份行情数据。[数据流和核验方法](docs/field-data.md) · [地图资源](docs/map-assets.md)

## 许可与数据来源

v3.6.3 后由 SunLRikka 持有版权的新增内容和修改部分适用 MITNC-1.0（MIT + NO CLAUDE）。已按 MIT 发布的代码和上游 MIT 代码继续适用 MIT。MITNC-1.0 排除 Anthropic 及条款列明的相关主体，允许其他使用者在遵守条款的前提下商用和再分发。独立用户仍可自行选择工具。详见[完整许可](LICENSE)和 [MITNC-1.0 原文](https://github.com/the-shop/mitnc/blob/main/LICENSE)。

地图和资料快照来自 [tarkov.dev](https://tarkov.dev) 与[逃离塔科夫中文 Wiki](https://www.eftarkov.com)。点位、名称与价格可能随游戏更新变化。游戏素材归 Battlestate Games 所有，攻略与截图归相应权利人所有。本工具与 Battlestate Games 无隶属关系。

海关圣诞树已按局内实测标在两栋宿舍楼之间的游乐场。海岸线、储备站的圣诞树搜索区参考 [Destructoid 赛季攻略](https://www.destructoid.com/all-christmas-tree-locations-in-escape-from-tarkov-season-2/) 和地图地标估算。虚线圈方便搜索，实际位置仍待局内确认。

3D 模型、材质、高清卫星图与补充容器数据按需读取自 [Tarkov Loot Map](https://tarkovlootmap.com/)。SunMap 自行实现渲染和缓存，安装包不包含这些远程资源。详见 [Redpred/tarkov-loot-map](https://github.com/Redpred/tarkov-loot-map) 的 [NOTICE](https://github.com/Redpred/tarkov-loot-map/blob/main/NOTICE)。上游 MIT 许可仅适用于其原创代码与文档。游戏模型、纹理和图像归 Battlestate Games 及相应权利人所有。容器参考数据涉及 Archangel / [SP-Tushonka](https://github.com/SP-Tushonka/server-csharp) 的 SPT 数据，沿用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 条款。

维护者可用 `node tools/check-task-wikis.js` 核对新任务。中文 Wiki 优先复用本地快照和共享缓存，半小时最多请求两次，间隔至少 30 秒。遇限流或过载至少暂停 6 小时，并遵守更长的 Retry-After。候选资料在 Actions 的 `task-wiki-check` 中保留 14 天，核对后随版本更新。客户端不会在游玩时抓取网页。

## 致谢 / Credits

SunMap 源自 [Aquamap](https://github.com/Watermiao1/Aquamap)。感谢 Aquamap 和上游项目 [tarkov-offline-map](https://github.com/NepPure/tarkov-offline-map) 的作者与贡献者开放源码，为林瞳阳地图的开发打下基础。

感谢 [tarkov.dev / The Hideout](https://tarkov.dev) 提供地图点位、任务、物品和市场资料，感谢 [tarkov-dev-svg-maps](https://github.com/the-hideout/tarkov-dev-svg-maps) 的矢量地图贡献者和 [kaedeori](https://member.kaedeori.com/) 的中文数据、地图瓦片、图标与赛季资料整理者。

感谢[逃离塔科夫中文 Wiki](https://www.eftarkov.com/) 的攻略、截图和剧情资料作者，[英文 Wiki](https://escapefromtarkov.fandom.com/wiki/Escape_from_Tarkov_Wiki) 的撤离资料贡献者，以及整理 [BTR 线路](https://www.eftarkov.com/btr)的 TarkovBTR 社区。感谢 [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) 和 [RapidOCR](https://github.com/RapidAI/RapidOCR) 等开源文字识别项目。游戏与相关素材权利归 Battlestate Games 和各自权利人所有。
