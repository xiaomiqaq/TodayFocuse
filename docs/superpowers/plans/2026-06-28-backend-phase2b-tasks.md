# Phase 2B: Tasks Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the tasks domain (the most complex one) from Electron IPC/SQLite to Fastify+Postgres+HTTP, preserving all existing semantics: `parent_increment` +N/-N on completion, repeating task expansion, daily focus auto-recommendation, and the cross-domain write to `goals.current_value`.

**Architecture:** New Prisma models for `Task`, `TaskCompletion`, `DailyFocus` (FK to goals). The `tasks:list` handler's repeat-expansion SQL becomes a Prisma raw query (the `repeatApplies` clause is too dynamic for the Prisma query builder). The `parent_increment` +N/-N logic lives in the tasks service, wrapped in `prisma.$transaction` to keep goal updates atomic with task updates. The renderer's `taskStore` switches from `window.api.tasks.*` to `api.tasks.*` via the same adapter pattern Phase 1 uses.

**Tech Stack:** Fastify 5, Prisma 5 (`$transaction` + `$queryRaw`), PostgreSQL 16, Zod 3, TypeScript 5.

## Global Constraints

- Node.js 20+ via `/d/tools/NodeJS`; always `export PATH="/d/tools/NodeJS:$PATH"` before any npm/node command.
- Don't touch pomodoro / stats / daily-focus-UI — those are Phase 2C. (The `daily_focus` *table* and its auto-recommendation handler ARE in scope here, since tasks owns that logic.)
- Phase 2A must be complete (milestones FK exists).
- `parent_increment` semantics are load-bearing: see `electron/main/ipc/tasks.ts:148-156` (one-off ±N on status flip) and `electron/main/ipc/tasks.ts:179-203` (repeating ±N on completion insert/delete). Both must be reproduced exactly.
- `actual_pomodoros` increments are out of scope (Phase 2C owns that), but the `actual_pomodoros` column must exist so the Task model matches.
- After every task, `npm run typecheck` from repo root must pass.
- SQLite source for migration: `C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite`.

---

### Task 1: Prisma schema (Task + TaskCompletion + DailyFocus)

**Files:**
- Modify: `server/prisma/schema.prisma`
- Generated: `server/prisma/migrations/<timestamp>_tasks/`

**Interfaces:**
- Produces: `prisma.task`, `prisma.taskCompletion`, `prisma.dailyFocus` models.
- Produces: `Task.goalId` FK to `Goal` with `onDelete: SetNull` (matches SQLite `ON DELETE SET NULL`).
- Produces: `Task.milestoneId` FK to `Milestone` with `onDelete: SetNull`.
- Produces: `TaskCompletion.taskId` FK with `onDelete: Cascade` + unique `(taskId, completedDate)`.
- Produces: `DailyFocus.taskId` FK with `onDelete: Cascade`.
- Adds `tasks Milestone[]` and `tasks Task[]` relations on `Goal` (the latter for self-referencing through goals — not needed, but `Task.goal` requires `Goal.tasks` back-relation).

- [ ] **Step 1: Add three models to `server/prisma/schema.prisma`**

Append after the existing models:

```prisma
model Task {
  id                 Int       @id @default(autoincrement())
  title              String
  notes              String?
  goalId             Int?      @map("goal_id")
  milestoneId        Int?      @map("milestone_id")
  dueDate            String?   @map("due_date")
  scheduledDate      String?   @map("scheduled_date")
  priority           Int       @default(1)
  status             String    @default("pending")
  completedAt        String?   @map("completed_at")
  estimatedPomodoros Int       @default(0) @map("estimated_pomodoros")
  actualPomodoros    Int       @default(0) @map("actual_pomodoros")
  parentIncrement    Int       @default(0) @map("parent_increment")
  repeatType         String    @default("none") @map("repeat_type")
  sortOrder          Int       @default(0) @map("sort_order")
  createdAt          String    @map("created_at")
  updatedAt          String    @map("updated_at")

  goal       Goal?       @relation(fields: [goalId], references: [id], onDelete: SetNull)
  milestone  Milestone?  @relation(fields: [milestoneId], references: [id], onDelete: SetNull)
  completions TaskCompletion[]

  @@index([scheduledDate])
  @@index([goalId])
  @@index([status])
  @@index([dueDate])
  @@index([repeatType])
  @@map("tasks")
}

model TaskCompletion {
  id            Int    @id @default(autoincrement())
  taskId        Int    @map("task_id")
  completedDate String @map("completed_date")
  createdAt     String @map("created_at")

  task Task @relation(fields: [taskId], references: [id], onDelete: Cascade)

  @@unique([taskId, completedDate])
  @@index([taskId])
  @@index([completedDate])
  @@map("task_completions")
}

model DailyFocus {
  date    String @id
  taskId  Int    @map("task_id")
  isManual Int   @default(0) @map("is_manual")
  setAt   String @map("set_at")

  task Task @relation(fields: [taskId], references: [id], onDelete: Cascade)

  @@index([taskId])
  @@map("daily_focus")
}
```

Add back-relations:

On `Goal`, after the existing `milestones Milestone[]` line (added in Phase 2A Task 1):

```prisma
  tasks Task[]
```

On `Milestone`, after the existing fields (added in Phase 2A Task 1):

```prisma
  tasks Task[]
```

- [ ] **Step 2: Generate migration**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name tasks_completions_focus
```

- [ ] **Step 3: Verify tables and FK rules**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "\dt tasks task_completions daily_focus"

docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "
SELECT tc.table_name, tc.constraint_name, rc.delete_rule
FROM information_schema.table_constraints tc
JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
WHERE tc.table_name IN ('tasks', 'task_completions', 'daily_focus');
"
```

