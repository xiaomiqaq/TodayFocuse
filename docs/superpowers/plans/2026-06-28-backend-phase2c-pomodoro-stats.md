# Phase 2C: Pomodoro + Stats Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the final two domains — pomodoro sessions and stats aggregations — from Electron IPC/SQLite to Fastify+Postgres+HTTP. This completes the backend split: after Phase 2C, all data flows through the Fastify server and SQLite is read-only historical.

**Architecture:** A single Prisma model (`PomodoroSession`) covers the pomodoro table. The `save` method must reproduce the cross-domain write `tasks.actual_pomodoros++` (matches `electron/main/ipc/pomodoro.ts:47-50`), wrapped in a transaction. Stats uses three raw SQL aggregations joined in TypeScript (mirrors `electron/main/ipc/stats.ts:13-75`). The renderer's `pomodoroStore.tick` switches its `window.api.pomodoro.save` call to `api.pomodoro.save`; stats pages switch their `window.api.stats.range` call.

**Tech Stack:** Fastify 5, Prisma 5 (`$transaction` for atomic pomodoro+task update, `$queryRaw` for stats aggregations), PostgreSQL 16, Zod 3, TypeScript 5.

## Global Constraints

- Node.js 20+ via `/d/tools/NodeJS`; always `export PATH="/d/tools/NodeJS:$PATH"` before any npm/node command.
- Phase 2B must be complete (tasks table exists; `tasks.actual_pomodoros` column exists).
- After every task, `npm run typecheck` from repo root must pass.
- `window.api.system.notify` and `window.api.system.pomodoroComplete` STAY on IPC — they're Electron-native (Notification API, main-process event). Don't migrate these.
- The `tick()` cadence in `pomodoroStore` is unchanged — only the `window.api.pomodoro.save` call inside it changes.
- SQLite source: `C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite`.

---

### Task 1: Prisma schema (PomodoroSession)

**Files:**
- Modify: `server/prisma/schema.prisma`
- Generated: `server/prisma/migrations/<timestamp>_pomodoro/`

**Interfaces:**
- Produces: `prisma.pomodoroSession` model with FKs to `Task` and `Goal`, both `onDelete: SetNull` (matches SQLite schema).

- [ ] **Step 1: Append model to `server/prisma/schema.prisma`**

```prisma
model PomodoroSession {
  id              Int      @id @default(autoincrement())
  taskId          Int?     @map("task_id")
  goalId          Int?     @map("goal_id")
  startedAt       String   @map("started_at")
  completedAt     String?  @map("completed_at")
  durationMinutes Int      @map("duration_minutes")
  type            String
  cancelled       Int      @default(0)

  task Task @relation(fields: [taskId], references: [id], onDelete: SetNull)
  goal Goal @relation(fields: [goalId], references: [id], onDelete: SetNull)

  @@index([startedAt])
  @@index([taskId])
  @@map("pomodoro_sessions")
}
```

Add back-relations:

On `Task` (added in Phase 2B), append:

```prisma
  pomodoroSessions PomodoroSession[]
```

On `Goal` (existing), append after the `tasks Task[]` line:

```prisma
  pomodoroSessions PomodoroSession[]
```

- [ ] **Step 2: Generate migration**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name pomodoro_sessions
```

- [ ] **Step 3: Verify table + FKs**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "\dt pomodoro_sessions"

docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "
SELECT tc.constraint_name, rc.delete_rule
FROM information_schema.table_constraints tc
JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
WHERE tc.table_name = 'pomodoro_sessions';
"
```

Expected: two FKs, both `SET NULL`.

- [ ] **Step 4: Commit**

```bash
cd "D:/projects/TodayFocuse"
git add server/prisma/
git commit -m "feat(server): prisma model for pomodoro_sessions"
```

---

### Task 2: Shared Zod schema for pomodoro

**Files:**
- Create: `shared/schemas/pomodoro.ts`

**Interfaces:**
- Produces: `pomodoroInputSchema` + `PomodoroInput` matching `src/shared/types.ts:108-111`.
- Produces: `pomodoroFilterSchema` + `PomodoroFilter`.

