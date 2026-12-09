# 登山赛车 · JavaWeb 结课项目

一个 2D 物理赛车小游戏，但重点不在游戏本身，而在**它是一套完整的 Java Web 后端**：

- 车怎么动，是浏览器的物理引擎算的
- **能赚多少金币、车能升到几级、排第几名、这一局算不算数，全是服务端说了算**

前端把 `distance` 改成 99999 也没用，结算请求会被服务端拦下来。

![车库](screenshots/01-garage.png)
![游戏中](screenshots/02-game-running.png)
![排行榜](screenshots/03-rank.png)

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 后端 | Spring Boot 4.1 / Spring MVC / Spring Data JPA |
| 数据库 | H2 2.4（文件模式，零安装，改一行配置可切 MySQL） |
| 会话 | HttpSession + HandlerInterceptor |
| 物理 | [planck.js](https://piqnt.com/planck.js/) 1.4（Box2D 的 JS 移植，本地引入，不依赖 CDN） |
| 渲染 | 原生 Canvas 2D + 图片精灵 + 粒子（沙地/月面扬尘） |
| 界面 | 纯手写 CSS + 内联 SVG，无任何第三方 UI 素材 |
| 音效 | WebAudio 实时合成（引擎、金币、加油、撞击），仓库里不带音频文件 |
| 美术 | 全部为 AI 生成 + 程序化处理（`tools/prepare-art.py`），仓库内没有任何第三方素材 |
| 前端 | 原生 HTML/CSS/JS，无构建工具 |

## 快速开始

```bash
# 环境：JDK 17+（已在 JDK 26 上验证）、Maven 3.6+（项目自带 mvnw）
.\mvnw.cmd spring-boot:run        # Windows
./mvnw spring-boot:run            # macOS / Linux
```

打开 <http://localhost:8080>，注册一个账号就能玩。

- 操作：`→` / `D` 加油门，`←` / `A` 刹车倒车，`空格` 暂停
- **腾空时**用 `→` / `←` 控制车身俯仰（抬头 / 压头），落地前把车调平——和经典玩法一致
- 数据落在项目根目录的 `data/` 下，重启不丢
- 想直接看表：<http://localhost:8080/h2-console>（JDBC URL 填 `jdbc:h2:file:./data/hillclimb`，用户 `sa`，密码留空）

## 在别的电脑上运行

### 方式一：直接跑打包好的 jar（不用装 Maven）

1. 装 **JDK 17 或更高**（命令行执行 `java -version` 能看到版本号即可）
2. 拿到 `hill-climb-1.0.0.jar`
3. 在 jar 所在目录打开命令行：

```bash
java -jar hill-climb-1.0.0.jar
```

4. 看到 `Started HillClimbApplication` 后，浏览器打开 <http://localhost:8080>
5. 会自动在同目录生成 `data/` 保存账号和成绩；删掉它就能重置全部数据

> jar 里已经包含了前端页面和 H2 数据库，**不需要** Node、Python 或任何数据库。

### 方式二：从源码构建

1. 装 **JDK 17+**；Maven 不用单独装，项目自带 `mvnw`
2. 在项目根目录执行：

```bash
.\mvnw.cmd -DskipTests package     # Windows
./mvnw -DskipTests package         # macOS / Linux
java -jar target\hill-climb-1.0.0.jar
```

3. 首次构建会联网下载依赖，需要几分钟

### 常见问题

| 现象 | 处理 |
| --- | --- |
| `Port 8080 was already in use` | 端口被占。改 `application.properties` 里的 `server.port`，或结束占用 8080 的进程 |
| `The database is read only` | 上次被强制结束导致数据库锁住，删掉 `data/` 目录再启动 |
| `The file is locked` / `Database may be already in use` | 已经有一个实例在跑，先关掉它 |
| 页面一直停在「正在连接服务器…」 | 服务没起来。浏览器打开 `/api/health` 确认，返回 `{"code":200}` 才算正常 |

## 目录结构

```
src/main/java/com/example/hillclimb/
├── HillClimbApplication.java
├── common/          ApiResponse 统一响应体、BizException、SessionKeys
├── config/          AuthInterceptor、WebConfig、GlobalExceptionHandler
├── controller/      Auth / Garage / Stage / Run / Rank / Checkin / Health
├── service/         Auth / UserProfile / Garage / Run / RunAudit / Rank / Checkin
├── repository/      7 个 Spring Data JPA 接口
├── entity/          7 个实体 + RunStatus 状态机
├── dto/             接口出入参（大量使用 record）
└── util/            密码哈希、数值取整

src/main/resources/
├── application.properties
├── schema.sql       建表（幂等，每次启动执行）
├── data.sql         车辆与关卡初始数据（MERGE，不会重复插）
└── static/
    ├── login.html / garage.html / game.html / rank.html
    ├── css/style.css
    ├── js/api.js ui.js login.js garage.js rank.js
    ├── js/assets.js  ← 精灵图加载 + 车身美术参数（轮拱对齐）
    ├── js/sim.js    ← 地形与车辆物理（不碰 DOM，可被 node 直接测）
    ├── js/game.js   ← 渲染、输入、音效、结算
    ├── assets/      ← 车身、轮子、地形、金币、图标、音效
    └── lib/planck.min.js

tools/
├── api-test.cjs      38 项接口自测
├── sim-test.cjs      无头物理回归测试
└── browser-check.cjs 无头 Chrome 端到端截图

screenshots/          上面那几张图
```

## 架构：一条不能越过的线

```
浏览器                                      Spring Boot
┌─────────────────────┐                    ┌──────────────────────────┐
│ planck 物理世界      │  POST /runs/start  │ 校验车辆归属              │
│ Canvas 渲染          │ ─────────────────► │ 生成 runId + 下发 seed    │
│ 键盘输入             │ ◄───────────────── │ 下发算好的车辆属性        │
│ 采集轨迹             │                    │                          │
│                     │  POST /runs/{id}/  │ 逐项校验成绩              │
│                     │        finish      │ 算奖励 → 加金币（事务）   │
│                     │ ─────────────────► │ 破纪录则存轨迹            │
└─────────────────────┘ ◄───────────────── └──────────────────────────┘
```

三条设计原则：

1. **物理必须在客户端**。60fps 的物理步进不可能每帧请求后端，游戏手感也没法这么做。
2. **经济必须在服务端**。奖励公式、升级费用、金币扣减全部在 Java 里，前端只负责显示。
3. **成绩必须可校验**。服务端不知道自己算不算得对，但能判断"这份成绩是否物理上可能"。

两个手感上的关键实现：

- **单向油门**：轮子已经比目标转速快时直接断开电机（`drive()` 里的 `overspeed` 分支）。
  否则速度马达会把下坡车速硬拽回 `maxSpeed`，开起来像贴地飞行。
  现在下坡能滑到 26 m/s 以上，超过标称极速。
- **空中姿态控制**：四轮离地超过 80ms 后，方向键把车身角速度直接推向目标值
  （`→` 抬头、`←` 压头，目标 3.2 rad/s、角加速度 18 rad/s²）。
  这里刻意不用 `applyTorque`：施加扭矩时，如果车本来就在往前翻，按油门只是"翻得慢一点"，
  短跳里几乎看不出反应；直接改角速度才能左右对称——按哪个键车就往哪边转。
  腾空时 HUD 顶部会亮起"腾空 · → 抬头 ← 压头"的提示。

### 种子与公平性

每张地图的 `seed` 是固定的（存在 `stage_def.seed_base`），开局时由服务端下发。地形由 `seed` 完全决定，所以：

- 所有人跑的是同一张图，排行榜才有可比性
- 幽灵车才能和你的轨迹对齐
- 报告里可以直接写"确定性地形生成"

## 数据库

7 张表：

| 表 | 用途 |
| --- | --- |
| `app_user` | 账号、金币、总里程、`version` 乐观锁 |
| `vehicle_def` | 车辆字典（扭矩/抓地/极速的基础值） |
| `user_vehicle` | 每个玩家对每辆车的三个部位等级 |
| `stage_def` | 地图字典（难度、种子、收益倍率） |
| `run_record` | 每一局：距离、金币、时长、奖励、状态 |
| `run_replay` | 幽灵车轨迹（只存破纪录的那一局） |
| `daily_checkin` | 每日签到 |

`run_record.status` 是个状态机：

```
RUNNING ──验证通过──► SETTLED
   │
   ├──验证失败──► SUSPICIOUS   （不进排行榜，保留供审计）
   └──超过 30 分钟未结算──► ABANDONED
```

换 MySQL 只需要改 `application.properties` 里的四行数据源配置，JPA 层不用动。

## 接口

统一响应体 `{ code, msg, data }`；业务失败用真实 HTTP 状态码。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/register` | 注册（送 500 金币 + 入门车） |
| POST | `/api/auth/login` | 登录，写 Session + `lastUser` Cookie |
| POST | `/api/auth/logout` | 退出 |
| GET | `/api/auth/me` | 当前用户与统计 |
| GET | `/api/garage` | 车库（含算好的属性与升级价） |
| POST | `/api/garage/{code}/buy` | 购车 |
| POST | `/api/garage/{code}/upgrade?part=engine` | 升级 `engine` / `suspension` / `tire` |
| GET | `/api/stages` | 地图列表 |
| POST | `/api/runs/start` | 开局，返回 `runId` + `seed` + 车辆属性 |
| POST | `/api/runs/{id}/finish` | 结算（**一局只能结算一次**） |
| GET | `/api/rank/{stage}?limit=20` | 排行榜 |
| GET | `/api/rank/{stage}/me` | 我的名次 |
| GET | `/api/rank/{stage}/ghost/{position}` | 第 N 名的轨迹 |
| POST | `/api/checkin` | 签到 |
| GET | `/api/checkin/status` | 今日是否已签到 |
| GET | `/api/health` | 健康检查（免登录） |

## 反作弊：结算校验

`RunService.validate()` 里逐项检查，任何一条不过就落 `SUSPICIOUS` 并返回 400：

| 校验项 | 规则 |
| --- | --- |
| 对局有效期 | 开局后 15 分钟内必须结算 |
| 时长可信 | 上报时长不能超过服务器记录的墙钟时间 + 3 秒 |
| 最短时长 | 少于 3 秒不给结算 |
| 距离上限 | `distance ≤ maxSpeed × 时长 × 1.15 + 5`（按你的车算） |
| 金币上限 | `coins ≤ distance × 0.6 + 20` |
| 最高速 | 不能超过车辆理论极速的 1.2 倍 |
| 幂等 | `runId` 只能结算一次，重复提交 409 |

> 注意 `RunAuditService.markSuspicious()` 用的是 `Propagation.REQUIRES_NEW`：
> 结算主事务因为抛异常回滚了，但"这次作弊被拦下"的审计记录必须留下来。

## 幽灵车

破纪录时客户端会把轨迹采样点（每 100ms 一个 `{t,x,y,a}`）随结算一起上传，存进 `run_replay`。
别人在排行榜点"追幽灵车"进入游戏，前端按时间插值画出半透明的白色车。

## 自测

```bash
# 后端 39 项接口检查（先启动服务）
node tools/api-test.cjs

# 物理回归：不开浏览器，跑 60 秒看车能不能正常前进、会不会莫名翻车
node tools/sim-test.cjs

# 端到端：需要另开一个带 --remote-debugging-port=9333 的无头 Chrome
node tools/browser-check.cjs 9333 screenshots
```

`api-test.cjs` 覆盖了 200 / 400 / 401 / 403 / 404 / 409 各种分支，包括"伪造距离被拒""被拒后重复提交 409"（验证审计记录确实落了库）。

`game.html?stage=hillside&vehicle=jeep&debug=1` 会挂一个 `window.__hillDebug`，
可以在控制台执行 `__hillDebug.end('flip')` 立刻结束一局，用来演示结算流程。

## 调参 & 换素材

所有手感数字都集中在 [sim.js](src/main/resources/static/js/sim.js) 顶部的 `TUNING` 里，改完刷新页面即可：

| 参数 | 作用 | 当前值 | 怎么调 |
| --- | --- | --- | --- |
| `terrainAmplitude` | 地形起伏，直接决定颠不颠 | 1.7 | 调小到 1.2 会明显平缓 |
| `torqueFactor` | 电机扭矩倍率，越大起步越猛 | 8.5 | 想要暴力加速调到 10 以上 |
| `suspensionHzBase` / `suspensionHzPerLevel` | 悬挂软硬 | 2.0 / 0.85 | 调小更软更弹 |
| `suspensionDamping` | 悬挂阻尼 | 0.58 | 调大更稳、不容易弹跳 |
| `airSpinRate` | 空中按键时的目标自转角速度 | 3.2 rad/s | 觉得转得慢就加大，容易翻就减小 |
| `airAngularAccel` | 空中姿态调整的跟手程度 | 18 rad/s² | 越大越"硬"，越小越绵 |
| `flipAngle` / `flipTime` | 翻车判定 | 2.2 rad / 1.5 s | 数值越大越宽容 |

改完用探针看效果，不用靠感觉：

```bash
node tools/physics-probe.cjs   # 加速曲线、下坡超速、空中俯仰、各难度能跑多远
node tools/sim-test.cjs        # 回归：能不能跑、能不能爬坡、会不会乱翻
```

- **车辆数值**：改 `data.sql` 里的基础值，或直接改数据库
- **换贴图**：所有精灵图的路径和缩放参数都在 [assets.js](src/main/resources/static/js/assets.js) 的 `ART` 里。
  每个车型配 `body` / `wheel` / `archSpan` / `axleY` / `wheelSpan` 五项：
  `archSpan` 和 `axleY` 是从图里量出来的"两轮拱中心距"和"轮轴线高度"，
  程序用它把贴图缩放成正好卡住物理轮子的尺寸。换一张图只要重新量这两个数。
  另外 `wheelSpan` 必须和 `sim.js` 里 `VEHICLE_GEOMETRY` 的 `wheelbase` 一致。

## 三张地图，三套物理

关卡参数存在数据库里（`stage_def`），开局时随 `seed` 一起下发，客户端据此搭物理世界。
所以"这张图是什么手感"是服务端说了算，不是前端写死的。

| | 绿野缓坡 | 流沙荒漠 | 月面环形山 |
| --- | --- | --- | --- |
| 重力 | 9.8 | 9.8 | **3.2** |
| 轮胎抓地 | 1.0 | **0.70** | 0.85 |
| 滚动阻力 | 0.03 | **0.16** | 0.02 |
| 地形粗糙度 | 1.0 | 1.3 | **1.45** |
| 结算容差 | 1.15 | 1.25 | **1.60** |

落实到代码里是这几处：

- **`gravity`** → `new planck.World({ gravity })`，直接决定滞空时间和起跳高度
- **开局下落**：出生点按 `0.5·g·1²` 抬高，自由落体约 1 秒落地（草地 5.8 米、月球 2.5 米）；
  下落阶段不响应空中控制、也不计入滞空奖励，落地后才算正式开始
- **`grip`** → 乘到轮胎摩擦系数上：沙地抓地低 → 起步打滑、刹车距离长
- **`rollingResistance`** → 每帧给底盘施加 `-v * c * m` 的阻力：沙地松油门掉速明显

### 油量与补给

油量上限 **45**，**按时间消耗**，松油门也照烧（只是慢一点）。每张图的耗油速度不同，存在 `stage_def.fuel_burn`：

| | 绿野缓坡 | 流沙荒漠 | 月面环形山 |
| --- | --- | --- | --- |
| 每秒耗油 | 2.3 | 1.4 | 0.65 |

油桶每 **180 米** 一个、每个 **+16**，形成"少量多次"的补给节奏。

> 试过按里程耗油，结果慢速地图（月球）反而卡在"油还够、但到不了下一个油桶"的尴尬区间；
> 改用按时间 + 每张图独立的耗油速度后，三张图的续航才都合理。
- **`roughness`** → 地形叠加高频正弦，形成"崎岖"感（种子不变，地形依然确定）
- **低重力的连带效果**：马达反扭矩更容易把车掀翻，所以按 `gravity/9.8` 缩放电机扭矩，
  并在空中把自转速度也收一点；同时保留一点"油门抬头 / 刹车压头"的重量转移

用数字对比三张图（`node tools/stage-probe.cjs`）：

```
hillside  0→90% 3.0s   滑行 3s 掉速 3.5  最长滞空 0.67s
desert    加速更慢      滑行掉速明显      刹车 2s 只降到 4.4（惯性大）
moon      12s 内起跳 10 次                最长滞空 7.4s
```

## 滞空 / 翻转奖励

**每 0.5 秒结算一次**，落地时整跳的总额一次性入账：

- **滞空**：每满 0.5 秒 +6 金币（也就是 12 金币/秒）
- **翻转**：转满一圈 +40 金币

画面上有两条信息：

- 屏幕**上方正中**固定一块牌子：`滞空 0.6s  +6`，每 0.5 秒跳一次数字
- 牌子下面每结一次就弹一个 `+6`，翻转时弹 `翻转 +40`

金币是**实时进账**的（HUD 上的金币数会跟着涨），结算时服务端再按同一套规则重算一遍：

| 校验项 | 规则 |
| --- | --- |
| 滞空时长 | 不能为负，也不能超过本局总时长 |
| 翻转次数 | 每秒最多 2 圈 + 2 圈余量 |

奖励常量在 `RunService`（`AIR_TICK_MS` / `AIR_TICK_COINS` / `FLIP_BONUS`）和 `game.js`（`AIR_TICK_SECONDS` / `AIR_TICK_COINS` / `FLIP_BONUS`）各有一份，改的时候要同步。

> 这里踩过一个坑：`FinishRunRequest` 里新加的两个字段一开始用的是 `long` / `int`，
> Jackson 3 对 record 里**缺失的原始类型**会直接报"请求体不是合法的 JSON"，
> 老客户端不传这两个字段就全挂了。改成 `Long` / `Integer` 并提供 `airTimeOrZero()` 兜底才兼容。

## 每日免费试用

没买的车每天可以免费试驾一局，属性按 1 级算：

- `user_vehicle.last_trial_date` 记录最近一次试用日期
- `POST /api/runs/start` 里判断：已拥有 → 正常开；未拥有且今天没用过 → 消耗次数、允许开局并返回 `trial: true`
- 同一天第二次会返回 403 —— 开局即消耗，避免反复重开当免费车刷成绩
- 车库卡片上会显示"今日试用"按钮，用过之后按钮消失，只剩购买

## 素材说明

**界面和音效都是原创的**：

- 所有页面样式在 `css/style.css` 里手写，图标是内联 SVG，没有引用任何第三方 UI 图片
- 音效在 `js/sound.js` 里用 WebAudio 实时合成（锯齿波 + 噪声做引擎声），仓库里没有任何 `.ogg` / `.mp3`

**车辆和地表贴图由 `tools/prepare-art.py` 处理生成**（原始图是 AI 生成的），
仓库里已经不含第三方游戏素材：

| 文件 | 说明 |
| --- | --- |
| `jeep-body.png` / `truck-body.png` / `bike-body.png` | 车身（已抠图、裁切） |
| `wheel.png` | 轮子 |
| `coin.png` / `fuel.png` | 金币、油桶 |
| `terrain-ground.png` | 地表贴图（已做无缝处理） |
| `terrain-surface.png` / `cloud.png` | 草皮、云（脚本用代码画的） |
| `thumb-*.png` | 车库缩略图（车身 + 轮子合成） |

### 换一批贴图

1. 把新图放进一个文件夹（保持"车身单独一张、轮子单独一张"的格式最省事）
2. 改 `tools/prepare-art.py` 顶部的 `SRC` 路径
3. 运行 `python tools/prepare-art.py` —— 会自动抠图、去水印、裁切、缩放、合成缩略图
4. 如果车身比例变了，重新量一下轮拱：运行后脚本会打印 `<body>` 的尺寸，
   用它自己的网格图量出「两轮拱中心距」和「轮轴高度」，填进 `js/assets.js` 的 `ART`

```js
jeep: {
    archSpan: 392,   // 两轮拱中心的像素距离
    axleY: 296,      // 轮轴线在图片里的 y
    wheelSpan: 1.84, // 物理轮距（米），要和 sim.js 里一致
    wheelScale: 0.86,
    bodyOffset: 0
}
```

**界面换肤**：`css/style.css` 顶部的 `--tex-bg` / `--tex-panel` / `--tex-noise` 三个变量，
填上 `url("...")` 就会叠在现在的渐变之上，不用改布局。

## 已知限制 / 下一步

- 物理在客户端，理论上仍可被改内存；当前只能做启发式校验。彻底的做法是用 JBox2D 在服务端复算（同一套参数、同一份输入日志）
- 没有 Service 层单元测试（战斗/结算这类纯逻辑值得补 JUnit）
- 没有分页、没有后台审计页面（`SUSPICIOUS` 记录目前只能进数据库看）
- 移动端只有桌面键盘操作，触摸键没做
- 单机，没有实时对战

## 演示脚本（5 分钟）

1. 注册 → 金币 500，车库只有一辆吉普
2. 升级引擎两次 → 金币减少，属性变化
3. 开始跑一局 → 强调：地形种子是服务端下发
4. 撞车/没油结束 → 结算面板显示距离、奖励、名次
5. 打开排行榜 → 看名次
6. **打开 Postman，用同一个 runId 再结算一次 → 409**
7. **新开一局，直接发 `distance: 99999` → 400，并解释为什么**
