# agentic 工程三查 · 当前设计

> 2026-12-07｜用 refactor-guard 的 agentic 三类（孤岛／硬编码／拓扑均衡）只看这三样，不看经典 SE 那六类
> 与 `评审_当前设计符合度_v1.md` 的区别：那份是"检查表过没过"，这份是"结构长什么样"

## 一、孤岛：能力写完了没接上

审计只报了 2 个模块入度 0，往下挖一层，孤岛是分层的：

| 层 | 孤岛 | 证据 | 性质 |
|---|---|---|---|
| 模块 | `percept/blend.py`、`percept/impl/industry.py` | 全仓无 import | 未接线（不是死代码） |
| 接口 | `/api/v1/scoreboard`、`/api/v1/strategies`、`/api/v1/value/distribution`、`/api/v1/capital/entity/{code}` | 23 个端点里，这 4 个**前端组件引用 0 处** | 有接口无入口 |
| 数据 | `percept.daily` 20 个交易日 86 行 | 写入方是 cli 回填，读方 api 直查 SQL，`blend()` 没被调用 | 数据有了没人用 |
| 脚本 | `tools/` 下一次性脚本与能重跑的混在一起 | 没有"入口清单" | 分不清哪个能删 |

**判据**：孤岛不是"有没有 import"，是"**有没有人在真实路径上消费它**"。模块级能自动查，接口级要拿前端请求表对，数据级要拿"谁读这张表"对。

**为什么这层最危险**：未接线比死代码更贵——死代码删了就没了，未接线会让下一次评审误以为"这功能已经有了"。今天评审前，我自己就以为混合层是活的。

## 二、硬编码：不是"有没有魔数"，是"同一个数有几处"

| 类 | 实例 | 分散处 |
|---|---|---|
| 阈值 | 报告字数下限 6000–12000、缺口 ≥5 行、失效条件 ≥3 | `tools/report/verify.mjs` 独一份 |
| 阈值 | 断言账本 ≥4 条／已判 ≥2 条 | `tools/sdd/guard.mjs` 独一份 |
| 阈值 | 日记 12 节／最短 ≥ 最长 1/5 | `tools/diary/verify.mjs` 独一份 |
| 权重 | 0.30/0.30/0.20/0.10/0.10 | `server/app/percept/blend.py` 独一份 |
| 成本 | 双边 0.05%／0.10% | `sim/engine.py` 独一份 |
| 单位 | `1e8`（亿） | report/ingest/flow 至少 5 处重复 |
| 地址 | `127.0.0.1:4321` | audit、guard、components、scripts 至少 6 处 |

好消息：**每个阈值目前只有一处定义**（除了 1e8 与端口），所以还没出现 E001 那种"三份枚举"的事故。
坏消息：它们**各在各的脚本里**，没有一个地方能回答"我们的判定标准一共几条、分别是多少"。这也是为什么 `constants.py` 只覆盖了枚举，没覆盖阈值。

**判据**：硬编码检查的合格线不是"0 处魔数"（那是空想），是"**改一个标准只改一处，且能列出全部标准**"。现在前半句成立，后半句不成立。

## 三、拓扑均衡：方向对不对，边界在哪

真实拓扑（三个方向，无环）：

```
browser(静态 JS) ──HTTP──> uvicorn:4321 ──asyncpg──> PostgreSQL:5433
                                ↑                        ↑
                        audit/guard(进程外)          cron → tools/*.py|mjs
                                └──HTTP 打 4321──────────┘（这是唯一反向）
```

三处失衡：

1. **检查器依赖运行时**。`audit C7`、`guard G10/G11` 从进程外打 HTTP。服务不常驻时它们只能 SKIP，而 SKIP 长期被当 PASS（E009）。这是**验证层对被测层的反向依赖**——正确做法是检查器只读库或读产物，HTTP 自检单独列一项"部署自检"。
2. **两套 python 环境**：`server/vendor`（asyncpg）与 miniconda（akshare）。同一份代码里两种依赖来源，等于**环境层的双栈**，换机器必炸其中一套。
3. **api 里有"现算"**：`/api/v1/capital/summary` 在请求路径里做聚合，而 `blend.py` 这个本该做聚合的模块闲着。这就是"拓扑看起来对、职责跑偏了"——**计算该在离线层（pipeline），请求只该读**。

## 四、结论与动作

agentic 三查的真实状态：**硬编码尚可（除单位与端口），拓扑方向对但有一处反向依赖，孤岛最严重（一模块、四接口、一表数据）。**

按代价排：

1. **接上 `blend.py`**（半天）：`/api/v1/percept` 改调 `blend()`；`industry` 作为第四维进 rank。这一步同时消掉"模块孤岛"和"api 现算"两处失衡。
2. **接口入口二选一**（半天）：`scoreboard`/`strategies`/`value/distribution`/`capital/entity` 要么进前端（一个「更多」页），要么删。**不许留着不接也不删**——那正是孤岛的温床。
3. **端口与单位进 `constants.py`**（一小时）+ G12（地址与 1e8 不许在别处出现）。
4. **检查器去 HTTP 化**（一天，可缓）：G10/G11 改读库；HTTP 自检单独一项，SKIP 时明确写"部署自检未做"。

## 附：依赖图实测（2026-12-07 21:20）

用 `.tmp/depgraph.mjs` 与审计器新增的 **C8** 对 `server/app`（2,175 行 / 20 py）跑依赖图：

- **无环**：依赖方向单向，没有循环 import。
- **扇出**：最大 3（`api.__init__` 3、`api.extra` 2、`container` 2、`main` 2），远低于 5 的阈值——不存在"瑞士军刀"式模块。
- **扇入**：`core.config` **9**、`container` 3、`core.errors` 2、`core.constants` 1、`infra_pg` 1；`domain.__init__` / `api.__init__` / `api.extra` / `infra.__init__` 全 **0**。
- **跨层**：`api` 没有直接 import `infra`（仓储经 `container` 注入），这一点是对的。

### 结论：不是扇出问题，是重心反了

| 节点 | 应该是什么 | 实际 | 判 |
|---|---|---|---|
| `core.config` | 叶子（配置源） | 扇入 9，全网最热 | ✗ 数据型节点占了中心 |
| `domain` | 能力型中心（判据与聚合） | 扇入 0 | ✗ 领域层在边缘 |
| `api.extra` | 叶子（薄壳） | 扇入 0、却装 268 行组装逻辑 | ✗ 叶子扛了中间的活 |
| `infra_pg` | 叶子（唯一写 SQL） | 扇入 1、409 行一个类 | ✗ 内部扇出过高 |

agentic 视角的一句话：**网络的"中心"该是可复用的判断，不该是可读的配置。** 现在正好相反。

### 优化目标（可验，C8 从 WARN 转 PASS）

1. `core.config` 扇入从 9 降到 ≤3：`Settings` 由 `container` 构造后注入（`Depends(get_settings)`），只有 `container` 与 `main` 直接 import 它。
2. `domain` 扇入从 0 抬到 ≥3：把 `api/extra.py` 里的三个聚合（市场资金、感知器快照、行业横截面）搬进 `domain/`，api 只调。
3. `PgRepo`（409 行）按资源拆四个（quote / percept / finance / report），单类 ≤120 行，`PgRepo` 退成门面。
4. 顺带消两个孤岛：`percept/blend.py` 接线到 `percept` 出口、`impl/industry.py` 注册进 `REGISTRY`。

顺序：**先 1、2（搬重心），再 3（拆胖类）**。顺序反过来会把"新家的地址"再搬一次（E001 同类事故）。