Expected: `task_completions.task_id` and `daily_focus.task_id` are CASCADE; `tasks.goal_id` and `tasks.milestone_id` are SET NULL.

- [ ] **Step 4: Commit**

```bash
cd "D:/projects/TodayFocuse"
git add server/prisma/
git commit -m "feat(server): prisma models for tasks/completions/daily_focus"
```

---

### Task 2: Shared Zod schemas for tasks

**Files:**
- Create: `shared/schemas/task.ts`

**Interfaces:**
- Produces: `taskInputSchema` + `TaskInput` (matches `src/shared/types.ts:105-107` semantics — `title` required, others optional).
- Produces: `taskFilterSchema` + `TaskFilter` for list query params.

- [ ] **Step 1: Create `shared/schemas/task.ts`**

```typescript
import { z } from 'zod'

export const taskInputSchema = z.object({
  title: z.string().min(1, '标题不能为空'),
  notes: z.string().nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  milestoneId: z.number().int().positive().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  scheduledDate: z.string().nullable().optional(),
  priority: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  estimatedPomodoros: z.number().int().nonnegative().optional(),
  parentIncrement: z.number().int().nonnegative().optional(),
  repeatType: z.enum(['none', 'daily', 'weekdays', 'weekly']).optional(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional(),
  sortOrder: z.number().int().optional()
})

export type TaskInput = z.infer<typeof taskInputSchema>

export const taskFilterSchema = z.object({
  scheduledDate: z.string().optional(),
  goalId: z.number().int().positive().optional(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional()
})

export type TaskFilter = z.infer<typeof taskFilterSchema>
```

- [ ] **Step 2: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Commit**

```bash
git add shared/schemas/task.ts
git commit -m "feat(shared): zod schemas for task input/filter"
```

---

### Task 3: Task service with parent_increment +N/-N logic

**Files:**
- Create: `server/src/modules/tasks/service.ts`

**Interfaces:**
- Produces: `tasksService` with: `list(filter)`, `create(input)`, `update(id, patch)`, `remove(id)`, `reorder(ids)`, `toggleCompletion(taskId, dateKey)`, `ensureDailyFocus(date)`, `setDailyFocus(input)`.
- `update` applies ±N to parent goal when one-off task status flips (matches `electron/main/ipc/tasks.ts:148-156`).
- `toggleCompletion` applies ±N to parent goal when repeating task completion is inserted/deleted (matches `electron/main/ipc/tasks.ts:179-203`).
- `create` validates `goalId` references a `small` goal (matches `electron/main/ipc/tasks.ts:72-76`).
- All ±N writes are inside `prisma.$transaction` for atomicity.

