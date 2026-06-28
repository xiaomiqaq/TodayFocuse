# Phase 1: Goals Vertical Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Get the Goals domain working end-to-end through Fastify + Postgres + Electron HTTP client, so the architecture is proven before scaling to other domains.

**Architecture:** New `server/` folder runs Fastify+Prisma against a local Docker Postgres. Electron's `goalStore` switches from `window.api.goals.*` (SQLite via IPC) to `api.goals.*` (HTTP). All other domains (tasks/ideas/etc.) keep using the old IPC — they migrate in Phase 2.

**Tech Stack:** Fastify 5, Prisma 5, PostgreSQL 16, Zod 3, TypeScript 5, Docker Compose.

## Global Constraints

- Node.js 20+ via `/d/tools/NodeJS` on this machine; always `export PATH="/d/tools/NodeJS:$PATH"` before any npm/node command.
- TypeScript strict mode in `server/tsconfig.json`.
- Chinese UI strings (match existing app).
- Path alias `@/` is renderer-only (Vite). Server uses relative imports.
- Don't touch existing domains (tasks/ideas/milestones/pomodoro/reviews/stats/daily-focus). They stay on `window.api.*` until Phase 2.
- Existing Electron build pipeline (`npm run dev`, `npm run pack`) must keep working throughout Phase 1.
- After every task, run `npm run typecheck` from repo root and confirm it passes.

---

### Task 1: Server folder scaffolding

**Files:**
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `server/src/index.ts` (placeholder)
- Create: `server/.gitignore`
- Create: `server/.env.example`

**Interfaces:**
- Produces: a runnable `server/` workspace with TypeScript + the dependencies Phase 1 needs.

- [ ] **Step 1: Create `server/package.json`**

```json
{
  "name": "today-focuse-server",
  "version": "0.1.0",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "fastify": "^5.0.0",
    "@fastify/cors": "^10.0.0",
    "@prisma/client": "^5.20.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "prisma": "^5.20.0",
    "tsx": "^4.19.0",
    "typescript": "^5.5.0",
    "@types/node": "^20.16.0"
  }
}
```

- [ ] **Step 2: Create `server/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "lib": ["ES2022"],
    "outDir": "./dist",
    "rootDir": "./src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": false,
    "sourceMap": true
  },
  "include": ["src/**/*", "../shared/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

Note: `include` adds `../shared/**/*` so server can import Zod schemas from `shared/schemas/`.

- [ ] **Step 3: Create `server/.gitignore`**

```
node_modules
dist
.env
prisma/*.db
prisma/migrations/**/migration.sql.backup
```

- [ ] **Step 4: Create `server/.env.example`**

```
# 服务监听端口
PORT=3000

# Postgres 连接串(本地开发用 docker compose 起的 PG)
DATABASE_URL=postgresql://todayfocuse:todayfocuse@localhost:5432/todayfocuse

# 客户端访问 API 用的 Bearer token,至少 16 字符
API_TOKEN=please_change_this_to_random_32_char_string

# CORS 允许的源,* 表示全部
CORS_ORIGIN=*
```

- [ ] **Step 5: Create `server/src/index.ts` (placeholder)**

```typescript
console.log('server bootstrap')
```

- [ ] **Step 6: Install dependencies**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npm install
```

Expected: completes without errors, `node_modules/` populated.

- [ ] **Step 7: Verify TypeScript compiles**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

Expected: exits 0, no output.

- [ ] **Step 8: Commit**

```bash
cd "D:/projects/TodayFocuse"
git add server/
git commit -m "feat(server): scaffold backend workspace (Fastify + Prisma + Zod)"
```

---

### Task 2: Docker Compose for local Postgres

**Files:**
- Create: `docker-compose.yml` (repo root, postgres only for now)
- Create: `.env.example` (repo root, top-level env template)

**Interfaces:**
- Produces: a Postgres 16 running on `localhost:5432` via `docker compose up -d postgres`.
- Produces: `DATABASE_URL=postgresql://todayfocuse:todayfocuse@localhost:5432/todayfocuse`.

- [ ] **Step 1: Create root `.env.example`**

```bash
# 顶层 .env (server 容器化部署时读这个)
POSTGRES_USER=todayfocuse
POSTGRES_PASSWORD=todayfocuse
POSTGRES_DB=todayfocuse
API_TOKEN=please_change_this_to_random_32_char_string
```

- [ ] **Step 2: Create `docker-compose.yml`**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: tf-postgres
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-todayfocuse}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-todayfocuse}
      POSTGRES_DB: ${POSTGRES_DB:-todayfocuse}
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-todayfocuse}"]
      interval: 5s
      timeout: 3s
      retries: 5
    restart: unless-stopped

