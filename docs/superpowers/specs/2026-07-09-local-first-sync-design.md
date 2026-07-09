# TodayFocuse Local-First 同步架构设计

**日期:** 2026-07-09
**状态:** 待审阅
**前置:** `2026-06-28-backend-split-design.md` (原"全切 HTTP"方案,本 spec 修正其方向)
**覆盖:** 架构方向、同步协议、schema 改造、阶段拆分

## Context

TodayFocuse 正在从 Electron 单体向前后端分离演进。原设计(`2026-06-28-backend-split-design.md`)的路线是**把 IPC 全部换成 HTTP 直连**——本地 sqlite 废弃,所有读写直连后端 Postgres。这条路线的问题是:

1. **离线不可用** — 后端挂了或没网,软件直接废
2. **响应慢** — 本来微秒级的 IPC 查询变成毫秒级 HTTP 往返,即使 localhost 也有可感知延迟
3. **与产品定位矛盾** — 用户期望"安装即用",不应依赖服务端在线

**新方向:Local-First** — 本地 sqlite 仍是主存储(所有 CRUD 走 IPC,快、离线可用),后端 Postgres 作为同步镜像(多端共享/备份)。两者通过同步层连接,不互斥。

## 决策摘要

| 维度 | 决策 | 理由 |
|---|---|---|
| 架构模式 | Local-first: 本地主存储 + 后端同步镜像 | 离线可用、响应快、后端挂了不影响本地 |
| 本地存储 | 保留 better-sqlite3 + IPC | 已有、成熟、嵌入式无需用户安装 |
| 远端存储 | Postgres (Prisma) | 已有 server/ 骨架,生产级,多用户就绪 |
| 同步协议 | Push/Pull (基于 `updated_at` 时间戳) | 简单可靠,适合单用户多设备;不选实时流(CRDT 等)因为复杂度不值得 |
| 冲突解决 | Last-Write-Wins (LWW) + 墓碑软删 | 多数场景无冲突(同一条记录不会在两台设备同时改);LWW 够用 |
| ID 策略 | 新增 `uid TEXT` (UUID) 作为同步标识,保留 `id INTEGER` 本地主键 | 渐进方案:不改主键类型,避免全量 UI/IPC 改造;同步层只认 uid |
| 鉴权 | Phase 1: 单 Bearer token;Phase 2: JWT + 账号体系 | 先跑通同步,账号体系后加 |
| 部署 | 阿里云 + Docker Compose;Phase 1 用 IP + 非标端口;Phase 2 域名 + Cloudflare HTTPS | 渐进,先自测再产品化 |
| 已切 HTTP 的模块 | 回退到 IPC | pomodoro/stats/calendar 等已切 HTTP 的 store 改回走 IPC,统一数据路径 |

## 架构总览

```
                    ┌─────────────────────────────────┐
                    │        Electron App             │
                    │                                 │
                    │  Renderer (React)               │
                    │    │                            │
                    │    ├── IPC (CRUD, 主路径) ──┐   │
                    │    │                       │   │
                    │    └── HTTP (同步) ─────┐  │   │
                    │                        │  │   │
                    │  Main Process          │  ▼   │
                    │    ├── IPC handlers ────┼─►sqlite (主存储)
                    │    └── Sync Worker ─────┤       │
                    │           │             │       │
                    └───────────┼─────────────┼───────┘
                                │             │
                     HTTP Push/Pull    本地变更触发同步
                                │
                                ▼
                    ┌──────────────────────┐
                    │  阿里云              │
                    │  ┌──────────────┐    │
                    │  │ Nginx/TLS    │    │
                    │  └──────┬───────┘    │
                    │         ▼            │
                    │  ┌──────────────┐    │
                    │  │ Fastify API  │    │
                    │  └──────┬───────┘    │
                    │         ▼            │
                    │  ┌──────────────┐    │
                    │  │ PostgreSQL   │    │
                    │  └──────────────┘    │
                    └──────────────────────┘
```

**数据流:**
- **CRUD(主路径):** Renderer → IPC → Main → sqlite → 即时返回。微秒级,永远可用。
- **同步(后台):** Main 的 Sync Worker 监测本地变更 → Push 到云端 / Pull 云端变更 → 写入 sqlite。毫秒~秒级,异步不阻塞 UI。
- **关系:** sqlite 是 truth source,Postgres 是 mirror。断网时只影响同步,不影响本地 CRUD。