- [ ] **Step 1: Create `server/src/modules/tasks/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { Task, TaskCompletion, DailyFocus, Goal } from '@prisma/client'
import type { TaskInput, TaskFilter } from '../../../../shared/schemas/task'

// Server-side DTO: includes joined goal_title/goal_color and completed_today flag
export interface TaskDTO {
  id: number
  title: string
  notes: string | null
  goalId: number | null
  milestoneId: number | null
  dueDate: string | null
  scheduledDate: string | null
  priority: number
  status: string
  completedAt: string | null
  estimatedPomodoros: number
  actualPomodoros: number
  parentIncrement: number
  repeatType: string
  sortOrder: number
  createdAt: string
  updatedAt: string
  goalTitle: string | null
  goalColor: string | null
  completedToday: boolean | null
}

function toDTO(
  t: Task & { goal: Goal | null },
  completedToday: boolean | null = null
): TaskDTO {
  return {
    id: t.id, title: t.title, notes: t.notes,
    goalId: t.goalId, milestoneId: t.milestoneId,
    dueDate: t.dueDate, scheduledDate: t.scheduledDate,
    priority: t.priority, status: t.status, completedAt: t.completedAt,
    estimatedPomodoros: t.estimatedPomodoros, actualPomodoros: t.actualPomodoros,
    parentIncrement: t.parentIncrement, repeatType: t.repeatType,
    sortOrder: t.sortOrder, createdAt: t.createdAt, updatedAt: t.updatedAt,
    goalTitle: t.goal?.title ?? null,
    goalColor: t.goal?.color ?? null,
    completedToday
  }
}

const REPEAT_TYPES = new Set(['none', 'daily', 'weekdays', 'weekly'])

export const tasksService = {
  async list(filter: TaskFilter): Promise<TaskDTO[]> {
    const where: string[] = ["status != 'cancelled'"]
    const params: Record<string, unknown> = {}

    if (filter.goalId) {
      where.push('goal_id = $goalId')
      params.goalId = filter.goalId
    }
    if (filter.status) {
      where.push('status = $status')
      params.status = filter.status
    }

    let repeatClause = ''
    let completedTodaySelect = 'NULL::boolean AS completed_today'
    if (filter.scheduledDate) {
      params.scheduledDate = filter.scheduledDate
      const date = filter.scheduledDate
      const dow = new Date(date + 'T00:00:00').getDay()
      const isWeekday = dow !== 0 && dow !== 6
      // Postgres: extract dow from a date string (1=Sun..7=Sat for ISO; using EXTRACT)
      const refDow = `COALESCE(NULLIF(scheduled_date, ''), substr(created_at, 1, 10))`
      const appliesToday = `
        (repeat_type = 'daily')
        OR (repeat_type = 'weekdays' AND ${isWeekday ? 'TRUE' : 'FALSE'})
        OR (repeat_type = 'weekly' AND EXTRACT(DOW FROM ${refDow}::date)::int = ${dow})
      `
      repeatClause = `OR (repeat_type != 'none' AND (${appliesToday}))`
      if (filter.status) repeatClause = ''
      completedTodaySelect = `CASE WHEN repeat_type != 'none' THEN
        EXISTS(SELECT 1 FROM task_completions tc WHERE tc.task_id = tasks.id AND tc.completed_date = $scheduledDate)
      ELSE FALSE END AS completed_today`
    }

    const sql = `
      SELECT tasks.*, ${completedTodaySelect},
        g.title AS goal_title, g.color AS goal_color
      FROM tasks
      LEFT JOIN goals g ON g.id = tasks.goal_id
      WHERE (${where.join(' AND ')}) ${repeatClause}
      ORDER BY sort_order, created_at DESC
    `
    const rows = await prisma.$queryRawUnsafe<Task[]>(sql, ...Object.values(params))
    // Note: $queryRawUnsafe doesn't preserve joined columns on the Task type — fetch goal + completions separately
    // Actually we need a raw query that returns the joined columns too. Use any[] and rebuild:
    const rawRows = await prisma.$queryRawUnsafe<any[]>(sql, ...Object.values(params))
    return rawRows.map((r) => ({
      id: r.id, title: r.title, notes: r.notes,
      goalId: r.goal_id, milestoneId: r.milestone_id,
      dueDate: r.due_date, scheduledDate: r.scheduled_date,
      priority: r.priority, status: r.status, completedAt: r.completed_at,
      estimatedPomodoros: r.estimated_pomodoros, actualPomodoros: r.actual_pomodoros,
      parentIncrement: r.parent_increment, repeatType: r.repeat_type,
      sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at,
      goalTitle: r.goal_title ?? null,
      goalColor: r.goal_color ?? null,
      completedToday: r.completed_today === null ? null : !!r.completed_today
    }))
  },

  async create(input: TaskInput): Promise<TaskDTO> {
    if (input.goalId != null) {
      const g = await prisma.goal.findUnique({ where: { id: input.goalId } })
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
    const now = new Date().toISOString()
    const created = await prisma.task.create({
      data: {
        title: input.title,
        notes: input.notes ?? null,
        goalId: input.goalId ?? null,
        milestoneId: input.milestoneId ?? null,
        dueDate: input.dueDate ?? null,
        scheduledDate: input.scheduledDate ?? null,
        priority: input.priority ?? 1,
        status: 'pending',
        estimatedPomodoros: input.estimatedPomodoros ?? 0,
        actualPomodoros: 0,
        parentIncrement: input.parentIncrement ?? 0,
        repeatType: input.repeatType ?? 'none',
        sortOrder: 0,
        createdAt: now,
        updatedAt: now
      },
      include: { goal: true }
    })
    return toDTO(created)
  },

  async update(id: number, patch: Partial<TaskInput> & { status?: string }): Promise<TaskDTO> {
    const current = await prisma.task.findUnique({ where: { id } })
    if (!current) throw new Error('Task not found')
    if (patch.goalId !== undefined && patch.goalId !== null) {
      const g = await prisma.goal.findUnique({ where: { id: patch.goalId } })
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }

    const nextCompletedAt =
      patch.status === 'completed' && current.status !== 'completed'
        ? new Date().toISOString()
        : patch.status === 'pending'
          ? null
          : current.completedAt

    const updated = await prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id },
        data: {
          title: patch.title ?? current.title,
          notes: patch.notes !== undefined ? patch.notes : current.notes,
          goalId: patch.goalId !== undefined ? patch.goalId ?? null : current.goalId,
          milestoneId: patch.milestoneId !== undefined ? patch.milestoneId ?? null : current.milestoneId,
          dueDate: patch.dueDate !== undefined ? patch.dueDate ?? null : current.dueDate,
          scheduledDate: patch.scheduledDate !== undefined ? patch.scheduledDate ?? null : current.scheduledDate,
          priority: patch.priority ?? current.priority,
          status: patch.status ?? current.status,
          completedAt: nextCompletedAt,
          estimatedPomodoros: patch.estimatedPomodoros ?? current.estimatedPomodoros,
          actualPomodoros: current.actualPomodoros,
          parentIncrement: patch.parentIncrement ?? current.parentIncrement,
          repeatType: patch.repeatType ?? current.repeatType,
          sortOrder: patch.sortOrder ?? current.sortOrder,
          updatedAt: new Date().toISOString()
        },
        include: { goal: true }
      })

      // 一次性任务:status 翻转时同步父目标 current_value
      if (
        updated.repeatType === 'none' &&
        updated.parentIncrement > 0 &&
        updated.goalId
      ) {
        if (patch.status === 'completed' && current.status !== 'completed') {
          await tx.goal.update({
            where: { id: updated.goalId },
            data: { currentValue: { increment: updated.parentIncrement } }
          })
        } else if (patch.status === 'pending' && current.status === 'completed') {
          await tx.goal.update({
            where: { id: updated.goalId },
            data: { currentValue: { decrement: updated.parentIncrement } }
          })
        }
      }

      return updated
    })

    return toDTO(updated)
  },

  async remove(id: number): Promise<void> {
    await prisma.task.delete({ where: { id } })
  },

  async reorder(ids: number[]): Promise<void> {
    await prisma.$transaction(
      ids.map((id, idx) =>
        prisma.task.update({ where: { id }, data: { sortOrder: idx } })
      )
    )
  },

  async toggleCompletion(taskId: number, dateKey: string): Promise<{ completed: boolean }> {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { goalId: true, parentIncrement: true }
    })
    if (!task) throw new Error('Task not found')

    const existing = await prisma.taskCompletion.findUnique({
      where: { taskId_completedDate: { taskId, completedDate: dateKey } }
    })

    if (existing) {
      await prisma.$transaction(async (tx) => {
        await tx.taskCompletion.delete({ where: { id: existing.id } })
        if (task.parentIncrement > 0 && task.goalId) {
          await tx.goal.update({
            where: { id: task.goalId },
            data: { currentValue: { decrement: task.parentIncrement } }
          })
        }
      })
      return { completed: false }
    }

    await prisma.$transaction(async (tx) => {
      await tx.taskCompletion.create({
        data: { taskId, completedDate: dateKey, createdAt: new Date().toISOString() }
      })
      if (task.parentIncrement > 0 && task.goalId) {
        await tx.goal.update({
          where: { id: task.goalId },
          data: { currentValue: { increment: task.parentIncrement } }
        })
      }
    })
    return { completed: true }
  },

  async ensureDailyFocus(date: string): Promise<{ taskId: number | null; isManual: boolean }> {
    const existing = await prisma.dailyFocus.findUnique({ where: { date } })
    if (existing) {
      if (existing.isManual === 1) {
        return { taskId: existing.taskId, isManual: true }
      }
      const t = await prisma.task.findUnique({
        where: { id: existing.taskId },
        select: { status: true, scheduledDate: true }
      })
      if (t && t.status === 'pending' && t.scheduledDate === date) {
        return { taskId: existing.taskId, isManual: false }
      }
    }

    // 推荐新任务:有目标 > 高优先级 > 早截止日
    const candidates = await prisma.$queryRaw<{ id: number }[]>`
      SELECT t.id FROM tasks t
      LEFT JOIN goals g ON g.id = t.goal_id AND g.status = 'active'
      WHERE t.scheduled_date = ${date} AND t.status = 'pending'
      ORDER BY
        (t.goal_id IS NOT NULL) DESC,
        t.priority DESC,
        t.due_date IS NULL, t.due_date,
        t.id ASC
      LIMIT 1
    `
    const candidate = candidates[0]

    if (!candidate) {
      await prisma.dailyFocus.deleteMany({ where: { date } })
      return { taskId: null, isManual: false }
    }

    await prisma.dailyFocus.upsert({
      where: { date },
      create: { date, taskId: candidate.id, isManual: 0, setAt: new Date().toISOString() },
      update: { taskId: candidate.id, isManual: 0, setAt: new Date().toISOString() }
    })
    return { taskId: candidate.id, isManual: false }
  },

  async setDailyFocus(input: { date: string; taskId: number | null }): Promise<void> {
    if (input.taskId == null) {
      await prisma.dailyFocus.deleteMany({ where: { date: input.date } })
      return
    }
    await prisma.dailyFocus.upsert({
      where: { date: input.date },
      create: { date: input.date, taskId: input.taskId, isManual: 1, setAt: new Date().toISOString() },
      update: { taskId: input.taskId, isManual: 1, setAt: new Date().toISOString() }
    })
  }
}
```