- [ ] **Step 1: Create `shared/schemas/pomodoro.ts`**

```typescript
import { z } from 'zod'

export const pomodoroInputSchema = z.object({
  taskId: z.number().int().positive().nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  durationMinutes: z.number().int().positive(),
  type: z.enum(['focus', 'short_break', 'long_break']),
  completedAt: z.string(),
  cancelled: z.boolean().optional()
})

export type PomodoroInput = z.infer<typeof pomodoroInputSchema>

export const pomodoroFilterSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional()
})

export type PomodoroFilter = z.infer<typeof pomodoroFilterSchema>
```

- [ ] **Step 2: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Commit**

```bash
git add shared/schemas/pomodoro.ts
git commit -m "feat(shared): zod schemas for pomodoro input/filter"
```

---

### Task 3: Pomodoro service with cross-domain write

**Files:**
- Create: `server/src/modules/pomodoro/service.ts`

**Interfaces:**
- Produces: `pomodoroService` with `list(filter)` and `save(input)`.
- `save` computes `startedAt` retroactively from `Date.now() - duration_minutes * 60 * 1000` (matches `electron/main/ipc/pomodoro.ts:33`).
- `save` increments `tasks.actual_pomodoros` when `!cancelled && type === 'focus' && taskId != null` — wrapped in `$transaction` for atomicity (matches `electron/main/ipc/pomodoro.ts:47-50`).

- [ ] **Step 1: Create `server/src/modules/pomodoro/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { PomodoroSession } from '@prisma/client'
import type { PomodoroInput, PomodoroFilter } from '../../../../shared/schemas/pomodoro'

export interface PomodoroSessionDTO {
  id: number
  taskId: number | null
  goalId: number | null
  startedAt: string
  completedAt: string | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  cancelled: boolean
}

function toDTO(p: PomodoroSession): PomodoroSessionDTO {
  return {
    id: p.id,
    taskId: p.taskId,
    goalId: p.goalId,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    durationMinutes: p.durationMinutes,
    type: p.type as PomodoroSessionDTO['type'],
    cancelled: p.cancelled !== 0
  }
}

export const pomodoroService = {
  async list(filter: PomodoroFilter): Promise<PomodoroSessionDTO[]> {
    const rows = await prisma.pomodoroSession.findMany({
      where: {
        ...(filter.from ? { startedAt: { gte: filter.from } } : {}),
        ...(filter.to ? { startedAt: { lte: filter.to } } : {})
      },
      orderBy: { startedAt: 'desc' }
    })
    return rows.map(toDTO)
  },

  async save(input: PomodoroInput): Promise<PomodoroSessionDTO> {
    // started_at 由 duration 反推 (matches electron/main/ipc/pomodoro.ts:33)
    const startedAt = new Date(Date.now() - input.durationMinutes * 60 * 1000).toISOString()
    const cancelled = input.cancelled ? 1 : 0

    const created = await prisma.$transaction(async (tx) => {
      const session = await tx.pomodoroSession.create({
        data: {
          taskId: input.taskId ?? null,
          goalId: input.goalId ?? null,
          startedAt,
          completedAt: input.completedAt,
          durationMinutes: input.durationMinutes,
          type: input.type,
          cancelled
        }
      })
      // 同步累加任务的实际番茄钟数 (matches electron/main/ipc/pomodoro.ts:47-50)
      if (input.taskId && !input.cancelled && input.type === 'focus') {
        await tx.task.update({
          where: { id: input.taskId },
          data: { actualPomodoros: { increment: 1 } }
        })
      }
      return session
    })

    return toDTO(created)
  }
}
```

- [ ] **Step 2: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add server/src/modules/pomodoro/service.ts
git commit -m "feat(server): pomodoro service with actual_pomodoros increment"
```

---

### Task 4: Stats service (read-only aggregations)

**Files:**
- Create: `server/src/modules/stats/service.ts`

**Interfaces:**
- Produces: `statsService.range(from, to)` returning `{ focusMinutes, pomodoroCount, taskCompleted, taskCreated, byDay }`.
- Mirrors the SQLite aggregation logic in `electron/main/ipc/stats.ts:13-75` exactly.

- [ ] **Step 1: Create `server/src/modules/stats/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'