## 关键决策与权衡

### 1. ID 策略:渐进式 UUID

**问题:** 当前所有表用 `INTEGER AUTOINCREMENT`,多端同步必然 ID 冲突(两台设备都创建 id=1 的 goal)。

**方案 A (推荐):** 新增 `uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))))` 字段,同步时按 uid 匹配记录。保留 id 作为本地主键和 UI 引用。
- 优点:改动小,IPC handler 和 UI 代码不用改(继续用 id)
- 缺点:同步层要维护 uid↔id 映射;关联表(foreign key)在远端要用 uid 关联

**方案 B (理想):** 主键直接改成 UUID (`TEXT PRIMARY KEY DEFAULT uuid()`)。
- 优点:标准做法,无映射复杂度
- 缺点:全量改造——所有 IPC handler、所有 UI 代码里 `.id` 引用、所有 foreign key、所有 URL 路由参数都要改;且已有数据的 id 要迁移

**本 spec 选方案 A**,阶段 1 先跑通同步,后续如需要可以渐进迁移到方案 B。

### 2. 已切 HTTP 的模块回退

当前 pomodoro/stats/calendar 等模块已从 IPC 切到 HTTP 直连。在 local-first 下,这些要**改回走 IPC**:
- 原因:数据路径必须统一。如果 pomodoro 走 HTTP 直连 Postgres,而 tasks 走 IPC 连本地 sqlite,同一条 task 的 pomodoro sessions 和 task 本身会在不同数据库,查询不到关联数据
- 做法:store 层的 `api.pomodoro.*` 调用改回 `window.api.pomodoro.*`;IPC handler 保持不变
- server/ 侧的 routes/service **保留不动**,后续同步层会用到它们

### 3. 同步粒度:行级

- 每次 Push/Pull 按行(单条记录)同步,不按表全量
- 基于 `updated_at` 时间戳增量同步,不每次全量对比
- 理由:全量对比在数据量大时慢且浪费带宽;行级增量是标准做法

### 4. 删除策略:软删(墓碑)

当前所有删除都是硬删(`DELETE FROM ...`)。同步层需要知道"这条记录被删了"而不是"这条记录从未存在"。

- 新增 `deleted_at TEXT DEFAULT NULL` 字段
- 删除操作改成 `UPDATE ... SET deleted_at = <now>, updated_at = <now>`
- Pull 时遇到 `deleted_at IS NOT NULL` 的记录,本地也软删
- 定期清理:超过 30 天的墓碑记录可以从远端物理删除

### 5. 同步方向:双向,以远端为准

- **Push:** 本地有 `updated_at > last_sync_time` 的记录 → 推到远端
- **Pull:** 远端有 `updated_at > last_sync_time` 的记录 → 拉到本地
- **冲突:** 同一条记录两端都改了 → 远端 `updated_at` 更新时间晚的赢(LWW)
- **实际场景:** 冲突极少——同一条记录几乎不会在两台设备同时改。即使冲突,LWW 丢失的是先改的那次,对个人效率工具可接受

## Schema 改造方案

### 本地 sqlite (electron/main/db/schema.ts)

每张业务表新增两个字段:

```sql
-- 在每张表追加 (migration 方式,不改 CREATE TABLE):
ALTER TABLE goals ADD COLUMN uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))));
ALTER TABLE goals ADD COLUMN deleted_at TEXT DEFAULT NULL;

ALTER TABLE tasks ADD COLUMN uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))));
ALTER TABLE tasks ADD COLUMN deleted_at TEXT DEFAULT NULL;

-- 同理: milestones, ideas, pomodoro_sessions, daily_reviews, daily_focus, task_completions
```

新增同步状态表:

```sql
CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- 存储键值:
--   'last_sync_time' → ISO 时间戳,上次成功同步的时间
--   'device_id'      → 本设备唯一标识(UUID)
```

**注意:** `uid` 默认值用 `lower(hex(randomblob(4)))` 生成 8 字符 hex,对当前数据量足够唯一。如需更强可改用 `randomblob(16)`(32 字符)。已有记录的 uid 在 ALTER 时自动填充。

**已有数据的 uid 回填:** ALTER ADD COLUMN 带 DEFAULT 会自动给已有行填值。无需额外迁移脚本。

### Postgres (server/prisma/schema.prisma)

每张业务模型新增两个字段 + 索引:

```prisma
model Goal {
  // ... 现有字段 ...
  uid       String    @default(uuid()) @map("uid")
  deletedAt String?   @map("deleted_at")

  @@unique([uid])
  @@index([deletedAt])
  @@index([updatedAt])
  // ... 现有映射 ...
}
```

同步状态表:

```prisma
model SyncState {
  key   String @id
  value String
  @@map("sync_state")
}
```

## 同步协议设计

### Endpoint

```
POST /api/v1/sync/push   — 推送本地变更到远端
POST /api/v1/sync/pull    — 拉取远端变更到本地
GET  /api/v1/sync/status  — 获取远端最新时间戳(用于判断是否需要同步)
```

### Push

**请求:**

```json
POST /api/v1/sync/push
Authorization: Bearer <token>
Content-Type: application/json

{
  "device_id": "a1b2c3d4",
  "changes": {
    "goals": [
      { "uid": "abcd1234", "title": "学 Rust", "level": "big", ... , "updated_at": "2026-07-09T10:00:00Z", "deleted_at": null }
    ],
    "tasks": [
      { "uid": "efgh5678", "title": "写第一行代码", "goal_uid": "abcd1234", ... , "updated_at": "2026-07-09T10:01:00Z", "deleted_at": null }
    ]
    // ... 其它表,仅包含本地有变更的行
  }
}
```

**响应:**

```json
{
  "applied": {
    "goals": 1,
    "tasks": 1
  },
  "conflicts": []  // Phase 1 空数组(LWW 自动解决);Phase 2 可扩展
}
```

**服务端逻辑:**
1. 对每条 change,按 `uid` 查远端
2. 如果远端不存在 → INSERT
3. 如果远端存在且 `change.updated_at > 远端.updated_at` → UPDATE (LWW)
4. 如果远端存在且 `change.updated_at <= 远端.updated_at` → 跳过(远端更新,不覆盖)
5. 关联字段:本地用 `goal_id`(整数),Push 时要映射成 `goal_uid`,远端按 uid 关联

### Pull

**请求:**

```json
POST /api/v1/sync/pull
Authorization: Bearer <token>
Content-Type: application/json

{
  "device_id": "a1b2c3d4",
  "last_sync_time": "2026-07-09T08:00:00Z"
}
```

**响应:**

```json
{
  "server_time": "2026-07-09T10:05:00Z",
  "changes": {
    "goals": [
      { "uid": "abcd1234", "title": "学 Rust", ... , "updated_at": "2026-07-09T09:30:00Z", "deleted_at": null }
    ],
    "tasks": [...]
  }
}
```

**服务端逻辑:**
1. 查所有 `updated_at > last_sync_time` 的行
2. 按 uid 返回,关联字段用 uid(如 `goal_uid` 而非 `goal_id`)
3. `server_time` 用于客户端更新 `last_sync_time`

### 客户端 Pull 后处理

1. 对每条变更,按 uid 查本地 sqlite
2. 不存在 → INSERT (分配新本地 id)
3. 存在且远端 `updated_at > 本地 updated_at` → UPDATE (LWW)
4. 存在且远端 `deleted_at IS NOT NULL` → 本地也软删
5. 关联字段:远端用 `goal_uid`,Pull 后要映射成本地 `goal_id`
6. 更新 `sync_state.last_sync_time = server_time`

### 关联字段映射

这是同步层最复杂的部分。本地用整数 id 关联(如 `tasks.goal_id = 5`),远端用 uid 关联(如 `tasks.goal_uid = "abcd1234"`)。

**Push 时:** 本地 `goal_id = 5` → 查本地 goals 表 uid → Push payload 里用 `goal_uid`
**Pull 时:** 远端 `goal_uid = "abcd1234"` → 查本地 goals 表 uid → 得到本地 `goal_id` → 写入 tasks 表

需要维护一张 **uid→id 映射缓存**(每张表),在同步 worker 里查询。首次 Pull 新 uid 时,INSERT 后用 `lastInsertRowid` 获得本地 id 并缓存。

## Electron 同步 Worker 设计

### 位置

`electron/main/sync/` 目录:

```
electron/main/sync/
├── worker.ts         — 同步调度器
├── push.ts           — Push 逻辑
├── pull.ts           — Pull 逻辑
├── mapper.ts         — uid↔id 映射
└── config.ts         — 读取 API base/token (从 renderer 的 localStorage 同步过来,或独立配置)
```

### 触发时机