Note: the `list` method uses `$queryRawUnsafe` because the repeat-expansion WHERE clause is too dynamic for the Prisma query builder. The Postgres `EXTRACT(DOW FROM ...)` differs from SQLite's `strftime('%w', ...)` — `EXTRACT` returns 0=Sunday..6=Saturday, matching SQLite's `%w`.

- [ ] **Step 2: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse/server"
npx tsc --noEmit
```

Expected: passes. If unused variable warnings (e.g. `rows`, `REPEAT_TYPES`), remove them.

- [ ] **Step 3: Commit**

```bash
git add server/src/modules/tasks/service.ts
git commit -m "feat(server): task service with parent_increment and daily_focus logic"
```

---

### Task 4: Task routes

**Files:**
- Create: `server/src/modules/tasks/routes.ts`
- Modify: `server/src/app.ts` (register routes)

**Interfaces:**
- Produces: `GET /api/v1/tasks` (with query params `scheduledDate`, `goalId`, `status`).
- Produces: `POST /api/v1/tasks`, `PUT /api/v1/tasks/:id`, `DELETE /api/v1/tasks/:id`.
- Produces: `POST /api/v1/tasks/reorder` (body: `{ ids: number[] }`).
- Produces: `POST /api/v1/tasks/:id/toggle-completion` (body: `{ dateKey: string }`).
- Produces: `GET /api/v1/daily-focus/:date`, `PUT /api/v1/daily-focus`.

- [ ] **Step 1: Create `server/src/modules/tasks/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { taskInputSchema, taskFilterSchema } from '../../../../shared/schemas/task'
import { tasksService } from './service'

