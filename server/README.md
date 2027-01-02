# 林瞳阳地图 (SunMap) 房间服务端 2.9.6

服务名和 `/healthz` 返回的 `name` 为 `sunmap-server`。迁移时请同步修改镜像地址和依赖服务名的监控规则，保留原有数据卷、房间配置及端口。协议与标注格式不变。

2.9.6 支持在同一房间内临时分队。默认同队，队名随房间同步，用于主地图筛选。分队不改变共享权限，原有服务端隔离配置照常生效。主动离房会清除队名，断线重连保留。旧客户端仍可使用原有房间功能。

2.9.4 新增 `hideout-levels`、`quest-edit` 和 `personal-route`。队友可共享藏身处设施等级，队长可在成员授权范围内调整共享任务。队员脱离跟随后，可让队长看到个人路线。使用这些功能时，队长和队员均需更新客户端。

2.9.3 新增 `quest-locations`。开启任务共享后，本图的剧情阶段、行动撤离目标和搜集物品按标识同步，地图位置由客户端本地解析。旧版客户端可继续共享支线。

2.9.2 新增 `carry-request`。开启任务共享后，队员可从当前任务和藏身处缺口提出代带需求并指定数量。旧版服务端仍可使用已有的携带清单。

2.9.1 支持队长申请、设定默认队长和按成员 ID 分队，详见小队配置。

2.9.0 新增 `member-mark`。启用任务共享时，可通过 `raid-context` 同步一位自定义队号，迟加入的成员也能看到。关闭任务共享时撤回队号，旧服务端继续使用自动编号。

2.8.0 新增 `share-status`。客户端在收到服务端能力后上报位置和任务两项共享是否可用。服务端通过 `peer-sharing` 通知队友，迟加入者从成员快照取得状态。该消息不包含口令、本地设置或隐私开关的具体原因。关闭共享会撤回相关数据和路线。旧客户端继续使用原协议，未收到状态时显示未知。

每队临时开服可直接在客户端「设置 → 房间联机 → 创建房间」启动并加入。选网卡只更改邀请内容，默认监听全部 IPv4 地址。邀请不含口令。服务端只见到房间标识的摘要，房间号或口令不同可能进入两个独立房间。请使用可信网络，跨公网优先使用受保护的网络或带 TLS 的反向代理。

2.7.0 新增 `room-leader`。最先加入且支持路线的在线成员担任队长，统一管理报点和顺路。队长可移交，断线后按入房顺序递补，重新加入不会抢回权限。变更时撤回旧路线和临时报点。全员都是旧客户端时由首位成员管理报点。旧字段 `hostId` 始终等于 `leaderId`。关闭位置或任务共享会撤回路线。藏身处需求独立开关，按游戏模式区分。离房时服务端清除在线快照，客户端可保留离线副本。

支持 `hideout-levels` 时，`hideout-needs` 可附当前模式的设施等级，材料列表允许为空。旧服仍只发送材料。关闭共享发送 `null`，在线客户端同步清除该成员在当前房间的藏身处记录。

协议 v2。服务端通过 WebSocket 同步位置、手绘标注、报点、撤离状态和任务计划。无需账号或数据库。客户端截图、物品识图过程和原始游戏日志留在本机。

新版客户端通过 `welcome.caps` 协商 `quest-plan`。启用任务共享后，`quests` 整份覆盖已选任务 ID 和可选的 `plan`，包含地图、暂不显示的目标 ID、已带钥匙组和物品 ID。服务端给在线成员发送 `peer-quests`，迟到成员从 `welcome.peers` 获得快照。清空、退出和断线都会撤掉旧计划。手绘标注可选持久化，任务计划始终只保存在内存。

2.5.3 新增 `quest-assist` 能力。打开任务共享后，即使自己没有共享的任务，也可以给队友代带物品。此时服务端只转发代带记录，隐藏目标和个人已带清单留在本机。连接不支持该能力的旧服时，客户端会在自己没有共享任务时标出「我代带（仅本机）」。