interface StatsRow {
  focusMinutes: number
  pomodoroCount: number
  taskCompleted: number
  taskCreated: number
  byDay: Array<{ date: string; focus: number; completed: number; created: number }>
}

export const statsService = {
  async range(from: string, to: string): Promise<StatsRow> {
    // 1) 总番茄钟数 + 总专注分钟数
    const pomoAgg = await prisma.$queryRaw<{ focusminutes: bigint; pomodorocount: bigint }[]>`
      SELECT
        COALESCE(SUM(CASE WHEN cancelled = 0 THEN duration_minutes ELSE 0 END), 0) AS focusminutes,
        COUNT(CASE WHEN cancelled = 0 AND type = 'focus' THEN 1 END) AS pomodorocount
      FROM pomodoro_sessions
      WHERE started_at >= ${from} AND started_at <= ${to}
    `
    const focusMinutes = Number(pomoAgg[0]?.focusminutes ?? 0)
    const pomodoroCount = Number(pomoAgg[0]?.pomodorocount ?? 0)

    // 2) 任务完成数 + 创建数 (在区间内)
    const taskAgg = await prisma.$queryRaw<{ taskcompleted: bigint; taskcreated: bigint }[]>`
      SELECT
        COUNT(CASE WHEN completed_at IS NOT NULL AND completed_at >= ${from} AND completed_at <= ${to} THEN 1 END) AS taskcompleted,
        COUNT(CASE WHEN created_at >= ${from} AND created_at <= ${to} THEN 1 END) AS taskcreated
      FROM tasks
    `
    const taskCompleted = Number(taskAgg[0]?.taskcompleted ?? 0)
    const taskCreated = Number(taskAgg[0]?.taskcreated ?? 0)

    // 3) 按天分组 (focus / completed / created)
    const focusByDay = await prisma.$queryRaw<{ date: string; focus: bigint }[]>`
      SELECT substr(started_at, 1, 10) AS date,
        SUM(CASE WHEN cancelled = 0 THEN duration_minutes ELSE 0 END) AS focus
      FROM pomodoro_sessions
      WHERE started_at >= ${from} AND started_at <= ${to}
      GROUP BY substr(started_at, 1, 10)
    `
    const completedByDay = await prisma.$queryRaw<{ date: string; completed: bigint }[]>`
      SELECT substr(completed_at, 1, 10) AS date, COUNT(*) AS completed
      FROM tasks
      WHERE completed_at IS NOT NULL AND completed_at >= ${from} AND completed_at <= ${to}
      GROUP BY substr(completed_at, 1, 10)
    `
    const createdByDay = await prisma.$queryRaw<{ date: string; created: bigint }[]>`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS created
      FROM tasks
      WHERE created_at >= ${from} AND created_at <= ${to}
      GROUP BY substr(created_at, 1, 10)
    `

    const map = new Map<string, { focus: number; completed: number; created: number }>()
    for (const r of focusByDay) {
      map.set(r.date, { focus: Number(r.focus), completed: 0, created: 0 })
    }
    for (const r of completedByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.completed = Number(r.completed)
      map.set(r.date, e)
    }
    for (const r of createdByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.created = Number(r.created)
      map.set(r.date, e)
    }

    return {
      focusMinutes,
      pomodoroCount,
      taskCompleted,
      taskCreated,
      byDay: Array.from(map.entries())
        .map(([date, v]) => ({ date, ...v }))
        .sort((a, b) => a.date.localeCompare(b.date))
    }
  }
}
```

Note: Postgres `COUNT`/`SUM` return `bigint`. We convert via `Number()` — safe for app-scale counts (sub-2^53).

- [ ] **Step 2: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

- [ ] **Step 3: Commit**

```bash
git add server/src/modules/stats/service.ts
git commit -m "feat(server): stats service (range aggregation)"
```

---

### Task 5: Pomodoro + stats routes

**Files:**
- Create: `server/src/modules/pomodoro/routes.ts`
- Create: `server/src/modules/stats/routes.ts`
- Modify: `server/src/app.ts` (register both)

**Interfaces:**
- Produces: `GET /api/v1/pomodoro?from=&to=`, `POST /api/v1/pomodoro`.
- Produces: `GET /api/v1/stats?from=&to=`.

- [ ] **Step 1: Create `server/src/modules/pomodoro/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { pomodoroInputSchema, pomodoroFilterSchema } from '../../../../shared/schemas/pomodoro'
import { pomodoroService } from './service'

