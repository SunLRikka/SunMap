# 本地缺图清单

运行 `node tools/audit-images.js` 按当前快照和本地文件重建，`--check` 只核对清单。全程离线。按文件去重，检查文件是否存在及主要图片格式标识，不做逐像素解码。

| 资源 | 预期文件 | 已有 | 有意留空 | 待处理 |
|---|---:|---:|---:|---:|
| 赛季特质 | 56 | 33 | 0 | 23 |
| 藏身处 | 27 | 27 | 0 | 0 |
| 角色和技能 | 54 | 54 | 0 | 0 |
| 商人 | 15 | 15 | 0 | 0 |
| Boss | 26 | 26 | 0 | 0 |
| 物品小图和大图 | 11756 | 11756 | 0 | 0 |
| 物品原画 | 5148 | 5148 | 0 | 0 |
| 任务攻略和刷点 | 1368 | 1368 | 0 | 0 |
| 赛季文件 | 353 | 353 | 0 | 0 |
| 剧情步骤 | 409 | 409 | 0 | 0 |
| 剧情图标 | 10 | 10 | 0 | 0 |
| 地图底图 | 16 | 16 | 0 | 0 |
| 地图标记 | 85 | 85 | 0 | 0 |
| 地图瓦片 | 2480 | 2465 | 15 | 0 |
| 界面静态图片 | 116 | 116 | 0 | 0 |

地图按[地图资源核对](map-assets.md)的运行时引用统计，透明瓦片单列。物品含剧情及任务专用图，共图只计一次。界面静态图片覆盖 HTML、CSS 与渲染代码中的固定引用。换装由专用验收脚本另查。

## 待处理文件

| 资源 | 名称 | 状态 | 目标路径 |
|---|---|---|---|
| 赛季特质 | 窃格瓦拉 | 缺图 | `data/trait-icons/0394fd8ab7cd8d5a93720951.webp` |
| 赛季特质 | 开锁师傅 | 缺图 | `data/trait-icons/044f61f11d13e57fc32be589.webp` |
| 赛季特质 | 精神分裂 | 缺图 | `data/trait-icons/050c8f8d57fd950f5b3bc534.webp` |
| 赛季特质 | 高级藏身处 | 缺图 | `data/trait-icons/0e57072f8169df8bcc9f8ed6.webp` |
| 赛季特质 | 裁判施工队 | 缺图 | `data/trait-icons/12de4ff56337e4c101532447.webp` |
| 赛季特质 | 冷血动物 | 缺图 | `data/trait-icons/14a35eb5e64af4ab6025152a.webp` |
| 赛季特质 | 与Fence为敌 | 缺图 | `data/trait-icons/2274341eb1ad6eddba397568.webp` |
| 赛季特质 | 拍，拉，打！ | 缺图 | `data/trait-icons/3252d3ee59e664f779c7e803.webp` |
| 赛季特质 | 社恐 | 缺图 | `data/trait-icons/5805dab769084b4cb29efd1e.webp` |
| 赛季特质 | 喜新厌旧 | 缺图 | `data/trait-icons/587e7efb6a0d5d77b45e5ad5.webp` |
| 赛季特质 | 血流成河 | 缺图 | `data/trait-icons/6a60d3fcf23eae53e50f3781.webp` |
| 赛季特质 | 负重者 | 缺图 | `data/trait-icons/754d1b8ead642470ce178f68.webp` |
| 赛季特质 | 手忙脚乱 | 缺图 | `data/trait-icons/7f094ce93234342ada4c0c42.webp` |
| 赛季特质 | 白手起家 | 缺图 | `data/trait-icons/8c43b7eb49541dfa52422f5f.webp` |
| 赛季特质 | 手抖患者 | 缺图 | `data/trait-icons/8f59973b513635b6c8bd6dbc.webp` |
| 赛季特质 | 好兄弟带我走 | 缺图 | `data/trait-icons/9a09765c4af2af0f0c45c388.webp` |
| 赛季特质 | Peacekeeper保险 | 缺图 | `data/trait-icons/9f05f7eddbc00c5c17b31a4a.webp` |
| 赛季特质 | SCAV为何物 | 缺图 | `data/trait-icons/a8cadc2d7f4b087994bc1b4e.webp` |
| 赛季特质 | 社交恐怖分子 | 缺图 | `data/trait-icons/bcb20b46f424195999b694a1.webp` |
| 赛季特质 | 手搓仙人 | 缺图 | `data/trait-icons/cede411bf45ae93ad6dd7d83.webp` |
| 赛季特质 | 上船DDL | 缺图 | `data/trait-icons/d48cf9b7a55c3854bba3d4d0.webp` |
| 赛季特质 | 强化安全箱 | 缺图 | `data/trait-icons/e5ea11eb952ab1c223b388ac.webp` |
| 赛季特质 | 大嘴巴 | 缺图 | `data/trait-icons/ed077400189a445859c328b0.webp` |

## 共用图标

以下技能尚未绑定专属主图，沿用通用技能图标。可用 `python tools/export-profile-icons.py ../SPT --check` 核对原版图标表。

高级改装（AdvancedModding）、交换品（Barter）、自由贸易（Freetrading）、记忆（Memory）、匍匐移动（ProneMovement）、后坐力控制（RecoilControl）、狙击之力（Sniping）、武器改装（WeaponModding）。

## 维护

- 本地先运行 `node tools/audit-images.js --spt=../SPT`，按 SPT 的特质图片 ID 核对可补项。仅打印可复用来源，不按相似名称配图。
- 需要联网时单独运行 `node tools/fetch-library-icons.js`。仅取缺失的特质和设施图，默认尝试一条，`--limit=2` 最多两条。共用中文 Wiki 缓存和限流，404 七天内跳过，限流立即停止。不会覆盖已有文件，结束时重建清单。
- 物品和剧情使用 `node tools/fetch-item-icons.js`。地图、任务、赛季文件和剧情步骤由各自的维护脚本管理。客户端启动和日常刷价不会触发中文 Wiki 补图。