| 事件 | 动作 |
|---|---|
| 应用启动 | 延迟 5s 后 Pull,再 Push |
| 本地 CRUD 完成 | debounce 2s 后 Push (避免每次操作都推) |
| 定时 | 每 5 分钟 Pull 一次 |
| 手动触发 | 设置页"立即同步"按钮 |

### 离线/错误处理

- Push 失败 → 记录到本地 `pending_push` 队列(`sync_state` 表),下次有网时重试
- Pull 失败 → 不更新 `last_sync_time`,下次 Pull 仍从上次成功时间拉取
- 连续失败 3 次 → 退避:间隔从 5min 增长到 30min
- 网络恢复事件 → 立即触发一次 Pull + Push

### Renderer ↔ Main 同步配置

Renderer 的 API 配置(`tf_api_base` / `tf_api_token` 存在 localStorage)需要 Main 进程的 sync worker 也能读到。方案:

1. Renderer 在 Settings 页保存时,通过 IPC 将 base/token 传给 Main
2. Main 存入 `sync_state` 表
3. sync worker 从 `sync_state` 读取

新增 IPC channel: `sync:configure` (renderer → main,传 `{ apiBase, apiToken }`)

## 部署架构(阿里云)

### Phase 1: IP + 非标端口(自测)

```yaml
# docker-compose.yml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-todayfocuse}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-todayfocuse}
      POSTGRES_DB: ${POSTGRES_DB:-todayfocuse}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-todayfocuse}"]
      interval: 5s
      timeout: 3s
      retries: 5
    restart: unless-stopped

  server:
    build: ./server
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-todayfocuse}:${POSTGRES_PASSWORD:-todayfocuse}@postgres:5432/${POSTGRES_DB:-todayfocuse}
      API_TOKEN: ${API_TOKEN}
      PORT: 3000
    depends_on:
      postgres: { condition: service_healthy }
    restart: unless-stopped
    # 不暴露端口到宿主;由 nginx 反代

  nginx:
    image: nginx:alpine
    ports:
      - "8443:443"   # 非标端口,暂不需要备案
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certs:/etc/nginx/certs:ro
    depends_on: [server]
    restart: unless-stopped

volumes:
  postgres_data:
```

Electron Settings 页填: `http://<阿里云IP>:8443` + token

### Phase 2: 域名 + Cloudflare HTTPS(产品化)

- 买域名(阿里云/Cloudflare 都行)
- DNS 指到 Cloudflare,Cloudflare 反代到阿里云 IP
- Cloudflare 自动 HTTPS、隐藏源 IP、免备案
- nginx 配置加 Cloudflare Origin Certificate
- Electron Settings 页填: `https://<domain>` + token

### Nginx 配置 (Phase 1)

```nginx
server {
    listen 443 ssl;
    # 自签证书(Phase 1)
    ssl_certificate     /etc/nginx/certs/server.crt;
    ssl_certificate_key /etc/nginx/certs/server.key;

    location /api/ {
        proxy_pass http://server:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 备份

```bash
# crontab:每天凌晨 4 点
0 4 * * * docker compose exec -T postgres pg_dump -U todayfocuse todayfocuse | gzip > ~/backups/tf-$(date +\%F).sql.gz
# find 清理 7 天前备份
```

## 实施阶段拆分

### Phase A: Schema 双侧改造 + 回退已切 HTTP 的模块

**目标:** 本地 sqlite 和远端 Postgres 都具备同步所需字段;所有模块统一走 IPC。

- A1. 本地 sqlite migration:每张业务表加 `uid` + `deleted_at`;新建 `sync_state` 表
- A2. Postgres migration:Prisma schema 加 `uid` + `deleted_at`;新建 `SyncState` 模型;运行 `prisma migrate dev`
- A3. IPC handler 改造:删除操作从硬删改软删;create 时生成 uid
- A4. 回退已切 HTTP 的模块:将 pomodoro/stats/calendar store 的 `api.*` 调用改回 `window.api.*`
- A5. typecheck 通过,全功能回归验证

**验证:** 应用启动无报错;所有 CRUD 正常;旧数据有 uid 回填;删除变成软删

### Phase B: 同步 API Endpoints

**目标:** Fastify 侧提供 Push/Pull/Status 接口。

- B1. 新建 `server/src/modules/sync/routes.ts` + `service.ts`
- B2. Push endpoint:接收 changes,按 uid upsert,LWW 冲突解决
- B3. Pull endpoint:按 `updated_at > last_sync_time` 查询,返回 uid 格式数据
- B4. Status endpoint:返回远端最大 `updated_at`
- B5. 关联字段处理:Push 接收 `goal_uid` 而非 `goal_id`,service 层解析

**验证:** curl 手动 Push 一条 goal → Postgres 出现该行;Pull 能拿到;LWW 冲突自动解决

### Phase C: Electron 同步 Worker

**目标:** 应用启动后自动后台同步,用户无感。

- C1. 新建 `electron/main/sync/` 目录结构
- C2. 实现 Push:查本地 `updated_at > last_sync_time` 的行,组装 payload,调用 HTTP
- C3. 实现 Pull:调用 HTTP,解析响应,uid→id 映射,upsert 本地 sqlite
- C4. 实现调度器:启动触发 / debounce / 定时 / 手动
- C5. 新增 IPC `sync:configure`,Settings 页保存时传 base/token 给 Main
- C6. 错误处理与重试

**验证:** 在一台设备创建 goal → 另一台设备 Pull 后出现;删除同步;离线时本地正常,恢复后自动同步

### Phase D: 阿里云部署

**目标:** 同步在公网可用。

- D1. 阿里云安装 Docker
- D2. 推代码,配 .env,`docker compose up -d`
- D3. 自签证书 + nginx
- D4. Electron 连 `https://<IP>:8443`,验证同步
- D5. 配备份 cron