export const pomodoroRoutes: FastifyPluginAsync = async (app) => {
  app.get('/pomodoro', async (request) => {
    const filter = pomodoroFilterSchema.parse(request.query)
    return pomodoroService.list(filter)
  })

  app.post('/pomodoro', async (request, reply) => {
    const input = pomodoroInputSchema.parse(request.body)
    const session = await pomodoroService.save(input)
    reply.code(201)
    return session
  })
}
```

- [ ] **Step 2: Create `server/src/modules/stats/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { statsService } from './service'

export const statsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/stats', async (request) => {
    const { from, to } = request.query as { from?: string; to?: string }
    if (!from || !to) throw new Error('from 和 to 不能为空')
    return statsService.range(from, to)
  })
}
```

- [ ] **Step 3: Register both in `server/src/app.ts`**

```typescript
import { pomodoroRoutes } from './modules/pomodoro/routes'
import { statsRoutes } from './modules/stats/routes'
// ...
await app.register(pomodoroRoutes, { prefix: '/api/v1' })
await app.register(statsRoutes, { prefix: '/api/v1' })
```

- [ ] **Step 4: Smoke test pomodoro**

```bash
# Create a focus session (assumes task id=1 exists)
curl -X POST http://localhost:3000/api/v1/pomodoro \
  -H "Content-Type: application/json" \
  -d '{"taskId":1,"durationMinutes":25,"type":"focus","completedAt":"2026-06-28T10:00:00Z","cancelled":false}'
# Expected: 201 with session object

# Verify task.actual_pomodoros incremented
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "SELECT id, actual_pomodoros FROM tasks WHERE id=1;"

# Cancelled session should NOT increment
curl -X POST http://localhost:3000/api/v1/pomodoro \
  -H "Content-Type: application/json" \
  -d '{"taskId":1,"durationMinutes":25,"type":"focus","completedAt":"2026-06-28T10:30:00Z","cancelled":true}'

docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "SELECT id, actual_pomodoros FROM tasks WHERE id=1;"
# Expected: same as before (cancelled didn't bump)
```

- [ ] **Step 5: Smoke test stats**

```bash
curl "http://localhost:3000/api/v1/stats?from=2026-06-01&to=2026-06-30"
# Expected: object with focusMinutes, pomodoroCount, taskCompleted, taskCreated, byDay[]
```

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/pomodoro/routes.ts server/src/modules/stats/routes.ts server/src/app.ts
git commit -m "feat(server): pomodoro + stats endpoints"
```

---

### Task 6: Renderer client API

**Files:**
- Modify: `src/api/types.ts` (add DTOs)
- Create: `src/api/pomodoro.ts`
- Create: `src/api/stats.ts`
- Modify: `src/api/index.ts` (add to barrel)

**Interfaces:**
- Produces: `api.pomodoro.{list, save}` mirroring `window.api.pomodoro`.
- Produces: `api.stats.range(from, to)`.

- [ ] **Step 1: Append DTOs to `src/api/types.ts`**

```typescript
export interface PomodoroSessionDTO {
  id: number
  taskId: number | null
  goalId: number | null
  startedAt: string
  completedAt: string | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  cancelled: boolean
}

export interface PomodoroInputDTO {
  taskId?: number | null
  goalId?: number | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  completedAt: string
  cancelled?: boolean
}

export interface PomodoroFilterDTO {
  from?: string
  to?: string
}

export interface StatsRowDTO {
  focusMinutes: number
  pomodoroCount: number
  taskCompleted: number
  taskCreated: number
  byDay: Array<{ date: string; focus: number; completed: number; created: number }>
}
```