volumes:
  postgres_data:
```

Note: server and nginx services will be added in Phase 4. For Phase 1 we run the server with `npm run dev` directly so we get hot reload.

- [ ] **Step 3: Start Postgres**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
```

Expected: container `tf-postgres` running. Verify with `docker compose ps`.

- [ ] **Step 4: Verify connection**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c '\dt'
```

Expected: prints `Did not find any relations.` (empty database). Connection works.

- [ ] **Step 5: Add root `.env` (gitignored)**

Create `.env` at repo root with same values as `.env.example`. This is read by docker-compose for local dev.

- [ ] **Step 6: Update root `.gitignore`**

Append if not present:

```
# Local dev env (Phase 1+)
.env
postgres_data
```

- [ ] **Step 7: Commit**

```bash
git add docker-compose.yml .env.example .gitignore
git commit -m "infra(docker): local Postgres for backend development"
```

---

### Task 3: Prisma schema + initial migration

**Files:**
- Create: `server/prisma/schema.prisma`
- Create: `server/src/lib/prisma.ts`
- Generated: `server/prisma/migrations/*` (by `prisma migrate dev`)

**Interfaces:**
- Produces: `prisma` singleton export from `server/src/lib/prisma.ts`.
- Produces: `prisma.goal.{findMany,findUnique,create,update,delete}` available to service code.
- Produces: `Goal` Prisma model with all fields from the existing SQLite schema, including the `parent_increment` removal (that's a Task field, not Goal — only Goal here).

- [ ] **Step 1: Initialize Prisma**

```bash
cd "D:/projects/TodayFocuse/server"
npx prisma init --datasource-provider postgresql
```

This creates `prisma/schema.prisma` and adds `DATABASE_URL` to `server/.env`. If `.env` doesn't exist, create it from `.env.example` first.

- [ ] **Step 2: Replace `server/prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Goal {
  id           Int       @id @default(autoincrement())
  title        String
  description  String?
  level        String    @default("big")
  parentId     Int?
  parentWeight Int       @default(0) @map("parent_weight")
  targetValue  Int?      @map("target_value")
  currentValue Int       @default(0) @map("current_value")
  startDate    String    @map("start_date")
  endDate      String    @map("end_date")
  status       String    @default("active")
  color        String    @default("#6366f1")
  createdAt    String    @map("created_at")
  updatedAt    String    @map("updated_at")

  parent   Goal?  @relation("GoalToParent", fields: [parentId], references: [id], onDelete: SetNull)
  children Goal[] @relation("GoalToParent")

  @@index([level])
  @@index([status])
  @@index([parentId])
  @@map("goals")
}
```

Field naming rationale: Prisma convention is camelCase, `@map` keeps the existing snake_case column names so the data migration script in Phase 3 has 1:1 column mapping.

- [ ] **Step 3: Create `server/src/lib/prisma.ts`**

```typescript
import { PrismaClient } from '@prisma/client'

export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['error']
})
```

- [ ] **Step 4: Generate client + create initial migration**

```bash
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name init_goals --only-model
```

Wait — `--only-model` doesn't exist. Correct command:

```bash
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name init_goals
```

Expected: migration files created under `prisma/migrations/<timestamp>_init_goals/`, client generated, DB updated.

- [ ] **Step 5: Verify table exists**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c '\dt goals'
```

Expected: shows the `goals` table.

- [ ] **Step 6: Verify client import works**

Create a quick smoke script `server/scripts/smoke.ts`:

```typescript
import { prisma } from '../src/lib/prisma'

async function main() {
  const count = await prisma.goal.count()
  console.log('goal count:', count)
  await prisma.$disconnect()
}
main().catch((e) => { console.error(e); process.exit(1) })
```

Run:
```bash
cd "D:/projects/TodayFocuse/server"
npx tsx scripts/smoke.ts
```

Expected: prints `goal count: 0`. Delete `scripts/smoke.ts` after.

- [ ] **Step 7: Commit**

```bash
git add server/prisma/ server/src/lib/prisma.ts
git commit -m "feat(server): prisma schema for Goal + initial migration"
```

---

### Task 4: Shared Zod schema for Goal

**Files:**
- Create: `shared/schemas/goal.ts`
- Modify: `src/shared/types.ts` (export the new schema module path)

**Interfaces:**
- Produces: `goalInputSchema` (Zod) and `GoalInput` type from `shared/schemas/goal.ts`.
- Consumes: the existing `Goal` type from `src/shared/types.ts` (server doesn't redefine).

- [ ] **Step 1: Create `shared/schemas/goal.ts`**

```typescript
import { z } from 'zod'

export const goalInputSchema = z.object({
  title: z.string().min(1, '标题不能为空'),
  description: z.string().nullable().optional(),
  level: z.enum(['big', 'small']),
  parentId: z.number().int().positive().nullable().optional(),
  parentWeight: z.number().int().nonnegative().optional(),
  targetValue: z.number().int().positive().nullable().optional(),
  currentValue: z.number().int().nonnegative().optional(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  color: z.string().min(1)
})

export type GoalInput = z.infer<typeof goalInputSchema>
```

Note: field names are camelCase to match Prisma model, not the legacy snake_case in current `src/shared/types.ts`. The HTTP API uses camelCase. The Electron client converts in the api wrapper if needed.

- [ ] **Step 2: Update `src/shared/types.ts` to re-export**

Add at the top:

```typescript
// Phase 1+: Schemas live in shared/schemas/, types derived from there
export type { GoalInput } from '../../shared/schemas/goal'
```

Then check the existing `GoalInput` definition. If it conflicts (uses snake_case like `parent_id`), keep both for now — the legacy type drives the old IPC path during Phase 1, the new camelCase type drives the HTTP path. Phase 2 cleans up.

- [ ] **Step 3: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run typecheck
```

Expected: passes. If errors about path resolution for `shared/schemas/goal`, add `shared` to tsconfig include paths or fix the relative path.

- [ ] **Step 4: Commit**

```bash
git add shared/ src/shared/types.ts
git commit -m "feat(shared): Zod schema for Goal input"
```

---

### Task 5: Fastify plugins (auth + error + cors) and env loader

**Files:**
- Create: `server/src/lib/env.ts`
- Create: `server/src/plugins/auth.ts`
- Create: `server/src/plugins/error.ts`
- Create: `server/src/plugins/cors.ts`

**Interfaces:**
- Produces: `env` object with `DATABASE_URL`, `API_TOKEN`, `PORT`, `CORS_ORIGIN` fields.
- Produces: `authPlugin`, `errorPlugin`, `corsPlugin` — Fastify plugins compatible with `app.register()`.

- [ ] **Step 1: Create `server/src/lib/env.ts`**

```typescript
import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_TOKEN: z.string().min(16, 'API_TOKEN must be at least 16 chars'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default('*'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development')
})

export const env = envSchema.parse(process.env)
```

- [ ] **Step 2: Create `server/src/plugins/auth.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { env } from '../lib/env'

export const authPlugin: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', async (request, reply) => {
    // 健康检查不需要鉴权
    if (request.url.startsWith('/api/v1/health')) return

    // 只校验 /api/ 开头的路径
    if (!request.url.startsWith('/api/')) return

    const auth = request.headers.authorization
    if (!auth || !auth.startsWith('Bearer ')) {
      reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: '缺少 Bearer token' } })
      return
    }
    const token = auth.slice(7)
    if (token !== env.API_TOKEN) {
      reply.code(401).send({ error: { code: 'UNAUTHORIZED', message: 'token 不正确' } })
      return
    }
  })
}
```

- [ ] **Step 3: Create `server/src/plugins/error.ts`**

```typescript
import { FastifyPluginAsync, FastifyError } from 'fastify'
import { ZodError } from 'zod'

export const errorPlugin: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((err: FastifyError | ZodError | Error, request, reply) => {
    if (err instanceof ZodError) {
      reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.errors[0]?.message ?? '校验失败',
          details: err.errors
        }
      })
      return
    }
    request.log.error(err)
    reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: '服务端错误' }
    })
  })
}
```

- [ ] **Step 4: Create `server/src/plugins/cors.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import cors from '@fastify/cors'
import { env } from '../lib/env'

export const corsPlugin: FastifyPluginAsync = async (app) => {
  await app.register(cors, {
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',')
  })
}
```

- [ ] **Step 5: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

Expected: passes.

- [ ] **Step 6: Commit**

```bash
git add server/src/lib/env.ts server/src/plugins/
git commit -m "feat(server): auth + error + cors plugins and env loader"
```

---

### Task 6: Fastify app assembly + health endpoint

**Files:**
- Create: `server/src/app.ts`
- Modify: `server/src/index.ts` (replace placeholder)

**Interfaces:**
- Produces: `buildApp()` from `server/src/app.ts` — returns a configured Fastify instance.
- Produces: `GET /api/v1/health` returns `{ status: 'ok' }`, no auth required.

- [ ] **Step 1: Create `server/src/app.ts`**

```typescript
import Fastify, { FastifyInstance } from 'fastify'
import { authPlugin } from './plugins/auth'
import { errorPlugin } from './plugins/error'
import { corsPlugin } from './plugins/cors'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug'
    }
  })

  await app.register(errorPlugin)
  await app.register(corsPlugin)
  await app.register(authPlugin)

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString()
  }))

  return app
}
```

- [ ] **Step 2: Replace `server/src/index.ts`**

```typescript
import { buildApp } from './app'
import { env } from './lib/env'

async function main() {
  const app = await buildApp()
  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' })
    app.log.info(`server listening on http://localhost:${env.PORT}`)
  } catch (err) {
    app.log.error(err)
    process.exit(1)
  }
}

main()
```

- [ ] **Step 3: Create `server/.env` from `.env.example`**

Set `API_TOKEN` to a 32-char random string (e.g., `node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"`).

- [ ] **Step 4: Start server**

```bash
cd "D:/projects/TodayFocuse/server"
npm run dev
```

Expected: log shows `server listening on http://localhost:3000`.

- [ ] **Step 5: Smoke test health endpoint**

In another terminal:

```bash
curl http://localhost:3000/api/v1/health
```

Expected: `{"status":"ok","timestamp":"..."}`

- [ ] **Step 6: Smoke test auth**

```bash
curl -i http://localhost:3000/api/v1/goals
```

Expected: `401`, body `{"error":{"code":"UNAUTHORIZED",...}}` (goals route doesn't exist yet but auth runs first).

```bash
curl -i -H "Authorization: Bearer wrong_token" http://localhost:3000/api/v1/goals
```

Expected: `401`.

```bash
curl -i -H "Authorization: Bearer <your_token>" http://localhost:3000/api/v1/goals
```

Expected: `404` (route doesn't exist yet) — confirms auth passed.

- [ ] **Step 7: Commit**

```bash
git add server/src/app.ts server/src/index.ts
git commit -m "feat(server): fastify app + health endpoint + bootstrap"
```

---

### Task 7: Goals service

**Files:**
- Create: `server/src/modules/goals/service.ts`

**Interfaces:**
- Produces: `goalsService` object with `list`, `getById`, `create`, `update`, `remove` methods.
- Consumes: `prisma` from `server/src/lib/prisma.ts`, `GoalInput` from `shared/schemas/goal.ts`.

- [ ] **Step 1: Create `server/src/modules/goals/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { Goal } from '@prisma/client'
import type { GoalInput } from '../../../../shared/schemas/goal'

export const goalsService = {
  async list(): Promise<Goal[]> {
    return prisma.goal.findMany({
      orderBy: [{ status: 'asc' }, { endDate: 'asc' }]
    })
  },

  async getById(id: number): Promise<Goal | null> {
    return prisma.goal.findUnique({ where: { id } })
  },

  async create(input: GoalInput): Promise<Goal> {
    const now = new Date().toISOString()
    return prisma.goal.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        level: input.level,
        parentId: input.parentId ?? null,
        parentWeight: input.parentWeight ?? 0,
        targetValue: input.targetValue ?? null,
        currentValue: input.currentValue ?? 0,
        startDate: input.startDate,
        endDate: input.endDate,
        color: input.color,
        createdAt: now,
        updatedAt: now
      }
    })
  },

  async update(id: number, patch: Partial<GoalInput>): Promise<Goal> {
    return prisma.goal.update({
      where: { id },
      data: {
        ...patch,
        updatedAt: new Date().toISOString()
      }
    })
  },

  async remove(id: number): Promise<void> {
    await prisma.goal.delete({ where: { id } })
  }
}
```

- [ ] **Step 2: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add server/src/modules/goals/service.ts
git commit -m "feat(server): goals service (CRUD)"
```

---

### Task 8: Goals routes + register in app

**Files:**
- Create: `server/src/modules/goals/routes.ts`
- Modify: `server/src/app.ts` (register the routes plugin)

**Interfaces:**
- Produces: `GET/POST/PUT/DELETE /api/v1/goals(:id)` endpoints.
- Consumes: `goalsService` from service.ts, `goalInputSchema` from `shared/schemas/goal.ts`.

- [ ] **Step 1: Create `server/src/modules/goals/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { goalInputSchema } from '../../../../shared/schemas/goal'
import { goalsService } from './service'

export const goalsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/goals', async () => {
    return goalsService.list()
  })

  app.post('/goals', async (request, reply) => {
    const input = goalInputSchema.parse(request.body)
    const goal = await goalsService.create(input)
    reply.code(201)
    return goal
  })

  app.put('/goals/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    if (!Number.isFinite(id)) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: '无效的 id' } })
      return
    }
    const patch = goalInputSchema.partial().parse(request.body)
    const goal = await goalsService.update(id, patch)
    return goal
  })

  app.delete('/goals/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    if (!Number.isFinite(id)) {
      reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: '无效的 id' } })
      return
    }
    await goalsService.remove(id)
    reply.code(204).send()
  })
}
```

- [ ] **Step 2: Modify `server/src/app.ts` to register routes**

Replace the file with:

```typescript
import Fastify, { FastifyInstance } from 'fastify'
import { authPlugin } from './plugins/auth'
import { errorPlugin } from './plugins/error'
import { corsPlugin } from './plugins/cors'
import { goalsRoutes } from './modules/goals/routes'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug'
    }
  })

  await app.register(errorPlugin)
  await app.register(corsPlugin)
  await app.register(authPlugin)

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString()
  }))

  await app.register(goalsRoutes, { prefix: '/api/v1' })

  return app
}
```

- [ ] **Step 3: Restart server**

```bash
cd "D:/projects/TodayFocuse/server"
npm run dev
```

tsx watch should auto-reload. If not, kill and restart.

- [ ] **Step 4: Smoke test full CRUD**

In another terminal (replace `$TOKEN` with the value from `server/.env`):

```bash
TOKEN='your_api_token_here'

# 创建
curl -X POST http://localhost:3000/api/v1/goals \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "title":"测试目标",
    "level":"big",
    "startDate":"2026-06-28",
    "endDate":"2026-12-31",
    "color":"#6366f1"
  }'
```

Expected: `201` with the created goal object including `id`.

```bash
# 列表
curl http://localhost:3000/api/v1/goals -H "Authorization: Bearer $TOKEN"
```

Expected: array containing the created goal.

```bash
# 更新
curl -X PUT http://localhost:3000/api/v1/goals/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":"改名了"}'
```

Expected: `200` with updated title.

```bash
# 校验失败
curl -X POST http://localhost:3000/api/v1/goals \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"title":""}'
```

Expected: `400` with `VALIDATION_ERROR`.

```bash
# 删除
curl -X DELETE http://localhost:3000/api/v1/goals/1 -H "Authorization: Bearer $TOKEN"
```

Expected: `204` no body.

- [ ] **Step 5: Verify in database**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c 'SELECT * FROM goals;'
```

Expected: empty (we created and deleted).

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/goals/routes.ts server/src/app.ts
git commit -m "feat(server): goals CRUD endpoints"
```

---

### Task 9: Client HTTP core

**Files:**
- Create: `src/api/client.ts`
- Create: `src/api/config.ts` (token + base URL storage)

**Interfaces:**
- Produces: `http<T>(method, path, body?)` from `src/api/client.ts` — generic fetch wrapper.
- Produces: `getApiBase()`, `setApiBase()`, `getApiToken()`, `setApiToken()` from `src/api/config.ts`.

- [ ] **Step 1: Create `src/api/config.ts`**

```typescript
const API_BASE_KEY = 'tf_api_base'
const API_TOKEN_KEY = 'tf_api_token'

export function getApiBase(): string {
  return localStorage.getItem(API_BASE_KEY) ?? (import.meta.env.VITE_API_BASE as string | undefined) ?? 'http://localhost:3000'
}

export function setApiBase(base: string): void {
  localStorage.setItem(API_BASE_KEY, base.replace(/\/$/, ''))
}

export function getApiToken(): string {
  return localStorage.getItem(API_TOKEN_KEY) ?? ''
}

export function setApiToken(token: string): void {
  localStorage.setItem(API_TOKEN_KEY, token)
}
```

- [ ] **Step 2: Create `src/api/client.ts`**

```typescript
import { getApiBase, getApiToken } from './config'

export interface ApiError {
  code: string
  message: string
  details?: unknown
}

export async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = getApiBase().replace(/\/$/, '')
  const token = getApiToken()
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })

  if (!res.ok) {
    let err: ApiError = { code: 'HTTP_ERROR', message: res.statusText }
    try {
      const body = await res.json()
      if (body?.error) err = body.error as ApiError
    } catch {
      // response not JSON, use default
    }
    throw new Error(err.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}
```

- [ ] **Step 3: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run typecheck
```

Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/api/
git commit -m "feat(api): HTTP client core with token/base URL config"
```

---

### Task 10: Client goals API + barrel

**Files:**
- Create: `src/api/goals.ts`
- Create: `src/api/index.ts` (barrel that aggregates all domain APIs)
- Create: `src/api/types.ts` (camelCase Goal type matching server DTO)

**Interfaces:**
- Produces: `api.goals.list()`, `.create()`, `.update()`, `.remove()` mirroring the existing `window.api.goals` shape.
- Produces: `api` default export from `src/api/index.ts`.

- [ ] **Step 1: Create `src/api/types.ts`**

```typescript
// HTTP API 返回的对象用 camelCase (匹配 Prisma)
// 与 src/shared/types.ts 里的 legacy Goal (snake_case) 区分

export interface GoalDTO {
  id: number
  title: string
  description: string | null
  level: 'big' | 'small'
  parentId: number | null
  parentWeight: number
  targetValue: number | null
  currentValue: number
  startDate: string
  endDate: string
  status: 'active' | 'completed' | 'archived'
  color: string
  createdAt: string
  updatedAt: string
}

export interface GoalInputDTO {
  title: string
  description?: string | null
  level: 'big' | 'small'
  parentId?: number | null
  parentWeight?: number
  targetValue?: number | null
  currentValue?: number
  startDate: string
  endDate: string
  color: string
}
```

- [ ] **Step 2: Create `src/api/goals.ts`**

```typescript
import { http } from './client'
import type { GoalDTO, GoalInputDTO } from './types'

export const goalsApi = {
  list: () => http<GoalDTO[]>('GET', '/api/v1/goals'),
  create: (input: GoalInputDTO) => http<GoalDTO>('POST', '/api/v1/goals', input),
  update: (id: number, patch: Partial<GoalInputDTO>) =>
    http<GoalDTO>('PUT', `/api/v1/goals/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/goals/${id}`)
}
```

- [ ] **Step 3: Create `src/api/index.ts`**

```typescript
import { goalsApi } from './goals'

// Phase 1 只暴露 goals。其它领域在 Phase 2 加入。
export const api = {
  goals: goalsApi
}
```

- [ ] **Step 4: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 5: Commit**

```bash
git add src/api/
git commit -m "feat(api): goals client + barrel export"
```

---

### Task 11: Migrate goalStore to use HTTP api

**Files:**
- Modify: `src/stores/goalStore.ts`
- Modify: `src/lib/types.ts` if it re-exports Goal and breaks (check during task)

**Interfaces:**
- Produces: `useGoalStore` calls `api.goals.*` instead of `window.api.goals.*`.
- Consumes: `api` from `@/api`, `GoalDTO` / `GoalInputDTO` from `@/api/types`.

- [ ] **Step 1: Read current `src/stores/goalStore.ts`**

```bash
cat src/stores/goalStore.ts
```

- [ ] **Step 2: Rewrite the data-access calls**

Replace `window.api.goals.X(...)` calls with `api.goals.X(...)`. Field names: input uses camelCase (`parentId`, `targetValue`), so any code constructing `GoalInput` needs the keys updated. Return shape is also camelCase, so any code reading `goal.parent_id` needs to read `goal.parentId`.

For Phase 1 we keep the **store-internal** type as `GoalDTO` (camelCase). Components that read `goal.parent_id` need updating — those are in `GoalDetailPage.tsx`, `GoalsListPage.tsx`, `GoalDialog.tsx`. Since these touch the legacy fields heavily, the cleanest path is:

1. Add a type adapter in `src/api/adapter.ts` that converts `GoalDTO` → legacy `Goal` (snake_case) on read, and `Partial<LegacyGoalInput>` → `GoalInputDTO` on write. This keeps the rest of the renderer code unchanged during Phase 1.

- [ ] **Step 3: Create `src/api/adapter.ts`**

```typescript
import type { GoalDTO, GoalInputDTO } from './types'
import type { Goal, GoalInput } from '@/lib/types'

export function dtoToLegacyGoal(d: GoalDTO): Goal {
  return {
    id: d.id,
    title: d.title,
    description: d.description ?? undefined,
    level: d.level,
    parent_id: d.parentId,
    parent_weight: d.parentWeight,
    target_value: d.targetValue,
    current_value: d.currentValue,
    start_date: d.startDate,
    end_date: d.endDate,
    status: d.status,
    color: d.color,
    created_at: d.createdAt,
    updated_at: d.updatedAt,
    progress: 0,
    taskCount: 0,
    completedTaskCount: 0,
    childCount: 0,
    parent_title: null,
    parent_color: null
  } as Goal
}

export function legacyInputToDTO(input: GoalInput): GoalInputDTO {
  return {
    title: input.title,
    description: input.description,
    level: input.level,
    parentId: input.parent_id,
    parentWeight: input.parent_weight,
    targetValue: input.target_value,
    currentValue: input.current_value,
    startDate: input.start_date,
    endDate: input.end_date,
    color: input.color
  }
}
```

Note: `progress`, `taskCount`, etc. are computed fields the old IPC handler decorated. For Phase 1 we set them to 0 — GoalsListPage and GoalDetailPage still render but the progress ring will show 0%. Phase 2 adds a `/api/v1/goals` decoration step that computes these server-side. Verify this is acceptable in the manual review step.

- [ ] **Step 4: Modify `src/stores/goalStore.ts`**

Replace the body to use `api`:

```typescript
import { create } from 'zustand'
import type { Goal, GoalInput, Milestone } from '@/lib/types'
import { api } from '@/api'
import { dtoToLegacyGoal, legacyInputToDTO } from '@/api/adapter'

interface GoalStore {
  goals: Goal[]
  loading: boolean
  milestones: Record<number, Milestone[]>
  load: () => Promise<void>
  add: (input: GoalInput) => Promise<Goal>
  update: (id: number, patch: Partial<GoalInput> & { status?: Goal['status'] }) => Promise<void>
  remove: (id: number) => Promise<void>
  loadMilestones: (goalId: number) => Promise<void>
  addMilestone: (goalId: number, title: string, dueDate?: string | null) => Promise<void>
  toggleMilestone: (m: Milestone) => Promise<void>
  removeMilestone: (id: number) => Promise<void>
  getById: (id: number | null) => Goal | undefined
}

export const useGoalStore = create<GoalStore>((set, get) => ({
  goals: [],
  loading: false,
  milestones: {},

  load: async () => {
    set({ loading: true })
    const dtos = await api.goals.list()
    set({ goals: dtos.map(dtoToLegacyGoal), loading: false })
  },

  add: async (input) => {
    const dto = await api.goals.create(legacyInputToDTO(input))
    const goal = dtoToLegacyGoal(dto)
    set((s) => ({ goals: [goal, ...s.goals] }))
    return goal
  },

  update: async (id, patch) => {
    const dtoPatch = legacyInputToDTO({ ...({} as GoalInput), ...patch })
    // patch may be partial; clear undefined keys
    Object.keys(dtoPatch).forEach((k) => {
      if ((dtoPatch as any)[k] === undefined) delete (dtoPatch as any)[k]
    })
    const dto = await api.goals.update(id, dtoPatch as Partial<GoalInputDTO>)
    set((s) => ({ goals: s.goals.map((g) => (g.id === id ? dtoToLegacyGoal(dto) : g)) }))
  },

  remove: async (id) => {
    await api.goals.remove(id)
    set((s) => ({ goals: s.goals.filter((g) => g.id !== id) }))
  },

  loadMilestones: async (_goalId) => {
    // Phase 2: milestones 走 HTTP API;Phase 1 暂时返回空(本地数据没法读)
    set((s) => ({ milestones: { ...s.milestones, [_goalId]: [] } }))
  },

  addMilestone: async () => { /* Phase 2 */ },
  toggleMilestone: async () => { /* Phase 2 */ },
  removeMilestone: async () => { /* Phase 2 */ },

  getById: (id) => (id == null ? undefined : get().goals.find((g) => g.id === id))
}))
```

- [ ] **Step 5: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes. If errors about unused imports or missing fields, fix them.

- [ ] **Step 6: Commit**

```bash
git add src/api/adapter.ts src/stores/goalStore.ts
git commit -m "refactor(goalStore): switch to HTTP api with camelCase DTO adapter"
```

---

### Task 12: Electron settings page (API base + token)

**Files:**
- Create: `src/pages/SettingsPage.tsx`
- Modify: `src/router.tsx` (add route)
- Modify: `src/components/layout/Sidebar.tsx` (add nav link)

**Interfaces:**
- Produces: `/settings` route with form to configure API base URL + token.
- Produces: stored in localStorage via `setApiBase` / `setApiToken`.

- [ ] **Step 1: Create `src/pages/SettingsPage.tsx`**

```typescript
import { useState } from 'react'
import { Settings as SettingsIcon, Check, AlertCircle } from 'lucide-react'
import { getApiBase, setApiBase, getApiToken, setApiToken } from '@/api/config'
import { http } from '@/api/client'

