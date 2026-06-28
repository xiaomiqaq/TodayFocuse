# TodayFocuse 前后端拆分设计

**日期:** 2026-06-28
**状态:** 设计已通过,待生成实施计划

## Context

TodayFocuse 目前是 Electron 单体应用,所有业务逻辑(目标/任务/想法/番茄钟/复盘)跑在 main 进程,数据存在本地 SQLite。后期的诉求:

1. **多设备同步** — 同一份业务数据从不同设备访问
2. **为移动端铺路** — 未来出手机 App 或小程序
3. **未来对外开放** — 多用户场景(本版不做账号,但架构不能堵死)

这些诉求都指向同一个架构变化:**业务数据上云,客户端走 HTTP API**。

## 决策摘要

| 维度 | 决策 | 理由 |
|---|---|---|
| 部署形态 | Web + Electron + 未来移动端,共用一套 API | 最大化代码复用,Web 暂缓 |
| 后端语言 | Node.js + TypeScript | 团队栈一致,前后端类型共享 |
| Web 框架 | Fastify | TS 友好、性能好、插件干净;比 Express 现代,比 NestJS 轻 |
| ORM | Prisma | 类型安全、schema 即代码、迁移自动生成 |
| 数据库 | PostgreSQL | 生产级,平滑过渡到多用户 |
| 校验 | Zod | 运行时校验 + 类型推导一体;前后端共享同一份 schema |
| 鉴权 | 单 Bearer Token (env) | 个人用够了;以后换 JWT 加账号体系不破坏路由 |
| 部署 | Docker Compose (PG + Fastify + Nginx) | 一条命令启停,迁移/备份/升级都简单 |
| HTTPS | Nginx + Let's Encrypt | 自动续期 |
| Web 端 | **延后** | 当前重点是 Electron 改造 + 后端,Web 等架构稳定后加 |

## 架构总览

```
┌─────────────────┐   ┌─────────────────┐   ┌────────────────┐
│  Electron App   │   │   Web Browser   │   │  Mobile (未来) │
│  (现有,改造)   │   │   (延后)        │   │                │
└────────┬────────┘   └────────┬────────┘   └───────┬────────┘
         │                                │
         └──────────┬─────────────────────┘
                    │ HTTPS / Bearer Token
                    ▼
         ┌──────────────────────┐
         │  Nginx (反代 + TLS)  │
         └──────────┬───────────┘
                    ▼
         ┌──────────────────────┐
         │  Node + Fastify API  │
         └──────────┬───────────┘
                    ▼
         ┌──────────────────────┐
         │  PostgreSQL          │
         └──────────────────────┘
```

## 仓库结构

单仓库多目标,在现有结构上加几个新目录,不重组:

```
TodayFocuse/
├─ electron/              # 现有:main/preload (大幅瘦身)
│  ├─ main/
│  │  ├─ index.ts         # 简化为窗口管理 + 桌面通知
│  │  └─ ipc/
│  │     └─ desktop.ts    # 只剩 desktop:notify / pomodoro:complete
│  └─ preload/
│     └─ index.ts         # 只暴露 window.desktop
│
├─ src/                   # 现有:React renderer (复用,改造数据层)
│  ├─ api/                # 新:HTTP 客户端,按领域拆分
│  │  ├─ client.ts        # 底层 fetch 封装 (token、错误处理)
│  │  ├─ goals.ts
│  │  ├─ tasks.ts
│  │  ├─ ideas.ts
│  │  ├─ pomodoro.ts
│  │  ├─ reviews.ts
│  │  ├─ stats.ts
│  │  ├─ milestones.ts
│  │  └─ daily-focus.ts
│  ├─ stores/             # 现有:把 window.api → api
│  ├─ pages/, components/ # 现有不动
│  └─ ...
│
├─ server/                # 新:后端服务
│  ├─ prisma/
│  │  └─ schema.prisma
│  ├─ src/
│  │  ├─ modules/         # 按领域拆,每个领域自包含
│  │  │  ├─ goals/
│  │  │  │  ├─ routes.ts  # Fastify plugin,定义路由
│  │  │  │  └─ service.ts # 业务逻辑
│  │  │  ├─ tasks/
│  │  │  ├─ milestones/
│  │  │  ├─ ideas/
│  │  │  ├─ pomodoro/
│  │  │  ├─ reviews/
│  │  │  ├─ stats/
│  │  │  └─ daily-focus/
│  │  ├─ plugins/         # 横切关注点
│  │  │  ├─ auth.ts       # Bearer token 校验
│  │  │  ├─ error.ts      # 统一错误格式
│  │  │  └─ cors.ts
│  │  ├─ lib/
│  │  │  ├─ prisma.ts     # PrismaClient 单例
│  │  │  └─ env.ts        # 集中读环境变量
│  │  ├─ app.ts           # Fastify 实例装配
│  │  └─ index.ts         # 启动入口
│  ├─ Dockerfile
│  └─ package.json
│
├─ shared/                # 前后端共享(从现有 src/shared/ 扩展)
│  ├─ types.ts            # 现有,继续扩展(DTO 类型)
│  └─ schemas/            # Zod schemas,前后端引用同一份(单一来源)
│     ├─ goal.ts
│     ├─ task.ts
│     └─ ...
│
├─ scripts/
│  ├─ pack.sh             # 现有
│  └─ migrate-sqlite-to-postgres.ts  # 新:一次性数据迁移
│
├─ docker-compose.yml     # 新:本地开发 + 生产部署共用
├─ docker-compose.override.yml.example  # 本地开发覆盖配置(不进 git)
├─ nginx.conf             # 新:生产 Nginx 配置
├─ .env.example           # 新:环境变量模板
└─ ...
```

## 可扩展性原则

不强求"加新功能零修改",而是"修改的位置可预测、影响半径可控"。

1. **模块边界清晰** — 每个领域一个 `server/src/modules/<domain>/` 文件夹,固定三件套:`routes.ts` / `service.ts` / `schema.ts`。新领域要么是新增模块,要么是在某个模块内深化,跨模块扩散时一眼能看出来。

2. **接口契约稳定** — 客户端依赖的是 API 契约(`shared/types.ts` 的 DTO),不是服务端实现。后端重构内部不会破坏客户端,只要 DTO 不变。

3. **共享 schema 单一来源** — Zod schema 放 `shared/schemas/`,前后端引用同一份。改 DTO 一处改、两端同步,避免漂移。

4. **横切能力可插拔** — 横切关注点走 Fastify 插件。换 token 鉴权成 JWT 不动业务路由;加 rate limit 不动 service。

5. **演进路径** — API 路径前缀 `/api/v1/`,真到破坏性改时可以并行 `/api/v2/`。DB 用 Prisma 迁移,所有变更可追溯。

6. **模块间允许合理耦合** — 比如 `tasks` 完成 +N 给 `goals` 加进度时,task service 直接调 goal 的 service 方法,不走 IPC / 事件总线这种过度抽象。这种显式调用关系比"完全解耦"更可读。

## 后端技术细节

### Fastify 装配 (`server/src/app.ts`)

```typescript
import Fastify from 'fastify'
import { authPlugin } from './plugins/auth'
import { errorPlugin } from './plugins/error'
import { corsPlugin } from './plugins/cors'
import { goalsRoutes } from './modules/goals/routes'
// ... 其它领域

export async function buildApp() {
  const app = Fastify({ logger: true })

  await app.register(errorPlugin)
  await app.register(corsPlugin)
  await app.register(authPlugin)

  // 健康检查,不走 auth
  app.get('/api/v1/health', async () => ({ status: 'ok' }))

  // 业务路由,统一前缀
  await app.register(goalsRoutes, { prefix: '/api/v1' })
  await app.register(tasksRoutes, { prefix: '/api/v1' })
  // ...

  return app
}
```

### 模块模式 (以 goals 为例)

Zod schema 集中在 `shared/schemas/goal.ts`,前后端引用同一份:

```typescript
// shared/schemas/goal.ts
import { z } from 'zod'

export const goalInputSchema = z.object({
  title: z.string().min(1),
  description: z.string().nullable().optional(),
  level: z.enum(['big', 'small']),
  parent_id: z.number().nullable().optional(),
  target_value: z.number().nullable().optional(),
  current_value: z.number().optional(),
  start_date: z.string(),
  end_date: z.string(),
  color: z.string()
})
export type GoalInput = z.infer<typeof goalInputSchema>
```