- [ ] **Step 2: Create `src/api/pomodoro.ts`**

```typescript
import { http } from './client'
import type { PomodoroSessionDTO, PomodoroInputDTO, PomodoroFilterDTO } from './types'

export const pomodoroApi = {
  list: (filter: PomodoroFilterDTO = {}) =>
    http<PomodoroSessionDTO[]>('GET', `/api/v1/pomodoro?${new URLSearchParams(
      Object.entries(filter).filter(([, v]) => v != null) as [string, string][]
    ).toString()}`),
  save: (input: PomodoroInputDTO) =>
    http<PomodoroSessionDTO>('POST', '/api/v1/pomodoro', input)
}
```

- [ ] **Step 3: Create `src/api/stats.ts`**

```typescript
import { http } from './client'
import type { StatsRowDTO } from './types'

export const statsApi = {
  range: (from: string, to: string) =>
    http<StatsRowDTO>('GET', `/api/v1/stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
}
```

- [ ] **Step 4: Update barrel `src/api/index.ts`**

```typescript
import { pomodoroApi } from './pomodoro'
import { statsApi } from './stats'

export const api = {
  goals: goalsApi,
  ideas: ideasApi,
  milestones: milestonesApi,
  reviews: reviewsApi,
  tasks: tasksApi,
  pomodoro: pomodoroApi,
  stats: statsApi
}
```

- [ ] **Step 5: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 6: Commit**

```bash
git add src/api/
git commit -m "feat(api): pomodoro + stats clients"
```

---

### Task 7: Adapter for pomodoro (snake_case)

**Files:**
- Modify: `src/api/adapter.ts`

**Interfaces:**
- Produces: `dtoToLegacyPomodoro`, `legacyInputToPomodoroDTO`.
- Stats returns a plain aggregation shape (camelCase already in DTO, no adapter needed).

- [ ] **Step 1: Append to `src/api/adapter.ts`**

```typescript
import type { PomodoroSessionDTO, PomodoroInputDTO } from './types'
import type { PomodoroSession, PomodoroInput } from '@/lib/types'

export function dtoToLegacyPomodoro(p: PomodoroSessionDTO): PomodoroSession {
  return {
    id: p.id,
    task_id: p.taskId,
    goal_id: p.goalId,
    started_at: p.startedAt,
    completed_at: p.completedAt,
    duration_minutes: p.durationMinutes,
    type: p.type,
    cancelled: p.cancelled
  }
}

export function legacyInputToPomodoroDTO(input: PomodoroInput): PomodoroInputDTO {
  const out: PomodoroInputDTO = {
    durationMinutes: input.duration_minutes,
    type: input.type,
    completedAt: input.completed_at
  }
  if (input.task_id !== undefined) out.taskId = input.task_id
  if (input.goal_id !== undefined) out.goalId = input.goal_id
  if (input.cancelled !== undefined) out.cancelled = input.cancelled
  return out
}
```

- [ ] **Step 2: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Commit**

```bash
git add src/api/adapter.ts
git commit -m "feat(api): pomodoro snake_case adapter"
```

---

### Task 8: Migrate pomodoroStore.tick to HTTP

**Files:**
- Modify: `src/stores/pomodoroStore.ts`

**Interfaces:**
- Produces: `pomodoroStore.tick` calls `api.pomodoro.save` instead of `window.api.pomodoro.save`.
- `window.api.system.notify` call stays — it's Electron-native (Notification API).

- [ ] **Step 1: Modify the `tick` method**

Find this block in `src/stores/pomodoroStore.ts` (around line 122):

```typescript
      window.api.pomodoro.save({
        task_id: taskId,
        goal_id: goalId,
        duration_minutes: mins,
        type: mode,
        completed_at: completedAt,
        cancelled: false
      })
```

Replace with:

```typescript
      api.pomodoro.save({
        taskId,
        goalId,
        durationMinutes: mins,
        type: mode,
        completedAt: completedAt,
        cancelled: false
      }).catch((e) => console.error('pomodoro save failed:', e))