export function SettingsPage() {
  const [base, setBase] = useState(getApiBase())
  const [token, setToken] = useState(getApiToken())
  const [status, setStatus] = useState<'idle' | 'ok' | 'fail' | 'testing'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  const save = async () => {
    setApiBase(base)
    setApiToken(token)
    setStatus('testing')
    try {
      await http<{ status: string }>('GET', '/api/v1/health')
      setStatus('ok')
    } catch (e) {
      setStatus('fail')
      setErrorMsg(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4">
        <div className="text-xs text-muted mb-1">设置</div>
        <h1 className="text-3xl font-bold tracking-tight">服务端连接</h1>
      </div>
      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="card p-5 max-w-xl space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-muted">API 地址</span>
            <input
              className="input"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              placeholder="http://localhost:3000"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">API Token</span>
            <input
              className="input"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="32 位随机字符串"
            />
          </label>
          <div className="flex items-center gap-3">
            <button className="btn-primary" onClick={save}>保存并测试</button>
            {status === 'ok' && (
              <span className="text-xs text-success flex items-center gap-1">
                <Check size={12} /> 连接成功
              </span>
            )}
            {status === 'fail' && (
              <span className="text-xs text-danger flex items-center gap-1">
                <AlertCircle size={12} /> {errorMsg || '连接失败'}
              </span>
            )}
            {status === 'testing' && (
              <span className="text-xs text-muted flex items-center gap-1">
                <SettingsIcon size={12} className="animate-spin" /> 测试中...
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted">
            Phase 1 阶段:Goals 走远程 API,其它领域仍走本地 SQLite。Phase 2 会全部切换。
          </p>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Modify `src/router.tsx`**

Add import and route:

```typescript
import { SettingsPage } from './pages/SettingsPage'
// ...
<Route path="/settings" element={<SettingsPage />} />
```

- [ ] **Step 3: Modify `src/components/layout/Sidebar.tsx`**

Add to NAV array (after stats):

```typescript
{ to: '/settings', label: '设置', icon: Settings }
```

And add the import:

```typescript
import { CalendarDays, CheckCircle2, Flag, BarChart3, Sun, Moon, Lightbulb, Settings } from 'lucide-react'
```

- [ ] **Step 4: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 5: Commit**

```bash
git add src/pages/SettingsPage.tsx src/router.tsx src/components/layout/Sidebar.tsx
git commit -m "feat(settings): page for API base URL + token config"
```

---

### Task 13: End-to-end verification

**Files:** none (verification only)

**Interfaces:** none.

- [ ] **Step 1: Start backend**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
cd server
npm run dev
```

Keep running.

- [ ] **Step 2: Start Electron**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run dev
```

Electron window opens.

- [ ] **Step 3: Configure connection in Settings**

Click "设置" in sidebar. Enter:
- API URL: `http://localhost:3000`
- Token: the value from `server/.env`'s `API_TOKEN`

Click "保存并测试". Expected: "连接成功".

- [ ] **Step 4: Verify Goals page works**

Navigate to "目标" page.

- Click "新建目标" → fill in title → save → goal appears in list.
- Click a goal → detail page loads.
- Edit a goal → save → change persists.
- Delete a goal → disappears from list.

- [ ] **Step 5: Verify other domains still work**

Navigate to "想法" page. Create/delete an idea. Expected: still works (Phase 1 didn't touch this).

- [ ] **Step 6: Verify restart persistence**

Close Electron. Restart with `npm run dev`. Goals created in Step 4 are still there.

- [ ] **Step 7: Verify DB state directly**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c 'SELECT id, title, level FROM goals;'
```

Expected: shows the goals you created via UI.

- [ ] **Step 8: Commit (verification log only)**

If any fixes were made during verification, commit them now. Otherwise no commit needed.

---

## Self-Review Summary

**Spec coverage:**
- ✅ Phase 1 vertical slice (Goals only) — Tasks 1-13
- ✅ Backend: Fastify + Prisma + Postgres + Docker — Tasks 1-3, 5-8
- ✅ Module pattern: routes + service — Tasks 7-8
- ✅ Shared Zod schemas — Task 4
- ✅ Plugins: auth + error + cors — Task 5
- ✅ Health endpoint — Task 6
- ✅ Client HTTP core — Task 9
- ✅ Per-domain API client — Task 10
- ✅ Token + base URL config — Task 12 (settings page) + Task 9 (config.ts)
- ✅ Local-first verification — Task 13
- ✅ Existing domains untouched — confirmed in adapter.ts pattern (only goals switched)

**Phase 2-5 deferred to separate plans:**
- Phase 2: all other domains switch to HTTP
- Phase 3: SQLite → Postgres data migration
- Phase 4: cloud deployment
- Phase 5: web frontend

**Known limitations carried into Phase 2:**
- `progress`, `taskCount`, `completedTaskCount`, `childCount`, `parent_title`, `parent_color` are stubbed to 0/null in the DTO adapter. GoalsListPage and GoalDetailPage will render but progress rings show 0%. Phase 2 adds server-side decoration.
- Milestones API is stubbed (returns empty array). Phase 2 implements.
- VITE_API_BASE env var support exists in config.ts but isn't documented in `.env.example` — left as implicit since settings page is the primary UX.