`server/src/modules/goals/service.ts`:
```typescript
import { prisma } from '../../lib/prisma'
import type { GoalInput } from '../../../../shared/schemas/goal'

export const goalsService = {
  async list() {
    return prisma.goal.findMany({ orderBy: { end_date: 'asc' } })
  },
  async create(input: GoalInput) {
    return prisma.goal.create({ data: input })
  },
  // update, remove, ...
}
```

`server/src/modules/goals/routes.ts`:
```typescript
import { FastifyPluginAsync } from 'fastify'
import { goalInputSchema } from '../../../../shared/schemas/goal'
import { goalsService } from './service'

export const goalsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/goals', async () => goalsService.list())
  app.post('/goals', async (req, reply) => {
    const input = goalInputSchema.parse(req.body)
    const goal = await goalsService.create(input)
    reply.code(201)
    return goal
  })
  app.put('/goals/:id', async (req) => {
    const id = Number((req.params as any).id)
    const patch = goalInputSchema.partial().parse(req.body)
    return goalsService.update(id, patch)
  })
  app.delete('/goals/:id', async (req, reply) => {
    const id = Number((req.params as any).id)
    await goalsService.remove(id)
    reply.code(204)
  })
}
```

### 环境变量 (`server/src/lib/env.ts`)

```typescript
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  API_TOKEN: z.string().min(16),
  PORT: z.coerce.number().default(3000),
  CORS_ORIGIN: z.string().default('*'),
})

export const env = envSchema.parse(process.env)
```

## API 设计

REST 路由 — 现有 IPC 频道直接映射:

```
GET    /api/v1/goals                        goals:list
POST   /api/v1/goals                        goals:create
PUT    /api/v1/goals/:id                    goals:update
DELETE /api/v1/goals/:id                    goals:remove

GET    /api/v1/goals/:id/milestones         milestones:list
POST   /api/v1/goals/:id/milestones         milestones:create
PUT    /api/v1/milestones/:id               milestones:update
DELETE /api/v1/milestones/:id               milestones:remove

GET    /api/v1/tasks?scheduled_date=...     tasks:list
POST   /api/v1/tasks                        tasks:create
PUT    /api/v1/tasks/:id                    tasks:update
DELETE /api/v1/tasks/:id                    tasks:remove
POST   /api/v1/tasks/reorder                tasks:reorder
POST   /api/v1/tasks/:id/toggle             tasks:toggleCompletion
POST   /api/v1/daily-focus                  tasks:ensureDailyFocus / setDailyFocus

GET    /api/v1/pomodoro?from=&to=           pomodoro:list
POST   /api/v1/pomodoro                     pomodoro:save

GET    /api/v1/reviews/:date                reviews:get
PUT    /api/v1/reviews/:date                reviews:upsert

GET    /api/v1/stats?from=&to=              stats:range

GET    /api/v1/ideas                        ideas:list
POST   /api/v1/ideas                        ideas:create
PUT    /api/v1/ideas/:id                    ideas:update
DELETE /api/v1/ideas/:id                    ideas:remove

GET    /api/v1/health                       健康检查(不需 token)
```

**留本地、不上 API:**
- `system:notify` / `pomodoroComplete` / `onPomodoroComplete` — Electron 桌面通知属于客户端能力,主进程本地处理

**错误响应统一格式:**
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "标题不能为空" } }
```
- Zod 校验失败 → 400 + VALIDATION_ERROR
- 资源不存在 → 404 + NOT_FOUND
- Token 错 → 401 + UNAUTHORIZED
- 服务端异常 → 500 + INTERNAL_ERROR

## 客户端改造

### HTTP 客户端 (`src/api/client.ts`)

```typescript
const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '')
const TOKEN_KEY = 'tf_api_token'

export function getToken() { return localStorage.getItem(TOKEN_KEY) ?? '' }
export function setToken(t: string) { localStorage.setItem(TOKEN_KEY, t) }