**验证:** 两台不同网络设备能同步

### Phase E: 多用户预留

**目标:** 为阶段 2(账号体系)预留位置,不做完整实现。

- E1. Prisma schema 每张业务表加 `user_id`(nullable,Phase 1 全为 null)
- E2. Sync endpoints 按 `user_id` 隔离(Phase 1 只有一个隐式用户)
- E3. 同步协议 payload 加 `user_id` 字段

**验证:** Typecheck 通过;现有功能不受影响

## 验证清单

Phase A 完成:
- [ ] `npm run typecheck` 通过
- [ ] 应用启动无报错,所有 CRUD 正常
- [ ] `SELECT uid, deleted_at FROM goals LIMIT 1` 返回有效 uid,null deleted_at
- [ ] 删除一条 goal 后,`SELECT * FROM goals WHERE deleted_at IS NOT NULL` 有记录
- [ ] pomodoro/stats/calendar 走 IPC 而非 HTTP(网络断开后仍可用)

Phase B 完成:
- [ ] `curl POST /api/v1/sync/push` 能写入 Postgres
- [ ] `curl POST /api/v1/sync/pull` 能返回变更
- [ ] Push 同一 uid 两次,第二次不报错(upsert)
- [ ] LWW: 先推旧 updated_at 再推新,远端保留新的

Phase C 完成:
- [ ] 应用启动 5s 后自动同步(查看 main 进程日志)
- [ ] 设备 A 创建 goal → 设备 B 30s 内可见
- [ ] 设备 A 软删 goal → 设备 B 同步后也软删
- [ ] 断网 10 分钟内 CRUD 正常,恢复后自动同步
- [ ] Settings 页"立即同步"按钮可用

Phase D 完成:
- [ ] 公网 `curl https://<IP>:8443/api/v1/health` 返回 ok
- [ ] Electron 连公网同步成功
- [ ] `pg_dump` 备份正常

## 风险与待决策

| 风险 | 影响 | 缓解 |
|---|---|---|
| uid 碰撞(8 字符 hex) | 极低概率两条记录 uid 相同 | 可改用 16 字符;加 UNIQUE 约束自动检测 |
| 关联字段映射复杂度 | Push/Pull 时 goal_id↔goal_uid 映射出错导致数据不一致 | 严格单元测试;Pull 后校验外键完整性 |
| 软删漏改 | 如果有 IPC handler 仍然硬删,同步层看不到删除 | Phase A 全量 grep `DELETE FROM` |
| 已有数据迁移 | ALTER ADD COLUMN 会给已有行自动填 uid 和 null deleted_at,但 sync_state 需初始化 | 首次同步做全量 Push;或在 migration 里初始化 sync_state |
| 多用户后的 ID 隔离 | Phase 2 加 user_id 后,同步协议要改 | Phase E 先加 nullable user_id 预留位置 |
| Electron 自签证书信任 | 自签 HTTPS 在 Electron 里默认拒绝 | 代码里对开发环境跳过证书校验;生产用 Cloudflare 不需要 |