升级前保存现有部署参数、房间标注卷和反向代理配置。使用仓库中的 Compose 配置时，在仓库根运行 `docker compose -f server/docker-compose.yml up -d --pull always room`。检查 `/healthz` 的版本并让客户端重新入房。Docker 版本标签对应服务端版本，Windows 单文件服务端附在客户端 Release 中。

## 一分钟起服务

**方式 A：docker compose（推荐，Linux/NAS/软路由）**

```bash
cd server
docker compose up -d          # 起
docker compose logs -f        # 看日志
docker compose down           # 停
```

**方式 B：一条 docker run**

```bash
docker run -d --name tarkov-room -p 8787:8787 --restart unless-stopped \
  ghcr.io/sunlrikka/sunmap-server:2.9.6
```

**方式 C：Windows 单文件 exe（不想装 Node / Docker 就用这个）**

从 [Releases](https://github.com/SunLRikka/SunMap/releases/latest) 下载
`sunmap-server-<版本>-win-x64.exe`（约 82MB，Node SEA 打出来的单文件，**双击就能开**），
或者自己构建：

```powershell
npm ci
npm --prefix server ci
npm run dist:server         # -> dist-server\sunmap-server-<版本>-win-x64.exe（自带启动自检）
node tools/verify-server-exe.js   # 端到端验收：真起 exe + 两个真客户端走一遍联机
```

双击启动后，窗口里会**直接打印该填什么**：

```
  林瞳阳地图 · 房间服务端 v2.9.6（协议 v2）
  正在监听：0.0.0.0:8787
  客户端「设置 → 房间（联机）」里填：
      服务器地址 = 192.168.31.101   （以太网）  端口 = 8787
  健康检查 http://127.0.0.1:8787/healthz    状态页 http://127.0.0.1:8787/
```

命令行开关（等价的环境变量写在括号里，优先级：**命令行 > 环境变量 > 默认值**）：

```powershell
.\sunmap-server-2.9.6-win-x64.exe                      # 默认 0.0.0.0:8787，纯内存
.\sunmap-server-2.9.6-win-x64.exe --port 9000          # 换端口
.\sunmap-server-2.9.6-win-x64.exe --persist --data-dir D:\room-annos   # 标注落盘，重启不丢
.\sunmap-server-2.9.6-win-x64.exe --max-room-peers 8 --log-level debug
.\sunmap-server-2.9.6-win-x64.exe --help               # 全部开关
```

| 开关 | 环境变量 | 默认 | 说明 |
|---|---|---|---|
| `--host` | `HOST` | `0.0.0.0` | 监听地址 |
| `--port` | `PORT` | `8787` | 监听端口（`0` = 让系统挑一个空闲端口） |
| `--max-room-peers` | `MAX_ROOM_PEERS` | `16` | 单房间人数上限 |
| `--room-ttl` | `ROOM_TTL` | `600` | 房间空了以后保留多少秒 |
| `--max-conn-per-ip` | `MAX_CONN_PER_IP` | `8` | 单 IP 并发连接上限 |
| `--max-annos-per-room` | `MAX_ANNOS_PER_ROOM` | `2000` | 单房间标注总数上限 |
| `--pos-min-interval-ms` | `POS_MIN_INTERVAL_MS` | `200` | 位置消息最小间隔 |
| `--save-debounce-ms` | `SAVE_DEBOUNCE_MS` | `5000` | 落盘防抖 |
| `--persist` | `PERSIST=1` | 关 | 标注落盘（纯内存 vs 重启不丢） |
| `--data-dir` | `DATA_DIR` | `/data`（Windows 上建议自己指定，例如 `D:\room-annos`） | 落盘目录 |
| `--log-level` | `LOG_LEVEL` | `info` | `error`/`warn`/`info`/`debug` |
| `--public-status` / `--public-status=0` | `PUBLIC_STATUS=0` | 开 | 匿名状态页 |
| `--trust-proxy` | `TRUST_PROXY=1` | 关 | 反代时按 `X-Forwarded-For` 限流 |

> - 端口要放行：队友连不进来，先看 Windows 防火墙（第一次启动会弹"允许访问"）或云安全组
> - 这个 exe 是**未签名**的：SmartScreen 提示"未知发布者"时选"仍要运行"
> - 停止：按 `Ctrl+C`；双击启动的话直接关掉那个黑窗口
> - 它就是个普通进程：想开机自启就丢进"启动"文件夹或做成任务计划（不需要管理员权限）

**方式 D：不用 docker，直接用 Node 裸跑**

```bash
cd server
npm ci --omit=dev
PORT=8787 node server.js                 # 也支持命令行： node server.js --port 8787 --persist
```

起来之后：

```bash
curl http://127.0.0.1:8787/healthz
# {"ok":true,"name":"sunmap-server","ver":"2.9.6","proto":2,"uptime":3,"rooms":0,"peers":0,...}
```

浏览器打开 `http://<服务器IP>:8787/` 能看到一行纯文本状态（房间数、在线人数、内存占用，**不含任何房间标识**）。

## 客户端怎么连

客户端顶栏 **设置 → 房间（联机）**：

| 字段 | 说明 |
|---|---|
| 服务器地址 | 这台机器的内网 IP 或域名，例如 `192.168.1.10`；填了 `http://` 也会被自动去掉 |
| 端口 | 默认 `8787` |
| 房间号 | 你们自己商量的暗号（建议 6–8 位随机字符），知道房间号的人就能进 |
| 口令 | 可选。填了以后房间号+口令一起哈希，等于多一层 |
| 昵称 | 地图上会用**昵称第一个字**加上朝向箭头画出你；同一昵称不冲突，会带短 id 区分 |

点「测试连接」会请求 `/healthz`，能看到协议版本对不对；再点「加入房间」才开始连。

> 端口要放行：Windows 防火墙 / 云服务器安全组都要允许 8787（或你自己映射的端口）。

## 环境变量

| 变量 | 默认 | 说明 |
|---|---|---|
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `8787` | 监听端口 |
| `MAX_ROOM_PEERS` | `16` | 单房间人数上限 |
| `ROOM_SQUADS_JSON` | 空 | 按房间标识配置小队和默认队长，示例见下节 |
| `ROOM_TTL` | `600` | 房间空了以后在内存里保留多少秒（0 = 立刻回收） |
| `MAX_CONN_PER_IP` | `8` | 单 IP 并发连接上限（防一个人开一堆连接） |
| `MAX_ANNOS_PER_ROOM` | `2000` | 单房间标注总数上限 |
| `POS_MIN_INTERVAL_MS` | `200` | 位置消息最小间隔，更密的直接丢 |
| `PERSIST` | `0` | `1` = 标注落盘（重启不丢） |
| `DATA_DIR` | `/data` | 落盘目录（`PERSIST=1` 时用） |
| `PUBLIC_STATUS` | `1` | `0` = 关掉匿名状态页（只留 `/healthz`） |
| `TRUST_PROXY` | `0` | `1` = 按 `X-Forwarded-For` 第一段识别客户端 IP（反代时打开） |
| `LOG_LEVEL` | `info` | `error` / `warn` / `info` / `debug` |

## 小队和默认队长（可选）

队员可申请成为队长，也可以撤回申请。队长可以同意、拒绝或直接移交给支持路线的在线队员。申请人断线或连接被替换时清除本人的申请。更换队长时清空全部申请、原路线和临时报点。旧客户端仍可按原协议加入。

### 队长调整共享任务

支持 `quest-edit` 的房间允许队员在「设置 → 房间联机 → 位置、任务与物品共享」关闭代改。新版客户端默认同意，关闭任务共享也会撤回授权。旧客户端未声明能力时保持只读。

队长可调整已接公共任务及其子目标的本局参与、跨局暂停和恢复。勾选和撤销子目标完成还要求林瞳阳的成员 ID 与 Ed25519 签名同时通过校验。安装包只包含公钥和成员 ID 的摘要。本人换机时需同时迁移原有成员 ID 和私钥 `SunMap_data/leader-identity.pem`，请勿将私钥发给队友或打进部署包。

每份授权只发给当前小队的队长。服务端按连接、队长身份和单次令牌转发，队员端再次验签并核对本局、模式和任务。停用共享、离线和移交会使原授权失效。服务端不落盘保存这些授权和进度。

### 配置示例

服务端启动时读取 `ROOM_SQUADS_JSON`。下面的示例给第一个房间只设默认队长，给第二个房间划分两个独立小队。示例中的房间标识和成员 ID 均为虚构值。

```json
{
  "0123456789abcdef0123456789abcdef": {
    "defaultLeaderId": "peerAlpha"
  },
  "fedcba9876543210fedcba9876543210": {
    "defaultLeaderId": "peerBravo",
    "squads": [
      { "name": "一队", "members": ["peerCharlie", "peerDelta"], "defaultLeaderId": "peerCharlie" },
      { "name": "二队", "members": ["peerEcho", "peerFoxtrot"] }
    ]
  }
}
```

- 顶层键使用客户端发送的房间标识 `roomKey`。成员使用客户端的稳定 `peerId`（协议里的 `pid`，4 至 40 位英文字母、数字、下划线或短横线），改昵称不影响分组。房间号或口令变化会改变房间标识。
- 未配置的房间沿用原规则。未分组者留在原组，顶层 `defaultLeaderId` 只对原组生效。各队的 `defaultLeaderId` 可省略，填写时必须在该队 `members` 中。一个成员只能属于一组，队名在同一房间内须唯一且不超过 32 个字符。配置不合法将终止启动。
- 各组独立选举并同步队员、位置、任务、路线、标注、报点和藏身处需求。原组沿用旧标注文件，小队标注按房间标识和队名分别保存，改队名后不会自动迁移。人数上限按整个房间合计。健康检查中的房间数按独立组统计。
- 默认队长未上线时按原规则递补。支持路线的默认队长迟到会自动接任。若已手动移交，接任者在线期间默认队长重新加入也不会抢回权限。接任者离线后重新优先选择在线的默认队长。

请把真实配置放在仓库外，限制文件读取权限。房间标识可用于加入房间，成员 ID 由客户端提供，仅适用于可信队友间的分组。对公网部署仍需保护网络入口。不要把配置、渲染后的 Compose 内容或真实成员标识贴到公开日志。

Docker Compose 可在私有环境文件中将上述 JSON 压成一行，例如 `ROOM_SQUADS_JSON='{"0123456789abcdef0123456789abcdef":{"defaultLeaderId":"peerAlpha"}}'`。在仓库根目录运行 `docker compose --env-file /etc/sunmap/room.env -f server/docker-compose.yml up -d room`。Windows 单文件服务端可在启动前用 PowerShell 设置 `$env:ROOM_SQUADS_JSON = Get-Content -Raw -Encoding UTF8 'D:\private\room-squads.json'`。修改后重建容器或重启服务端生效。

## 落盘（可选）

默认纯内存：容器重启，房间里的标注就没了（每个人本地还有自己那份，不影响自己看）。
想让房间的标注跨重启保留：

```yaml
environment:
  PERSIST: "1"
volumes:
  - room-data:/data
```

- 每个房间一个文件：`/data/<房间标识>.json`，**先写 .tmp 再 rename**，断电不会留半个 JSON
- 写入有 5 秒防抖；`SIGTERM` / `SIGINT` 时会立刻 flush
- bind mount（不用命名卷）时记得让容器用户 `1000:1000` 有写权限，否则日志里会出现"落盘失败"

## 公网部署（wss）

默认是明文 `ws://`：**内网/自建服务器完全够用**，公网建议套一层反代上 `wss://`（客户端填 `wss://` 地址时会自动用加密连接）。

nginx：

```nginx
location /ws {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 300s;   # 心跳是 30s，别让反代提前掐断
}
location /healthz {
    proxy_pass http://127.0.0.1:8787;
}
```

Caddy：

```
room.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

使用宿主机上的 HTTPS 反代时，将 Compose 端口映射改为 `127.0.0.1:8787:8787`，让房间容器使用项目独立的 Compose 网络，并设置 `PUBLIC_STATUS=0` 关闭匿名状态页。仅当客户端必须经过受信任的反代、且反代会覆盖客户端传入的 `X-Forwarded-For` 时，才设置 `TRUST_PROXY=1`，让服务端按实际来源 IP 限流。

房间镜像以非 root 用户运行。公网部署可在 Compose 中启用 `read_only: true`、`cap_drop: [ALL]` 和 `security_opt: [no-new-privileges:true]`。启用标注持久化时，给 `/data` 单独挂载可写数据卷。选定版本或镜像摘要后再升级，避免自动跟随 `latest` 替换正在运行的修补镜像。

## 协议速查（v2）

文本帧 JSON。连接 `ws://<host>:<port>/ws`，**第一帧必须是 `hello`**，房间标识不在 URL 里
（所以反代的 access log 也记不到房间号）。

| 方向 | 消息 |
|---|---|
| ↑ | `hello{v:2,room,nick,pid}` |
| ↑ | `map{map}` — 我在哪张图（换图/进图各一次） |
| ↑ | `pos{map,x,y,z,hdg,ts,trail?}` — 定位（按了截图键才有新位置） |
| ↑ | `anno{op:"add"\|"del",map,id,kind,color,width,pts}` — `kind` 取 `pen/path/line/arrow/ellipse/rect` |
| ↑ | `quests{ids:[...],plan?}` — 我勾选的任务 id（**整份覆盖**，最多 200 个；空数组清空本人的任务，仍可附带代带记录。服务端不认识任务内容，只校验+转发） |
| ↑ | `newraid` — 我开新一局了（上一局的定位作废；不带字段） |
| ↑ | `ping` |
| ↑ | `raid-context{extracts?,memberColor?}` — 仅在 `caps` 含 `raid-context` 时发。`extracts` 为当前地图可用点 ID（最多 64 个），空数组表示已识别且无可用点。`null` 清除对应字段。 |
| ↑ | `callout{op:"set",callout}` / `callout{op:"del",id}` — 仅在 `caps` 含 `callouts` 时可用。每条包含 `id,map,name,x,y,z`，可选 `floor,target`。队长连接每秒最多 12 次操作，单房间最多 48 条。 |
| ↑ | `route{op:"request"\|"cancel"}` — 服务端声明 `leader-request` 时可申请或撤回。申请人以当前连接为准。 |
| ↑ | `route{op:"personal",leader,route}` — 双端在握手中声明 `personalRouteCap` 且队员同时共享位置和任务时，仅向现任队长发送独立路线。恢复跟随时用 `null` 撤回。 |
| ↓ | `peer-route{id,route}` — 仅队长收到，发送人取连接身份。换图、开新局、关闭任一共享或离房时清除。服务端不存路线副本，重连或移交后由独立规划的队员重新发送。 |
| ↑ | `route{op:"decline"\|"transfer",target}` — 仅队长可以拒绝申请、批准或直接移交。批准和直接移交均使用 `transfer`。 |
| ↓ | `welcome{proto,ver,caps,self,peers[],annos{},quests{},hostId?,callouts?,leaderId,squadRoute,leaderRequests[],squadName,defaultLeaderId}` — 进房快照 |
| ↓ | `room-route{leaderId,squadRoute,leaderRequests[],squadName,defaultLeaderId}` — 当前组的队长、路线、申请人 ID 列表、组名和默认队长。原组名称为空，未设默认队长时其 ID 为 `null`。 |
| ↓ | `room-callouts{hostId,callouts[]}` — 当前队长及全量报点。队长离场或连接被顶替后会清空。报点只保存在房间内存。 |
| ↓ | `peer-join{peer}` / `peer-left{id}` |
| ↓ | `peer-map{id,map}` — `peer-*` 系列都**不回给本人**，只表示"别人的状态变了" |
| ↓ | `peer-pos{id,map,x,y,z,hdg,ts,trail?}` |
| ↓ | `peer-reset{id}` — 他开新一局了：把他之前的点抹掉（`newraid` 的转达） |
| ↓ | `peer-raid-context{id,extracts?,memberColor?}` — 成员上下文增量。进房时 `peers[]` 可带这两个字段。换图及新局会清除撤离列表，成员颜色保留。 |
| ↓ | `peer-quests{id,ids,plan?}` — 他改了勾选（整份；空数组表示本人没有共享任务，仍可有代带记录） |
| ↓ | `anno{op,map,id,...,owner}` — 含回显给发送者 |
| ↓ | `pong{now}` / `err{code,msg}` |

> 老版本客户端/服务端不认识 `newraid`/`peer-reset`/`ellipse`/`quests`：服务端对未知消息类型**静默忽略**
> （不会报错也不会断连），未知 `kind` 的笔画会被丢掉。协议大版本 `PROTO` 仍然是 2，
> 所以混用版本不会互相拒连；想拿到"新局清队友残留 + 椭圆标注同步 + 共享勾选任务 + 本次不去 + 我已带"的完整效果，
> 请把两端都更新。**加能力走 `welcome.caps`，不升 `PROTO`**：客户端只会发两端都声明过的能力，
> 新客户端连接老服务端时仍可使用本地报点。只有服务端声明 `callouts` 才会同步队长报点。队长进房时自动共享最近保存的最多 48 条，房内编辑自动同步。

`err` 的 `code`：`bad-version` / `bad-room` / `need-hello` / `room-full` / `too-large` / `bad-json` / `rate-limit` / `anno-limit` / `replaced`。

房间标识 = `sha256(房间号 + "\0" + 口令)` 的前 32 位十六进制。客户端和服务端各有一份实现，
`server/test/protocol.test.js` 会交叉校验 —— 改算法时两边必须同时改。

## 测试

```bash
cd server
npm ci
npm test          # 协议、任务快照、真实 WebSocket、命令行参数与容器配置
```

根目录下等价的一条命令：

```bash
npm run test:server     # 只跑服务端
npm run test:all        # 客户端 + 服务端
node tools/verify-server-image.js   # 不用 Docker 也能验镜像内容（照 Dockerfile 复刻文件集 + 跑健康检查原命令）
npm run dist:server                 # 打 Windows 单文件 exe（Node SEA，自带 --version/--help/真起服务的自检）
node tools/verify-server-exe.js     # exe 的端到端验收（起 exe + 两个真客户端走一遍联机）
```

CI（`.github/workflows/server.yml`）里两条交付路径都会构建：

- `image` job：Docker 镜像推到 `ghcr.io/sunlrikka/sunmap-server`（`main` → `:latest` 与 `:sha-xxxxxxx`；tag → 客户端版本及服务端版本标签）
- `win-exe` job：Windows 单文件 exe（Node SEA）→ 作为 Actions artifact 上传；
  推 tag 时会**挂到同一个 GitHub Release**（文件名 `sunmap-server-<版本>-win-x64.exe`）

## 目录

```
server/
├─ server.js             HTTP + WebSocket + 房间表 + 命令行参数/启动横幅（约 700 行）
├─ protocol.js           纯函数：房间号、帧解析、位置/标注校验
├─ test/                 单测 + 集成测试（含命令行参数）
├─ Dockerfile            node:22-alpine，非 root，自带 HEALTHCHECK
├─ docker-compose.yml    一条命令起服务
└─ package.json          唯一依赖 ws
```

Windows 单文件 exe 的构建脚本在仓库根部：`tools/make-server-exe.js`（esbuild 打包 → SEA blob →
注入 node.exe），产物落在 `dist-server/`（已 gitignore）。