```

Add the import at the top of the file:

```typescript
import { api } from '@/api'
```

The `.catch` is added because `tick` runs in a setInterval — an unhandled rejection would crash the renderer.

- [ ] **Step 2: Verify `window.api.system.notify` still works**

The `window.api.system.notify(title, body)` call right below should remain unchanged. It's Electron-native.

- [ ] **Step 3: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add src/stores/pomodoroStore.ts
git commit -m "refactor(pomodoroStore): switch save to HTTP api"
```

---

### Task 9: Migrate stats callsites to HTTP

**Files:**
- Modify: any page/store that calls `window.api.stats.range`

**Interfaces:**
- Produces: all `window.api.stats.range` calls replaced with `api.stats.range`. Return shape is unchanged (camelCase keys already).

- [ ] **Step 1: Find callsites**

Use Grep:

```text
pattern: window\.api\.stats
path: src/
output_mode: files_with_matches
```

Expected: typically `src/pages/StatsPage.tsx` or `src/components/stats/...`.

- [ ] **Step 2: For each callsite, replace**

```typescript
// BEFORE
const stats = await window.api.stats.range(from, to)

// AFTER
import { api } from '@/api'
const stats = await api.stats.range(from, to)
```

No adapter needed — the StatsRowDTO shape matches what the renderer already expects.