export async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(getToken() && { Authorization: `Bearer ${getToken()}` })
    },
    body: body ? JSON.stringify(body) : undefined
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: res.statusText } }))
    throw new Error(err.error?.message ?? 'Request failed')
  }
  return res.status === 204 ? (undefined as T) : res.json()
}
```

### 按领域封装 (`src/api/goals.ts`)

```typescript
import { http } from './client'
import type { Goal, GoalInput } from '@/lib/types'

export const goalsApi = {
  list: () => http<Goal[]>('GET', '/api/v1/goals'),
  create: (input: GoalInput) => http<Goal>('POST', '/api/v1/goals', input),
  update: (id: number, patch: Partial<GoalInput>) =>
    http<Goal>('PUT', `/api/v1/goals/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/goals/${id}`)
}
```

聚合导出 (`src/api/index.ts`):
```typescript
export { goalsApi as goals } from './goals'
export { tasksApi as tasks } from './tasks'
// ...
```

**好处:** store 里的 `window.api.goals.list()` 只需全局替换成 `api.goals.list()`,函数签名完全一致。

### Electron 设置页

新增设置页:
- API Base URL (默认 `http://localhost:3000` 开发期,生产填 `https://your-domain.com`)
- API Token (用户输入)
- 连接测试按钮

Token 存 localStorage。**首次启动如果没 token,引导用户去设置页。**

## 数据迁移

**一次性脚本** `scripts/migrate-sqlite-to-postgres.ts`:

```typescript
import Database from 'better-sqlite3'
import { PrismaClient } from '@prisma/client'

const sqlite = new Database('<path-to-old-db.sqlite>')
const prisma = new PrismaClient()

async function main() {
  // goals
  const goals = sqlite.prepare('SELECT * FROM goals').all()
  for (const g of goals) await prisma.goal.create({ data: normalizeGoal(g) })
  // tasks, ideas, milestones, pomodoro_sessions, daily_reviews, daily_focus ...
}

main().then(() => console.log('done'))
```

本地跑一次,把现有 SQLite 数据灌进 Postgres,然后归档 SQLite 文件。**脚本独立运行,不嵌入应用本身。**

## 部署架构

### Docker Compose

```yaml
# docker-compose.yml (生产用)
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: todayfocuse
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER}"]
    restart: unless-stopped

  server:
    build: ./server
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/todayfocuse
      API_TOKEN: ${API_TOKEN}
    depends_on:
      postgres: { condition: service_healthy }
    restart: unless-stopped

  nginx:
    image: nginx:alpine
    ports: ["80:80", "443:443"]
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./certs:/etc/letsencrypt
      - ./certbot-www:/var/www/certbot
    depends_on: [server]
    restart: unless-stopped

volumes:
  postgres_data:
```

### 本地开发

**Postgres 用 Docker,Server 和 Electron 直接 npm run dev。**

```yaml
# docker-compose.override.yml (本地开发,不进 git)
services:
  postgres:
    ports: ["5432:5432"]
  # 不起 server,不起 nginx
```

```bash
# 本地启动流程
docker compose up -d postgres          # 只起 PG
cd server && npm run dev               # ts-node --watch src/index.ts
cd .. && npm run dev                   # Electron 连 http://localhost:3000
```

**用户先在本地体验完整流程,觉得 OK 再部署到阿里云。**