export const tasksRoutes: FastifyPluginAsync = async (app) => {
  app.get('/tasks', async (request) => {
    const filter = taskFilterSchema.parse(request.query)
    return tasksService.list(filter)
  })

  app.post('/tasks', async (request, reply) => {
    const input = taskInputSchema.parse(request.body)
    const task = await tasksService.create(input)
    reply.code(201)
    return task
  })

  app.put('/tasks/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = taskInputSchema.partial().parse(request.body)
    return tasksService.update(id, patch)
  })

  app.delete('/tasks/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await tasksService.remove(id)
    reply.code(204).send()
  })

  app.post('/tasks/reorder', async (request) => {
    const { ids } = request.body as { ids: number[] }
    if (!Array.isArray(ids)) throw new Error('ids 必须是数组')
    await tasksService.reorder(ids)
    return { ok: true }
  })

  app.post('/tasks/:id/toggle-completion', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const { dateKey } = request.body as { dateKey: string }
    if (!dateKey) throw new Error('dateKey 不能为空')
    return tasksService.toggleCompletion(id, dateKey)
  })

  app.get('/daily-focus/:date', async (request) => {
    const date = (request.params as { date: string }).date
    return tasksService.ensureDailyFocus(date)
  })

  app.put('/daily-focus', async (request) => {
    const input = request.body as { date: string; taskId: number | null }
    await tasksService.setDailyFocus(input)
    return { ok: true }
  })
}
```

- [ ] **Step 2: Register in `server/src/app.ts`**

```typescript
import { tasksRoutes } from './modules/tasks/routes'
// ...
await app.register(tasksRoutes, { prefix: '/api/v1' })
```

- [ ] **Step 3: Smoke test (one-off task with parent_increment)**

Make sure a goal with `target_value` exists. Then:

```bash
# Create goal with target (if none)
curl -X POST http://localhost:3000/api/v1/goals \
  -H "Content-Type: application/json" \
  -d '{"title":"test","level":"small","targetValue":100,"currentValue":50,"startDate":"2026-06-28","endDate":"2026-12-31","color":"#6366f1"}'
# Note the id (e.g., 15)

# Create one-off task with parent_increment=5
curl -X POST http://localhost:3000/api/v1/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"do thing","goalId":15,"parentIncrement":5,"repeatType":"none","scheduledDate":"2026-06-28"}'
# Note the task id (e.g., 1)

# Verify goal.current_value is still 50
curl http://localhost:3000/api/v1/goals | grep -A2 '"id":15'

# Mark task completed
curl -X PUT http://localhost:3000/api/v1/tasks/1 \
  -H "Content-Type: application/json" \
  -d '{"status":"completed"}'

# Verify goal.current_value is now 55
curl http://localhost:3000/api/v1/goals | grep -A2 '"id":15'

# Roll back
curl -X PUT http://localhost:3000/api/v1/tasks/1 \
  -H "Content-Type: application/json" \
  -d '{"status":"pending"}'

# Verify goal.current_value is back to 50
```

- [ ] **Step 4: Smoke test (repeating task with parent_increment)**

```bash
# Create daily repeating task
curl -X POST http://localhost:3000/api/v1/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"daily","goalId":15,"parentIncrement":3,"repeatType":"daily","scheduledDate":"2026-06-28"}'
# Note the id (e.g., 2)

# Toggle completion for today
curl -X POST http://localhost:3000/api/v1/tasks/2/toggle-completion \
  -H "Content-Type: application/json" \
  -d '{"dateKey":"2026-06-28"}'
# Expected: {"completed":true}

# Verify goal.current_value is now 53
curl http://localhost:3000/api/v1/goals | grep -A2 '"id":15'

# Toggle again (un-complete)
curl -X POST http://localhost:3000/api/v1/tasks/2/toggle-completion \
  -H "Content-Type: application/json" \
  -d '{"dateKey":"2026-06-28"}'
# Expected: {"completed":false}

# Verify goal.current_value is back to 50
```

- [ ] **Step 5: Smoke test (daily focus)**

```bash
curl http://localhost:3000/api/v1/daily-focus/2026-06-28
# Expected: {"taskId":<id>,"isManual":false} — picks the one-off task we created
```

- [ ] **Step 6: Commit**

```bash
git add server/src/modules/tasks/routes.ts server/src/app.ts
git commit -m "feat(server): tasks endpoints + daily focus"
```

---

### Task 5: Renderer client API

**Files:**
- Modify: `src/api/types.ts` (add TaskDTO + TaskInputDTO + filter types)
- Create: `src/api/tasks.ts`
- Modify: `src/api/index.ts` (add tasks to barrel)

**Interfaces:**
- Produces: `api.tasks.{list, create, update, remove, reorder, toggleCompletion, ensureDailyFocus, setDailyFocus}` — method names match the existing `window.api.tasks` shape so the store change is minimal.

- [ ] **Step 1: Append Task DTOs to `src/api/types.ts`**

```typescript
export interface TaskDTO {
  id: number
  title: string
  notes: string | null
  goalId: number | null
  milestoneId: number | null
  dueDate: string | null
  scheduledDate: string | null
  priority: number
  status: 'pending' | 'completed' | 'cancelled'
  completedAt: string | null
  estimatedPomodoros: number
  actualPomodoros: number
  parentIncrement: number
  repeatType: 'none' | 'daily' | 'weekdays' | 'weekly'
  sortOrder: number
  createdAt: string
  updatedAt: string
  goalTitle: string | null
  goalColor: string | null
  completedToday: boolean | null
}

export interface TaskInputDTO {
  title: string
  notes?: string | null
  goalId?: number | null
  milestoneId?: number | null
  dueDate?: string | null
  scheduledDate?: string | null
  priority?: 0 | 1 | 2
  estimatedPomodoros?: number
  parentIncrement?: number
  repeatType?: 'none' | 'daily' | 'weekdays' | 'weekly'
  status?: 'pending' | 'completed' | 'cancelled'
  sortOrder?: number
}

export interface TaskFilterDTO {
  scheduledDate?: string
  goalId?: number
  status?: 'pending' | 'completed' | 'cancelled'
}
```

- [ ] **Step 2: Create `src/api/tasks.ts`**

```typescript
import { http } from './client'
import type { TaskDTO, TaskInputDTO, TaskFilterDTO } from './types'