- [ ] **Step 3: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add src/
git commit -m "refactor(stats): switch UI calls to HTTP api"
```

---

### Task 10: Data migration (pomodoro_sessions)

**Files:**
- Create: `server/scripts/migrate-2c-pomodoro-from-sqlite.ts`

**Interfaces:**
- Produces: a runnable script that copies `pomodoro_sessions` rows from SQLite to Postgres.

- [ ] **Step 1: Create `server/scripts/migrate-2c-pomodoro-from-sqlite.ts`**

```typescript
import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlSession {
  id: number; task_id: number | null; goal_id: number | null
  started_at: string; completed_at: string | null
  duration_minutes: number; type: string; cancelled: number
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  const rows = sqlite.prepare('SELECT * FROM pomodoro_sessions').all() as SqlSession[]
  sqlite.close()

  console.log(`pomodoro_sessions: ${rows.length} 行`)
  if (rows.length === 0) { await prisma.$disconnect(); return }

  const existing = await prisma.pomodoroSession.count()
  if (existing > 0) {
    console.error(`pomodoro_sessions 已有 ${existing} 条,跳过`)
    process.exit(1)
  }

  const validTypes = new Set(['focus', 'short_break', 'long_break'])
  for (const r of rows) {
    if (!validTypes.has(r.type)) throw new Error(`session ${r.id} 异常 type: ${r.type}`)
  }

  await prisma.$transaction(
    rows.map((r) => prisma.pomodoroSession.create({
      data: {
        id: r.id,
        taskId: r.task_id,
        goalId: r.goal_id,
        startedAt: r.started_at,
        completedAt: r.completed_at,
        durationMinutes: r.duration_minutes,
        type: r.type,
        cancelled: r.cancelled
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('pomodoro_sessions', 'id'), ${maxId})`
  console.log(`pomodoro_sessions: 导入完成, max id=${maxId}`)
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
```

- [ ] **Step 2: Run the migration**

```bash
cd "D:/projects/TodayFocuse/server"
export PATH="/d/tools/NodeJS:$PATH"
npx tsx scripts/migrate-2c-pomodoro-from-sqlite.ts
```

- [ ] **Step 3: Verify count**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c 'SELECT COUNT(*) FROM pomodoro_sessions;'
```

- [ ] **Step 4: Commit**

```bash
git add server/scripts/migrate-2c-pomodoro-from-sqlite.ts
git commit -m "feat(server): one-shot migration for pomodoro_sessions"
```

---

### Task 11: End-to-end verification

**Files:** none.

- [ ] **Step 1: Backend + Electron running**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
cd server && npm run dev
# another terminal:
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run dev
```

- [ ] **Step 2: Verify pomodoro timer flow**

Open the pomodoro dock. Bind it to a task. Set focus duration to 1 minute (temporarily, in settings). Start. Wait for the timer to complete.

- Verify a notification appears (system.notify still works).
- Verify a new row appears in `pomodoro_sessions`:

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c 'SELECT * FROM pomodoro_sessions ORDER BY id DESC LIMIT 1;'
```

- Verify the bound task's `actual_pomodoros` incremented (check in task UI or DB).

- [ ] **Step 3: Verify cancelled session does NOT increment**

Start a focus session, cancel it. Verify `actual_pomodoros` did NOT increase.

- [ ] **Step 4: Verify stats page**

Navigate to "统计" page. Pick a date range covering today. Numbers should reflect the sessions you just created. The `byDay` array should have today's entry with `focus > 0`.

- [ ] **Step 5: Verify migrated history**

If you had pomodoro history in SQLite before this plan, the stats page should show pre-migration days too. Pick a range covering the last 30 days; counts should match what was in SQLite.

- [ ] **Step 6: Verify restart persistence**

Restart Electron. Stats numbers are stable. Pomodoro history is intact.

- [ ] **Step 7: Verify all other domains still work**

Quick smoke: navigate Goals / Tasks / Ideas / Reviews — all should still work (Phase 1 + 2A + 2B untouched).

- [ ] **Step 8: Commit any fixes**

---

### Task 12: Final cleanup — remove now-dead IPC handlers (optional)

**Files:**
- Modify: `electron/main/ipc/index.ts` (comment out registrations of migrated handlers)
- Modify: `src/shared/types.ts` (mark legacy `Api` interface members as deprecated)

**Interfaces:**
- Produces: dead-code markers so future work knows IPC paths are obsolete.

- [ ] **Step 1: Audit which IPC handlers are still called**

Use Grep across `src/`:

```text
pattern: window\.api\.
output_mode: content
```

Categorize results. After Phases 1/2A/2B/2C, only `window.api.system.*` and `window.api.milestones.*` (Phase 2A — wait, that was migrated too) should remain. Verify there are no stragglers.

- [ ] **Step 2: Comment out unused IPC registrations**

In `electron/main/ipc/index.ts`, wrap registrations of `registerGoalsIpc`, `registerMilestonesIpc`, `registerTasksIpc`, `registerPomodoroIpc`, `registerReviewsIpc`, `registerStatsIpc`, `registerIdeasIpc` in `//` comments, with a note: "Migrated to HTTP in Phase 1/2A/2B/2C. Remove the file in Phase 3."

Don't delete the files yet — keep them for reference until Phase 3 cleanup.

- [ ] **Step 3: Verify typecheck + runtime**

```bash
npm run typecheck
npm run dev
```

Electron should still boot. All UI should still work via HTTP.

- [ ] **Step 4: Commit**

```bash
git add electron/main/ipc/index.ts
git commit -m "chore(ipc): disable migrated handlers (goals/tasks/ideas/etc.)"
```

---

## Self-Review Summary

**Spec coverage:**
- ✅ Pomodoro CRUD (list/save) — Tasks 3/5
- ✅ `tasks.actual_pomodoros++` on focus completion — Task 3, verified Task 11 Step 2
- ✅ Cancelled session doesn't increment — verified Task 11 Step 3
- ✅ Stats range aggregation — Task 4, verified Task 11 Step 4
- ✅ Renderer store migration — Tasks 8/9
- ✅ Data preservation — Task 10
- ✅ Optional IPC cleanup — Task 12

**Phase 2 complete after this plan.** All domains (goals/ideas/milestones/reviews/tasks/pomodoro/stats) now flow through Fastify+Postgres. SQLite is read-only historical data; the Electron main process only owns `system.notify` / `system.pomodoroComplete` (Electron-native).

**Known limitations:**
- `system.notify` and `system.pomodoroComplete` stay on IPC — they need Electron's main process (Notification API, native events). When the web frontend arrives (Phase 5), these become Web Notifications / SSE respectively.
- The optional Task 12 (comment out IPC) is safe to defer to Phase 3 if the implementer prefers a single cleanup pass.

**Ordering:** This is the final Phase 2 plan. Phase 3 (full SQLite retirement + IPC handler deletion) and Phase 4 (cloud deployment) come next.