### Server Dockerfile

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
```

### Nginx 配置

```nginx
server {
    listen 80;
    server_name your-domain.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl;
    server_name your-domain.com;
    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location /api/ {
        proxy_pass http://server:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

### 首次部署流程

```bash
# 服务器装 Docker
ssh root@43.108.14.185 'curl -fsSL https://get.docker.com | sh'

# clone + 配置
ssh root@43.108.14.185
  git clone https://github.com/xiaomiqaq/TodayFocuse.git
  cd TodayFocuse
  cp .env.example .env
  # 编辑 .env 填 POSTGRES_PASSWORD, API_TOKEN

# 起服务
docker compose up -d

# 拿证书 (需要域名已经 DNS 解析过来)
docker run --rm -v ./certs:/etc/letsencrypt -v ./certbot-www:/var/www/certbot \
  certbot/certbot certonly --web -w /var/www/certbot -d your-domain.com

# 重启 nginx 启用 HTTPS
docker compose restart nginx

# 证书自动续期 cron
echo '0 3 * * * cd /root/TodayFocuse && docker run --rm -v ./certs:/etc/letsencrypt -v ./certbot-www:/var/www/certbot certbot/certbot renew && docker compose restart nginx' | crontab -
```

### 备份

```bash
# crontab 每天凌晨 4 点
0 4 * * * docker compose exec -T postgres pg_dump -U todayfocuse todayfocuse > ~/backups/tf-$(date +\%F).sql.gz
# 配 find 清理 7 天前的
```

## 实施阶段

每一阶段都有可验证的产出,做完一阶段再开下一阶段。

### Phase 1: 纵向切片 — Goals 端到端打通

- `server/` 骨架:Fastify + Prisma + TypeScript
- `docker-compose.yml`:仅本地 PG(端口 5432 暴露)
- Prisma schema:只建 `goals` 表
- `goals` 模块:routes + service + schema
- Fastify 装配:auth + error 插件 + goals 路由
- 客户端 `src/api/`:client + goals
- 改造 goalStore:`window.api.goals.*` → `api.goals.*`
- Electron 设置页:API Base + Token
- **验证:** Electron 能连本地后端 (`http://localhost:3000`) 增删改查目标

这一阶段证明全链路通,DB → API → HTTP client → store → UI。

### Phase 2: 完整后端 + Electron 全面切换

- Prisma schema 补齐:tasks / milestones / task_completions / ideas / pomodoro_sessions / daily_reviews / daily_focus
- 所有领域模块:routes + service + schema
- `shared/schemas/`:所有 Zod schemas
- 全部 store 切到 `api.*`
- 删除:`electron/main/db/`、`electron/main/ipc/` 业务 handler、`better-sqlite3` 依赖
- preload 简化为只暴露 `window.desktop` (notify)
- **验证:** Electron 全功能跑在本地后端

### Phase 3: 数据迁移

- `scripts/migrate-sqlite-to-postgres.ts`
- 本地跑一次,验证现有数据进 Postgres
- **验证:** Electron 打开看到旧数据

### Phase 4: 上线(用户本地体验 OK 后才做)

- 买域名 + DNS 指向 43.108.14.185
- 服务器装 Docker
- 部署 docker compose,certbot 拿证书
- 备份 cron 配好
- Electron 设置页填生产 URL + token
- **验证:** 公网访问 + Electron 连生产

### Phase 5 (延后): Web 端

- 加 Vite web 构建目标,复用 `src/` 代码
- Nginx 静态托管 web bundle
- **验证:** 浏览器打开能用

## 验证清单

Phase 1 完成验证:
- [ ] `docker compose up -d postgres` 能起 PG,`psql` 连上能看到 goals 表
- [ ] `curl -H "Authorization: Bearer <token>" http://localhost:3000/api/v1/goals` 返回 `[]`
- [ ] Electron 设置页填入 token 后,创建目标 → 后端 PG 里出现该行
- [ ] 关闭重开 Electron,目标还在

Phase 2 完成验证:
- [ ] 所有领域都能正常增删改查
- [ ] `grep -r "window.api" src/` 只剩 `src/api/index.ts` 的兼容层(或完全没有)
- [ ] `better-sqlite3` 从 `package.json` 移除,`npm install` 后 Electron 仍能启动
- [ ] Electron 启动日志没有 SQLite 相关错误

Phase 3 完成验证:
- [ ] 迁移脚本跑完无报错
- [ ] PG 中 goals/tasks/ideas 行数 = 旧 SQLite 中对应表行数
- [ ] Electron 显示历史数据

Phase 4 完成验证:
- [ ] `https://your-domain.com/api/v1/health` 返回 `{"status":"ok"}`
- [ ] Electron 切换 API Base 到生产 URL,功能正常
- [ ] 关闭本机网络后 Electron 数据不可访问(说明真的走了远程)
- [ ] `docker compose exec postgres pg_dump` 能成功导出