export const tasksApi = {
  list: (filter: TaskFilterDTO = {}) =>
    http<TaskDTO[]>('GET', `/api/v1/tasks?${new URLSearchParams(
      Object.entries(filter).filter(([, v]) => v != null) as [string, string][]
    ).toString()}`),
  create: (input: TaskInputDTO) => http<TaskDTO>('POST', '/api/v1/tasks', input),
  update: (id: number, patch: Partial<TaskInputDTO>) =>
    http<TaskDTO>('PUT', `/api/v1/tasks/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/tasks/${id}`),
  reorder: (ids: number[]) => http<{ ok: boolean }>('POST', '/api/v1/tasks/reorder', { ids }),
  toggleCompletion: (taskId: number, dateKey: string) =>
    http<{ completed: boolean }>('POST', `/api/v1/tasks/${taskId}/toggle-completion`, { dateKey }),
  ensureDailyFocus: (date: string) =>
    http<{ taskId: number | null; isManual: boolean }>('GET', `/api/v1/daily-focus/${date}`),
  setDailyFocus: (input: { date: string; taskId: number | null }) =>
    http<{ ok: boolean }>('PUT', '/api/v1/daily-focus', input)
}
```

- [ ] **Step 3: Add to barrel**

In `src/api/index.ts`:

```typescript
import { tasksApi } from './tasks'
// ...
export const api = {
  goals: goalsApi,
  ideas: ideasApi,
  milestones: milestonesApi,
  reviews: reviewsApi,
  tasks: tasksApi
}
```

- [ ] **Step 4: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 5: Commit**

```bash
git add src/api/
git commit -m "feat(api): tasks client + barrel entry"
```

---

### Task 6: Task adapter (snake_case legacy)

**Files:**
- Modify: `src/api/adapter.ts`

**Interfaces:**
- Produces: `dtoToLegacyTask` (camelCase DTO → snake_case `Task`), `legacyInputToTaskDTO` (snake_case `TaskInput` → camelCase DTO).

- [ ] **Step 1: Append to `src/api/adapter.ts`**

```typescript
import type { TaskDTO, TaskInputDTO } from './types'
import type { Task, TaskInput } from '@/lib/types'

export function dtoToLegacyTask(t: TaskDTO): Task {
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    goal_id: t.goalId,
    milestone_id: t.milestoneId,
    due_date: t.dueDate,
    scheduled_date: t.scheduledDate,
    priority: t.priority as Task['priority'],
    status: t.status as Task['status'],
    completed_at: t.completedAt,
    estimated_pomodoros: t.estimatedPomodoros,
    actual_pomodoros: t.actualPomodoros,
    parent_increment: t.parentIncrement,
    repeat_type: t.repeatType as Task['repeat_type'],
    sort_order: t.sortOrder,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    goal_title: t.goalTitle,
    goal_color: t.goalColor,
    completed_today: t.completedToday ?? undefined
  }
}

