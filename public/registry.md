# syne 服务器注册表

> 自动生成自 ops/registry.json（2026-12-20T15:01:39.044Z）。改请改 registry.json 再跑 `node tools/ops/registry.mjs publish`。

- 主机：ubuntu@123.207.200.227（Ubuntu 24.04）
- 防火墙：ufw active，仅放行 22/tcp；8080 与 5432 只绑 127.0.0.1，对外走 ssh 隧道
- 发现入口：本地 `F:\workspace\syne2\ops\registry.json`，服务器 `/home/ubuntu/REGISTRY.json`，HTTP `/home/ubuntu/syne-hub/public/registry.json（经隧道 http://127.0.0.1:8080/registry.json）`

## 服务

| 名称 | 单元 | 端口 | 角色 |
|---|---|---|---|
| syne-hub | undefined | 127.0.0.1:8080 | 静态站点：报告 html/pdf/md、归档、registry.json |
| postgresql | undefined | 127.0.0.1:5432 | syne 库（raw/md/metric/judge/public 五层） |
| agent | undefined | - | agent 工具箱：软件工程文档与 review 脚本；/srv/agentic-engineering 可写，/srv/code /srv/dsh /srv/shared 只读（bind 挂载） |
| social-mcp | undefined | 127.0.0.1:4330 | 社交 MCP（streamable HTTP）：tools social_platforms/hot/search/text/endpoints/call；复用 dsh-social 引擎（11 clients） |
| rsshub | undefined | 127.0.0.1:1200 | RSSHub 自建：微博 / X RSS（env TWITTER_AUTH_TOKEN、RSSHUB_PROXY_URI） |
| we-mp-rss | undefined | 127.0.0.1:8001 | 微信公众号抓取（weread_mp 模式，env WEREAD_COOKIE） |
| mihomo | undefined | 7890/9090（host 网络） | 出口代理（X 用） |
| syne-wx | syne-wx.service | 127.0.0.1:4780 | 微信桥 iLink + DSH ACP brain |

## 定时任务（crontab）

| 名称 | 频率 | 命令 |
|---|---|---|
| seq-watchdog | @reboot | `@reboot /usr/bin/python3 /home/ubuntu/seq/v8/checks/watchdog.py --interval 600 --rounds 0 --log /home/ubuntu/seq/watchdog_log_srv.md >> /home/ubuntu/seq/driver/watchdog_boot.log 2>&1` |
| seq-gate | 每 15 分钟 | `7,22,37,52 * * * * /usr/bin/python3 /home/ubuntu/seq/driver/gate.py >> /home/ubuntu/seq/driver/gate.log 2>&1` |
| lyn-patrol | 每 6 小时 | `0 */6 * * * /home/ubuntu/lyn/dist/巡检.sh` |
| lyn-estimate | 每 6 小时 | `0 */6 * * * cd /home/ubuntu/lyn/eva && /usr/bin/node 验预估.mjs >> /home/ubuntu/lyn/eva/验预估.log 2>&1` |
| pg-backup | 每日 03:30 | `30 3 * * * /home/ubuntu/syne-hub/bin/backup.sh >> /home/ubuntu/backups/backup.log 2>&1` |

## 目录

| 大小 | 迁移层 | 路径 | 角色 |
|---|---|---|---|
| 104K | T2 | /home/ubuntu/agentic-engineering | se 文档 + v1/ref（当前是散文件，不是 git 仓库） |
| 19M | T1 | /home/ubuntu/code | 技能/工具仓：diagram-design、find-skills、paper-writing、planning-with-files、research |
| 96K | T2 | /home/ubuntu/dsh | syne 分类工作区文档（dsh 架构说明） |
| 187M | T0 | /home/ubuntu/lyn | lyn 巡检与预估验证（cron 依赖） |
| 239M | T0 | /home/ubuntu/seq | seq v0–v8、driver/gate.py、v8/checks/watchdog.py（cron 依赖） |
| 64M | T1 | /home/ubuntu/seq.git | seq 裸仓（版本历史） |
| 652K | T1 | /home/ubuntu/shared | facts.md、week_text 等共享输入 |
| ~8K | T0 | /home/ubuntu/syne-stack | docker stack 真源：compose.yaml + .env（600）+ backup.sh |
| 33M | T0 | /home/ubuntu/syne-hub | 站点产物 + bin/serve.mjs + .env.ro + bin/backup.sh（容器只读挂载） |
| 219M | T0 | /home/ubuntu/backups | PG 全量备份 syne-YYYYMMDD-HHMM.dump，保留 14 天 |

## 数据与备份

- 库：；只读角色：syne_ro
- 备份：/home/ubuntu/backups/syne-YYYYMMDD-HHMM.dump（保留 14 天）
- 恢复：`sudo -u postgres createuser -s syne 2>/dev/null; sudo -u postgres createdb -O syne syne; sudo -u postgres pg_restore -d syne --no-owner --role=syne /home/ubuntu/backups/syne-XXXX.dump`

## 迁移

### 必迁（T0）
- PG 数据库 syne（dump 一份 syne-*.dump，含数据与角色权限）
- ~/backups/ 最近若干份 dump（可只带 1 份最新）
- ~/syne-hub/（bin + .env.ro + public；public 可从 GitHub 重建但带一份最快）
- ~/lyn/、~/seq/（cron 依赖的全部代码与配置）
- crontab -l 的五条（含 @reboot watchdog）
- etc/systemd/system/syne-hub.service（或由模板重装）
- secrets：.env.ro、任何 token/凭据（不放进 registry.json）
- ~/syne-stack/（compose.yaml + .env 600）+ Docker 引擎与 daemon.json 镜像加速

### 可重建（T1）
- ~/code/ 五个技能仓（git clone / rsync）
- ~/shared/ 652K
- ~/seq.git 裸仓
- hub/public 的报告与归档（可从 GitHub + 本地 sync-hub 重建）

### 不必迁（T2）
- ~/dsh（文档）
- ~/agentic-engineering（文档，以本地仓为准）

### 新机步骤
- 1. 新机 Ubuntu 24.04，建 ubuntu，sudo 免密；装 node≥20 / python3 / git / docker.io / docker-compose-v2；usermod -aG docker ubuntu；/etc/docker/daemon.json 加 registry-mirrors https://mirror.ccs.tencentyun.com 并 restart docker；ufw 默认拒绝只开 22
- 2. 传 ~/syne-stack（含 .env 600）与 ~/backups 最新 dump（及 globals-*.sql）；到新机先 sudo docker compose up -d 拉起 syne-pg
- 3. 恢复库：docker exec -i syne-pg psql -U postgres -d postgres < globals.sql；docker exec syne-pg psql -U postgres -d postgres -c "create database syne owner syne"；docker exec -i syne-pg pg_restore -U postgres -d syne --no-owner --role=syne < syne-XXXX.dump
- 4. 传 ~/syne-hub、~/seq、~/lyn（以及 T1 的 ~/code ~/shared ~/seq.git）；docker compose up -d syne-hub；curl 127.0.0.1:8080/health
- 5. 把 registry.json 的 5 条 jobs[].cron 写进 crontab -e（backup.sh 已是 docker exec 版）
- 6. 验收：node tools/ops/registry.mjs check --host ubuntu@新IP 全绿；各 cron 日志 24h 内有新行
- 7. 改 ops/registry.json 的 host.addr 为新 IP，publish；旧机保留 7 天再删
