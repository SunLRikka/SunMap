# 林瞳阳地图从哪里来

林瞳阳地图（SunMap）基于 Watermiao1 的 [淼图（Aquamap）](https://github.com/Watermiao1/Aquamap) 继续开发。淼图的上游是 NepPure 的 [tarkov-offline-map](https://github.com/NepPure/tarkov-offline-map)。感谢两代项目的作者与贡献者公开源码。

**从上游继承了什么？** 在分支时，地图和图例、截图定位、日志同步任务、小地图、查价和房间联机等功能就已存在。熟悉淼图的玩家能沿用许多操作习惯。

**后来做了什么？** 以两人组队为例，出发前可以查看队友缺的材料，在「本图要带」里认领。进局后可以跟随队长的下一站，也可以走自己的路线。搜到物资时，背包估值会提示哪位队友需要它。离开战局后可以翻看截图，核对撤离记录。组队功能以双方开启的共享项和房间版本为准。

[任务与物资操作手册](任务与物资.md) · [地图与组队操作手册](地图与组队.md) · [版本更新日志](../CHANGELOG.md)

## 从源码核对沿革

<!-- history:start -->
两边最近的共同提交是 [`4b2e1985`](https://github.com/Watermiao1/Aquamap/commit/4b2e19854e4a23c4106a729d59fb7bc9242bb3a7)，其中 [package.json](https://github.com/Watermiao1/Aquamap/blob/4b2e19854e4a23c4106a729d59fb7bc9242bb3a7/package.json) 标注版本 2.6.7。两个仓库有重名的版本标签，核对时以提交为准。

本次对照淼图 [`5daa63d9`](https://github.com/Watermiao1/Aquamap/commit/5daa63d96145ae78a68b22563c1c739e583273aa) 和 SunMap [v4.0.2](https://github.com/SunLRikka/SunMap/tree/01fc2f1695abbe810bd28216368bb0ed62e602b0)。淼图快照相对共同起点只修改了 README。SunMap 分支有 **275 条非合并提交**和 **70 个客户端版本标签**。[在 GitHub 查看差异](https://github.com/SunLRikka/SunMap/compare/4b2e19854e4a23c4106a729d59fb7bc9242bb3a7...01fc2f1695abbe810bd28216368bb0ed62e602b0)

| SunMap 版本 | 部分开发记录 | 查看提交 |
| --- | --- | --- |
| [v2.7.0](https://github.com/SunLRikka/SunMap/tree/v2.7.0) | 按本图任务目标规划顺路路线，加入背包单格估值 | [`e12f1e33`](https://github.com/SunLRikka/SunMap/commit/e12f1e33e8e5f5f03d010cf2005ba24925bb1c48) |
| [v2.7.0](https://github.com/SunLRikka/SunMap/tree/v2.7.0) | 将文字识别引擎切换到 ONNX Runtime | [`f8804748`](https://github.com/SunLRikka/SunMap/commit/f8804748f7b1b6152dd76ac53ad6ad56c434e936) |
| [v3.0.0](https://github.com/SunLRikka/SunMap/tree/v3.0.0) | 更名为林瞳阳地图，支持迁移旧版存档 | [`d73c5268`](https://github.com/SunLRikka/SunMap/commit/d73c5268ab386a266b05776993771fe16e812f95) |
| [v3.6.4](https://github.com/SunLRikka/SunMap/tree/v3.6.4) | 增加分节教程、混合截图核对和跨筛选任务搜索 | [`01f7809d`](https://github.com/SunLRikka/SunMap/commit/01f7809d08a0aaeb3db01564f552658cff4c7bee) |
| [v3.8.2](https://github.com/SunLRikka/SunMap/tree/v3.8.2) | 加入战局回顾，统一队员选择入口 | [`90e6efb2`](https://github.com/SunLRikka/SunMap/commit/90e6efb2db5e493cc6fb1d0483ef2e4068d07fdc) |
| [v4.0.1](https://github.com/SunLRikka/SunMap/tree/v4.0.1) | 支持独立查看战局回顾，统计撤离与阵亡 | [`da7f5b83`](https://github.com/SunLRikka/SunMap/commit/da7f5b835654fddaa76820570ffe86ab902a264a) |
| [v4.0.2](https://github.com/SunLRikka/SunMap/tree/v4.0.2) | 共享藏身处等级，在背包估值中提示队友需求 | [`472a1e2d`](https://github.com/SunLRikka/SunMap/commit/472a1e2de5547cf0f03ee5cffc46c384449f246d) |
| [v4.0.2](https://github.com/SunLRikka/SunMap/tree/v4.0.2) | 指定下一站，队员可与队长共享个人路线 | [`0eb1c82e`](https://github.com/SunLRikka/SunMap/commit/0eb1c82e622d70d3fed526a1ab47d29e7e444272) |
<!-- history:end -->

早期分支曾沿用 AquaMap 名称。更名和后续更新都保留在同一条提交历史里。表中版本取自本仓库包含该改动的首个客户端版本标签。提交数包含修复、测试、文档等工作，不代表原创比例或功能独占情况。

## 复核方式

在含完整历史和客户端标签的 SunMap 仓库中运行以下命令。只取淼图分支的提交，避免引入与本仓库同名的版本标签。

```sh
git fetch --no-tags https://github.com/Watermiao1/Aquamap.git main
node tools/project-history.js --check
```

脚本按上面的固定快照复算共同祖先、提交数量、版本与功能提交的关系，并核对每条记录涉及的源码路径。新版本的日常变化见更新日志。

## 署名和许可

上游 MIT 代码保留原许可。SunMap 后续修改的适用范围见 [LICENSE](../LICENSE)。底图、点位、攻略、游戏素材和识别模型各有来源，详见 [完整致谢](../README.md#致谢--credits)。SunMap 的维护、发布和问题反馈由本项目负责。