export function legacyInputToTaskDTO(input: TaskInput): TaskInputDTO {
  const out: TaskInputDTO = { title: input.title }
  if (input.notes !== undefined) out.notes = input.notes
  if (input.goal_id !== undefined) out.goalId = input.goal_id
  if (input.milestone_id !== undefined) out.milestoneId = input.milestone_id
  if (input.due_date !== undefined) out.dueDate = input.due_date
  if (input.scheduled_date !== undefined) out.scheduledDate = input.scheduled_date
  if (input.priority !== undefined) out.priority = input.priority
  if (input.estimated_pomodoros !== undefined) out.estimatedPomodoros = input.estimated_pomodoros
  if (input.parent_increment !== undefined) out.parentIncrement = input.parent_increment
  if (input.repeat_type !== undefined) out.repeatType = input.repeat_type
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
git commit -m "feat(api): task snake_case adapter"
```

---

### Task 7: Migrate taskStore to HTTP

**Files:**
- Modify: `src/stores/taskStore.ts`

**Interfaces:**
- Produces: `useTaskStore` calls `api.tasks.*` instead of `window.api.tasks.*`. All method signatures stay the same.

- [ ] **Step 1: Rewrite `src/stores/taskStore.ts`**

```typescript
import { create } from 'zustand'
import type { Task, TaskInput } from '@/lib/types'
import { api } from '@/api'
import { dtoToLegacyTask, legacyInputToTaskDTO, stripUndefined } from '@/api/adapter'

interface TaskStore {
  today: Task[]
  byGoal: Record<number, Task[]>
  loading: boolean
  focusTaskId: number | null
  focusIsManual: boolean
  loadToday: () => Promise<void>
  loadByGoal: (goalId: number) => Promise<void>
  addTask: (input: TaskInput) => Promise<Task>
  updateTask: (id: number, patch: Partial<Task>) => Promise<void>
  removeTask: (id: number) => Promise<void>
  toggleComplete: (task: Task) => Promise<void>
  reorder: (ids: number[]) => Promise<void>
  setFocusTask: (taskId: number | null) => Promise<void>
  refreshFocus: () => Promise<void>
}

const todayStr = () => new Date().toISOString().slice(0, 10)

export const useTaskStore = create<TaskStore>((set, get) => ({
  today: [],
  byGoal: {},
  loading: false,
  focusTaskId: null,
  focusIsManual: false,

  loadToday: async () => {
    const today = todayStr()
    set({ loading: true })
    const dtos = await api.tasks.list({ scheduledDate: today })
    const items = dtos.map(dtoToLegacyTask)
    set({ today: items, loading: false })
    try {
      const focus = await api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.taskId, focusIsManual: focus.isManual })
    } catch {
      set({ focusTaskId: null, focusIsManual: false })
    }
  },

  loadByGoal: async (goalId) => {
    const dtos = await api.tasks.list({ goalId })
    set((s) => ({ byGoal: { ...s.byGoal, [goalId]: dtos.map(dtoToLegacyTask) } }))
  },

  addTask: async (input) => {
    const dto = await api.tasks.create(legacyInputToTaskDTO(input))
    const task = dtoToLegacyTask(dto)
    const today = todayStr()
    if (task.scheduled_date === today) {
      set((s) => ({ today: [task, ...s.today] }))
    } else if (task.repeat_type !== 'none') {
      await get().loadToday()
      return task
    }
    if (task.goal_id && get().byGoal[task.goal_id]) {
      await get().loadByGoal(task.goal_id)
    }
    if (task.scheduled_date === today) {
      await get().refreshFocus()
    }
    return task
  },

  updateTask: async (id, patch) => {
    const dtoPatch = stripUndefined(legacyInputToTaskDTO({ title: '', ...patch }))
    if (patch.status !== undefined) (dtoPatch as { status?: string }).status = patch.status
    const dto = await api.tasks.update(id, dtoPatch)
    const updated = dtoToLegacyTask(dto)
    set((s) => ({ today: s.today.map((t) => (t.id === id ? updated : t)) }))
    if (updated.goal_id && get().byGoal[updated.goal_id]) {
      await get().loadByGoal(updated.goal_id)
    }
    await get().refreshFocus()
  },

  removeTask: async (id) => {
    await api.tasks.remove(id)
    set((s) => {
      const byGoal: Record<number, Task[]> = {}
      for (const [gid, list] of Object.entries(s.byGoal)) {
        byGoal[Number(gid)] = list.filter((t) => t.id !== id)
      }
      const nextFocus = s.focusTaskId === id ? null : s.focusTaskId
      return {
        today: s.today.filter((t) => t.id !== id),
        byGoal,
        focusTaskId: nextFocus
      }
    })
    await get().refreshFocus()
  },

  toggleComplete: async (task) => {
    if (task.repeat_type !== 'none') {
      const today = todayStr()
      const { completed } = await api.tasks.toggleCompletion(task.id, today)
      set((s) => ({
        today: s.today.map((t) => (t.id === task.id ? { ...t, completed_today: completed } : t))
      }))
      await get().refreshFocus()
      return
    }
    const next = task.status === 'completed' ? 'pending' : 'completed'
    await get().updateTask(task.id, { status: next })
  },

  reorder: async (ids) => {
    await api.tasks.reorder(ids)
  },

  setFocusTask: async (taskId) => {
    const today = todayStr()
    await api.tasks.setDailyFocus({ date: today, taskId })
    set({ focusTaskId: taskId, focusIsManual: true })
  },

  refreshFocus: async () => {
    const today = todayStr()
    try {
      const focus = await api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.taskId, focusIsManual: focus.isManual })
    } catch {
      /* ignore */
    }
  }
}))
```

- [ ] **Step 2: Verify typecheck**

```bash
npm run typecheck
```

- [ ] **Step 3: Commit**

```bash
git add src/stores/taskStore.ts
git commit -m "refactor(taskStore): switch to HTTP api"
```

---

### Task 8: Data migration (tasks + task_completions + daily_focus)

**Files:**
- Create: `server/scripts/migrate-2b-tasks-from-sqlite.ts`

**Interfaces:**
- Produces: a runnable script that copies `tasks`, `task_completions`, `daily_focus` rows from SQLite into Postgres, preserving IDs and FK relationships, resetting sequences.

- [ ] **Step 1: Create `server/scripts/migrate-2b-tasks-from-sqlite.ts`**

```typescript
import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlTask {
  id: number; title: string; notes: string | null
  goal_id: number | null; milestone_id: number | null
  due_date: string | null; scheduled_date: string | null
  priority: number; status: string; completed_at: string | null
  estimated_pomodoros: number; actual_pomodoros: number
  parent_increment: number; repeat_type: string; sort_order: number
  created_at: string; updated_at: string
}
interface SqlCompletion {
  id: number; task_id: number; completed_date: string; created_at: string
}
interface SqlFocus {
  date: string; task_id: number; is_manual: number; set_at: string
}

async function migrateTasks(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM tasks').all() as SqlTask[]
  console.log(`tasks: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.task.count()
  if (existing > 0) { console.error(`tasks 已有 ${existing} 条,跳过`); return }

  const validStatus = new Set(['pending', 'completed', 'cancelled'])
  const validRepeat = new Set(['none', 'daily', 'weekdays', 'weekly'])
  for (const r of rows) {
    if (!validStatus.has(r.status)) throw new Error(`task ${r.id} 异常 status: ${r.status}`)
    if (!validRepeat.has(r.repeat_type)) throw new Error(`task ${r.id} 异常 repeat_type: ${r.repeat_type}`)
  }

  await prisma.$transaction(
    rows.map((r) => prisma.task.create({
      data: {
        id: r.id, title: r.title, notes: r.notes,
        goalId: r.goal_id, milestoneId: r.milestone_id,
        dueDate: r.due_date, scheduledDate: r.scheduled_date,
        priority: r.priority, status: r.status, completedAt: r.completed_at,
        estimatedPomodoros: r.estimated_pomodoros, actualPomodoros: r.actual_pomodoros,
        parentIncrement: r.parent_increment, repeatType: r.repeat_type,
        sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('tasks', 'id'), ${maxId})`
  console.log(`tasks: 导入完成, max id=${maxId}`)
}

async function migrateCompletions(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM task_completions').all() as SqlCompletion[]
  console.log(`task_completions: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.taskCompletion.count()
  if (existing > 0) { console.error(`task_completions 已有 ${existing} 条,跳过`); return }

  await prisma.$transaction(
    rows.map((r) => prisma.taskCompletion.create({
      data: {
        id: r.id, taskId: r.task_id,
        completedDate: r.completed_date, createdAt: r.created_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('task_completions', 'id'), ${maxId})`
  console.log(`task_completions: 导入完成, max id=${maxId}`)
}

async function migrateFocus(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM daily_focus').all() as SqlFocus[]
  console.log(`daily_focus: ${rows.length} 行`)
  if (rows.length === 0) return
  const existing = await prisma.dailyFocus.count()
  if (existing > 0) { console.error(`daily_focus 已有 ${existing} 条,跳过`); return }

  await prisma.$transaction(
    rows.map((r) => prisma.dailyFocus.create({
      data: { date: r.date, taskId: r.task_id, isManual: r.is_manual, setAt: r.set_at }
    }))
  )
  console.log(`daily_focus: 导入完成`)
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  try {
    await migrateTasks(sqlite)
    await migrateCompletions(sqlite)
    await migrateFocus(sqlite)
  } finally {
    sqlite.close()
  }
  await prisma.$disconnect()
}

main().catch((e) => { console.error(e); process.exit(1) })
```

- [ ] **Step 2: Run the migration**

```bash
cd "D:/projects/TodayFocuse/server"
export PATH="/d/tools/NodeJS:$PATH"
npx tsx scripts/migrate-2b-tasks-from-sqlite.ts
```

- [ ] **Step 3: Verify counts**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "
SELECT 'tasks' AS t, COUNT(*) FROM tasks
UNION ALL SELECT 'task_completions', COUNT(*) FROM task_completions
UNION ALL SELECT 'daily_focus', COUNT(*) FROM daily_focus;
"
```

- [ ] **Step 4: Commit**

```bash
git add server/scripts/migrate-2b-tasks-from-sqlite.ts
git commit -m "feat(server): one-shot migration for tasks/completions/focus"
```

---

### Task 9: End-to-end verification

**Files:** none.

- [ ] **Step 1: Backend + Electron running**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
cd server && npm run dev
# in another terminal:
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run dev
```

- [ ] **Step 2: Verify Today page loads migrated tasks**

Navigate to "今日" page. Pre-existing tasks from SQLite should appear (sorted by `sort_order`, then `created_at DESC`). Repeating tasks for today should also appear.

- [ ] **Step 3: Verify completion +N on one-off task**

Find or create a small goal with `target_value > 0` and `current_value = X`. Note the values. Create a one-off task with `parent_increment=5` under that goal, scheduled today. Toggle complete → goal `current_value` should jump to `X+5` (check in Goals page). Toggle un-complete → back to `X`.

- [ ] **Step 4: Verify completion +N on repeating task**

Create a `daily` repeating task with `parent_increment=3` under the same goal. Today's `current_value` should be `X` before. Toggle complete → `X+3`. Toggle again (un-complete) → back to `X`.

- [ ] **Step 5: Verify daily focus**

Today page should auto-recommend a focus task. If you create a high-priority task with a goal and reload, it should become the focus. Click "聚焦" on another task → `focusIsManual=true` and persists across reloads.

- [ ] **Step 6: Verify goal detail task list**

Navigate to a goal. Its tasks should appear (filter by `goalId`). Edit/delete from there works.

- [ ] **Step 7: Verify calendar page**

Calendar page mirrors `repeatApplies` in TS (not via backend filter). It loads all tasks via `api.tasks.list({})` and expands repeats client-side. Verify it still works.

- [ ] **Step 8: Verify restart persistence**

Close Electron, restart. All task state persists (DB-backed now).

- [ ] **Step 9: Commit any fixes**

---

## Self-Review Summary

**Spec coverage:**
- ✅ Tasks CRUD + reorder — Tasks 3/4
- ✅ `parent_increment` +N/-N on one-off status flip — Task 3 (`update`), verified Task 9 Step 3
- ✅ `parent_increment` +N/-N on repeating completion toggle — Task 3 (`toggleCompletion`), verified Task 9 Step 4
- ✅ Repeating task expansion in `list` — Task 3 (`list` raw SQL with `repeatClause`)
- ✅ Daily focus auto-recommendation + manual override — Task 3 (`ensureDailyFocus`, `setDailyFocus`), Task 4 routes
- ✅ Small-goal validation on create/update — Task 3
- ✅ Data migration preserving IDs — Task 8
- ✅ Renderer store migration — Task 7

**Out of scope (Phase 2C):**
- `pomodoro` sessions and `actual_pomodoros` increments (the column exists in this schema, but no code increments it yet)
- `stats` aggregations (will join tasks + pomodoro_sessions, both available after this plan)

**Ordering constraint:** Phase 2C depends on this plan (specifically: pomodoro completion writes `tasks.actual_pomodoros++`, stats reads `tasks.completed_at`).

**Known carryover:**
- The `tasks:list` raw SQL has minor duplication (`rows` then `rawRows` with same query). The implementer should remove the `rows` line and the `REPEAT_TYPES` const if flagged by typecheck — they're unused. Left in the plan as a hint about what's safe to delete.
