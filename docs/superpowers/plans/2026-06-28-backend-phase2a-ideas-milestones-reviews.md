# Phase 2A: Ideas + Milestones + Daily Reviews Migration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate three simple-CRUD domains (ideas, milestones, daily reviews) from Electron IPC/SQLite to Fastify+Postgres+HTTP, following the patterns established in Phase 1.

**Architecture:** Each domain gets a Prisma model, a Zod input schema in `shared/schemas/`, a `server/src/modules/<domain>/` folder (service.ts + routes.ts), a `src/api/<domain>.ts` client, and a store refactor from `window.api.X.*` to `api.X.*`. Snake_case legacy types are kept on the renderer side via the adapter pattern (like Phase 1's goals). One data-migration script per domain copies existing SQLite rows into Postgres.

**Tech Stack:** Fastify 5, Prisma 5, PostgreSQL 16, Zod 3, better-sqlite3 (read-only, for migration), TypeScript 5.

## Global Constraints

- Node.js 20+ via `/d/tools/NodeJS` on this machine; always `export PATH="/d/tools/NodeJS:$PATH"` before any npm/node command.
- Don't touch tasks / pomodoro / stats / daily-focus — those are Phase 2B/2C.
- Phase 1 patterns are load-bearing: `fp()` wrapping for plugins, `@map` for snake_case columns, shared Zod schemas, camelCase DTO ↔ snake_case legacy adapter.
- Postgres runs at `localhost:15432` (NOT 5432 — Hyper-V reserves that port on this machine). `DATABASE_URL` in `server/.env` already reflects this.
- After every task, run `npm run typecheck` from repo root and confirm it passes.
- Milestones reference `goals.id` via FK — Phase 1 must be complete (it is) before this plan runs.
- Data-migration scripts read from `C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite` (the existing SQLite file). Override path via `process.argv[2]`.

---

### Task 1: Prisma schema additions (ideas + milestones + daily_reviews)

**Files:**
- Modify: `server/prisma/schema.prisma`
- Generated: `server/prisma/migrations/<timestamp>_ideas_milestones_reviews/`

**Interfaces:**
- Produces: `prisma.idea`, `prisma.milestone`, `prisma.dailyReview` models with full CRUD.
- Produces: `Milestone.goalId` FK to `Goal.id` with `onDelete: Cascade` (matches SQLite behavior in `electron/main/db/schema.ts:31`).

- [ ] **Step 1: Append three models to `server/prisma/schema.prisma`**

Add at the end of the file (after the `Goal` model's closing brace):

```prisma
model Idea {
  id        Int    @id @default(autoincrement())
  content   String
  color     String @default("#6366f1")
  createdAt String @map("created_at")
  updatedAt String @map("updated_at")

  @@index([createdAt])
  @@map("ideas")
}

model Milestone {
  id        Int    @id @default(autoincrement())
  goalId    Int    @map("goal_id")
  title     String
  dueDate   String? @map("due_date")
  completed Int    @default(0)
  sortOrder Int    @default(0) @map("sort_order")
  createdAt String @map("created_at")

  goal Goal @relation(fields: [goalId], references: [id], onDelete: Cascade)

  @@index([goalId])
  @@map("milestones")
}

model DailyReview {
  date      String   @id
  mood      Int?
  content   String?
  updatedAt String   @map("updated_at")

  @@map("daily_reviews")
}
```

Also add the back-relation on `Goal` (so Prisma accepts `Milestone.goal`):

```prisma
  milestones Milestone[]
```

Add this line inside the existing `model Goal { ... }` block, after the `children Goal[] @relation("GoalToParent")` line.

- [ ] **Step 2: Generate migration**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name ideas_milestones_reviews
```

Expected: new migration folder created, client regenerated, DB updated.

- [ ] **Step 3: Verify tables exist**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c '\dt ideas milestones daily_reviews'
```

Expected: lists all three tables.

- [ ] **Step 4: Verify FK cascade on milestones**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "
SELECT tc.constraint_name, rc.delete_rule
FROM information_schema.table_constraints tc
JOIN information_schema.referential_constraints rc ON tc.constraint_name = rc.constraint_name
WHERE tc.table_name = 'milestones';
"
```

Expected: one row with `delete_rule = CASCADE`.

- [ ] **Step 5: Commit**

```bash
cd "D:/projects/TodayFocuse"
git add server/prisma/
git commit -m "feat(server): prisma models for ideas/milestones/daily_reviews"
```

---

### Task 2: Shared Zod schemas

**Files:**
- Create: `shared/schemas/idea.ts`
- Create: `shared/schemas/milestone.ts`
- Create: `shared/schemas/review.ts`

**Interfaces:**
- Produces: `ideaInputSchema` + `IdeaInput` type from `shared/schemas/idea.ts`.
- Produces: `milestoneInputSchema` + `MilestoneInput` type from `shared/schemas/milestone.ts`.
- Produces: `reviewInputSchema` + `ReviewInput` type from `shared/schemas/review.ts`.

- [ ] **Step 1: Create `shared/schemas/idea.ts`**

```typescript
import { z } from 'zod'

export const ideaInputSchema = z.object({
  content: z.string().min(1, '内容不能为空'),
  color: z.string().optional()
})

export type IdeaInput = z.infer<typeof ideaInputSchema>
```

- [ ] **Step 2: Create `shared/schemas/milestone.ts`**

```typescript
import { z } from 'zod'

export const milestoneInputSchema = z.object({
  goalId: z.number().int().positive(),
  title: z.string().min(1, '标题不能为空'),
  dueDate: z.string().nullable().optional(),
  completed: z.boolean().optional(),
  sortOrder: z.number().int().optional()
})

export type MilestoneInput = z.infer<typeof milestoneInputSchema>
```

- [ ] **Step 3: Create `shared/schemas/review.ts`**

```typescript
import { z } from 'zod'

export const reviewInputSchema = z.object({
  date: z.string().min(1, '日期不能为空'),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  content: z.string().nullable().optional()
})

export type ReviewInput = z.infer<typeof reviewInputSchema>
```

- [ ] **Step 4: Verify typecheck**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run typecheck
```

Expected: passes.

- [ ] **Step 5: Commit**

```bash
git add shared/schemas/
git commit -m "feat(shared): zod schemas for idea/milestone/review inputs"
```

---

### Task 3: Ideas module (service + routes)

**Files:**
- Create: `server/src/modules/ideas/service.ts`
- Create: `server/src/modules/ideas/routes.ts`
- Modify: `server/src/app.ts` (register routes)

**Interfaces:**
- Produces: `ideasService` with `list`, `create`, `update`, `remove`.
- Produces: `GET/POST/PUT/DELETE /api/v1/ideas(:id)` endpoints.
- Default color `#6366f1` when input.color is undefined (matches `electron/main/ipc/ideas.ts:20`).

- [ ] **Step 1: Create `server/src/modules/ideas/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { Idea } from '@prisma/client'
import type { IdeaInput } from '../../../../shared/schemas/idea'

export const ideasService = {
  async list(): Promise<Idea[]> {
    return prisma.idea.findMany({ orderBy: { createdAt: 'desc' } })
  },

  async create(input: IdeaInput): Promise<Idea> {
    const now = new Date().toISOString()
    return prisma.idea.create({
      data: {
        content: input.content,
        color: input.color ?? '#6366f1',
        createdAt: now,
        updatedAt: now
      }
    })
  },

  async update(id: number, patch: Partial<IdeaInput>): Promise<Idea> {
    return prisma.idea.update({
      where: { id },
      data: { ...patch, updatedAt: new Date().toISOString() }
    })
  },

  async remove(id: number): Promise<void> {
    await prisma.idea.delete({ where: { id } })
  }
}
```

- [ ] **Step 2: Create `server/src/modules/ideas/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { ideaInputSchema } from '../../../../shared/schemas/idea'
import { ideasService } from './service'

export const ideasRoutes: FastifyPluginAsync = async (app) => {
  app.get('/ideas', async () => ideasService.list())

  app.post('/ideas', async (request, reply) => {
    const input = ideaInputSchema.parse(request.body)
    const idea = await ideasService.create(input)
    reply.code(201)
    return idea
  })

  app.put('/ideas/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = ideaInputSchema.partial().parse(request.body)
    return ideasService.update(id, patch)
  })

  app.delete('/ideas/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await ideasService.remove(id)
    reply.code(204).send()
  })
}
```

- [ ] **Step 3: Register in `server/src/app.ts`**

Add import and register call. The file should now look like:

```typescript
import Fastify, { FastifyInstance } from 'fastify'
import { authPlugin } from './plugins/auth'
import { errorPlugin } from './plugins/error'
import { corsPlugin } from './plugins/cors'
import { goalsRoutes } from './modules/goals/routes'
import { ideasRoutes } from './modules/ideas/routes'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: process.env.NODE_ENV === 'production' ? 'info' : 'debug' }
  })

  await app.register(errorPlugin)
  await app.register(corsPlugin)
  await app.register(authPlugin)

  app.get('/api/v1/health', async () => ({
    status: 'ok',
    timestamp: new Date().toISOString()
  }))

  await app.register(goalsRoutes, { prefix: '/api/v1' })
  await app.register(ideasRoutes, { prefix: '/api/v1' })

  return app
}
```

- [ ] **Step 4: Smoke test**

```bash
cd "D:/projects/TodayFocuse/server"
npm run dev
```

In another terminal (token can be empty — localhost is exempt per Phase 1 auth plugin):

```bash
curl -X POST http://localhost:3000/api/v1/ideas \
  -H "Content-Type: application/json" \
  -d '{"content":"测试想法"}'

curl http://localhost:3000/api/v1/ideas
```

Expected: `201` then `200` with array containing the created idea.

- [ ] **Step 5: Commit**

```bash
git add server/src/modules/ideas/ server/src/app.ts
git commit -m "feat(server): ideas CRUD endpoints"
```

---

### Task 4: Milestones module (service + routes)

**Files:**
- Create: `server/src/modules/milestones/service.ts`
- Create: `server/src/modules/milestones/routes.ts`
- Modify: `server/src/app.ts` (register routes)

**Interfaces:**
- Produces: `milestonesService` with `listByGoal`, `create`, `update`, `remove`.
- Produces: `GET /api/v1/goals/:goalId/milestones`, `POST /api/v1/milestones`, `PUT/DELETE /api/v1/milestones/:id`.
- `completed` is stored as `Int` (0/1) in DB but exposed as `boolean` in DTO via service conversion.

- [ ] **Step 1: Create `server/src/modules/milestones/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { Milestone } from '@prisma/client'
import type { MilestoneInput } from '../../../../shared/schemas/milestone'

// Prisma model uses Int (0/1); renderer expects boolean. Convert at the boundary.
export interface MilestoneDTO {
  id: number
  goalId: number
  title: string
  dueDate: string | null
  completed: boolean
  sortOrder: number
  createdAt: string
}

function toDTO(m: Milestone): MilestoneDTO {
  return {
    id: m.id,
    goalId: m.goalId,
    title: m.title,
    dueDate: m.dueDate,
    completed: m.completed !== 0,
    sortOrder: m.sortOrder,
    createdAt: m.createdAt
  }
}

export const milestonesService = {
  async listByGoal(goalId: number): Promise<MilestoneDTO[]> {
    const rows = await prisma.milestone.findMany({
      where: { goalId },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }]
    })
    return rows.map(toDTO)
  },

  async create(input: MilestoneInput): Promise<MilestoneDTO> {
    const created = await prisma.milestone.create({
      data: {
        goalId: input.goalId,
        title: input.title,
        dueDate: input.dueDate ?? null,
        completed: input.completed ? 1 : 0,
        sortOrder: input.sortOrder ?? 0,
        createdAt: new Date().toISOString()
      }
    })
    return toDTO(created)
  },

  async update(id: number, patch: Partial<MilestoneInput>): Promise<MilestoneDTO> {
    const data: Record<string, unknown> = {}
    if (patch.title !== undefined) data.title = patch.title
    if (patch.dueDate !== undefined) data.dueDate = patch.dueDate
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder
    if (patch.completed !== undefined) data.completed = patch.completed ? 1 : 0
    const updated = await prisma.milestone.update({ where: { id }, data })
    return toDTO(updated)
  },

  async remove(id: number): Promise<void> {
    await prisma.milestone.delete({ where: { id } })
  }
}
```

- [ ] **Step 2: Create `server/src/modules/milestones/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { milestoneInputSchema } from '../../../../shared/schemas/milestone'
import { milestonesService } from './service'

export const milestonesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/goals/:goalId/milestones', async (request) => {
    const goalId = Number((request.params as { goalId: string }).goalId)
    return milestonesService.listByGoal(goalId)
  })

  app.post('/milestones', async (request, reply) => {
    const input = milestoneInputSchema.parse(request.body)
    const m = await milestonesService.create(input)
    reply.code(201)
    return m
  })

  app.put('/milestones/:id', async (request) => {
    const id = Number((request.params as { id: string }).id)
    const patch = milestoneInputSchema.partial().parse(request.body)
    return milestonesService.update(id, patch)
  })

  app.delete('/milestones/:id', async (request, reply) => {
    const id = Number((request.params as { id: string }).id)
    await milestonesService.remove(id)
    reply.code(204).send()
  })
}
```

- [ ] **Step 3: Register in `server/src/app.ts`**

Add `import { milestonesRoutes } from './modules/milestones/routes'` and `await app.register(milestonesRoutes, { prefix: '/api/v1' })` after the ideas registration.

- [ ] **Step 4: Smoke test**

```bash
# assumes a goal with id=1 exists (Phase 1 data migration created 14)
curl -X POST http://localhost:3000/api/v1/milestones \
  -H "Content-Type: application/json" \
  -d '{"goalId":1,"title":"测试里程碑"}'

curl http://localhost:3000/api/v1/goals/1/milestones
```

Expected: `201` then `200` with array. The returned objects should have `completed: false` (boolean), not `0`.

- [ ] **Step 5: Commit**

```bash
git add server/src/modules/milestones/ server/src/app.ts
git commit -m "feat(server): milestones CRUD endpoints"
```

---

### Task 5: Daily reviews module (service + routes)

**Files:**
- Create: `server/src/modules/reviews/service.ts`
- Create: `server/src/modules/reviews/routes.ts`
- Modify: `server/src/app.ts` (register routes)

**Interfaces:**
- Produces: `reviewsService` with `getByDate`, `upsert`.
- Produces: `GET /api/v1/reviews/:date`, `PUT /api/v1/reviews`.
- Upsert uses `COALESCE` semantics so partial patches don't overwrite existing fields with NULL — matches `electron/main/ipc/reviews.ts:18-20`.

- [ ] **Step 1: Create `server/src/modules/reviews/service.ts`**

```typescript
import { prisma } from '../../lib/prisma'
import type { DailyReview } from '@prisma/client'
import type { ReviewInput } from '../../../../shared/schemas/review'

export const reviewsService = {
  async getByDate(date: string): Promise<DailyReview | null> {
    return prisma.dailyReview.findUnique({ where: { date } })
  },

  async upsert(input: ReviewInput): Promise<DailyReview> {
    const updatedAt = new Date().toISOString()
    const mood = input.mood ?? null
    const content = input.content ?? null

    // COALESCE 语义:patch 字段为 null 时不覆盖已有值
    // Prisma upsert 不支持 COALESCE,需要先 read 再决定
    const existing = await prisma.dailyReview.findUnique({ where: { date: input.date } })
    const nextMood = mood !== null ? mood : existing?.mood ?? null
    const nextContent = content !== null ? content : existing?.content ?? null

    return prisma.dailyReview.upsert({
      where: { date: input.date },
      create: { date: input.date, mood: nextMood, content: nextContent, updatedAt },
      update: { mood: nextMood, content: nextContent, updatedAt }
    })
  }
}
```

- [ ] **Step 2: Create `server/src/modules/reviews/routes.ts`**

```typescript
import { FastifyPluginAsync } from 'fastify'
import { reviewInputSchema } from '../../../../shared/schemas/review'
import { reviewsService } from './service'

export const reviewsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/reviews/:date', async (request) => {
    const date = (request.params as { date: string }).date
    return (await reviewsService.getByDate(date)) ?? null
  })

  app.put('/reviews', async (request) => {
    const input = reviewInputSchema.parse(request.body)
    return reviewsService.upsert(input)
  })
}
```

- [ ] **Step 3: Register in `server/src/app.ts`**

Add import and register call.

- [ ] **Step 4: Smoke test**

```bash
curl -X PUT http://localhost:3000/api/v1/reviews \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-06-28","mood":4,"content":"今天不错"}'

curl http://localhost:3000/api/v1/reviews/2026-06-28

# partial patch: content stays, mood updates
curl -X PUT http://localhost:3000/api/v1/reviews \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-06-28","mood":5}'
```

Expected: third call returns `mood:5, content:"今天不错"` (content preserved by COALESCE).

- [ ] **Step 5: Commit**

```bash
git add server/src/modules/reviews/ server/src/app.ts
git commit -m "feat(server): daily reviews get+upsert endpoints"
```

---

### Task 6: Renderer client APIs + barrel

**Files:**
- Create: `src/api/ideas.ts`
- Create: `src/api/milestones.ts`
- Create: `src/api/reviews.ts`
- Modify: `src/api/types.ts` (add DTOs)
- Modify: `src/api/index.ts` (add to barrel)

**Interfaces:**
- Produces: `api.ideas.{list,create,update,remove}` mirroring `window.api.ideas` shape.
- Produces: `api.milestones.{list,create,update,remove}` — note `list(goalId)` not `listByGoal` to match legacy renderer calls.
- Produces: `api.reviews.{get,upsert}` mirroring `window.api.reviews`.

- [ ] **Step 1: Append DTOs to `src/api/types.ts`**

```typescript
export interface IdeaDTO {
  id: number
  content: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface IdeaInputDTO {
  content: string
  color?: string
}

export interface MilestoneDTO {
  id: number
  goalId: number
  title: string
  dueDate: string | null
  completed: boolean
  sortOrder: number
  createdAt: string
}

export interface MilestoneInputDTO {
  goalId: number
  title: string
  dueDate?: string | null
  completed?: boolean
  sortOrder?: number
}

export interface ReviewDTO {
  date: string
  mood: number | null
  content: string | null
  updatedAt: string
}

export interface ReviewInputDTO {
  date: string
  mood?: number | null
  content?: string | null
}
```

- [ ] **Step 2: Create `src/api/ideas.ts`**

```typescript
import { http } from './client'
import type { IdeaDTO, IdeaInputDTO } from './types'

export const ideasApi = {
  list: () => http<IdeaDTO[]>('GET', '/api/v1/ideas'),
  create: (input: IdeaInputDTO) => http<IdeaDTO>('POST', '/api/v1/ideas', input),
  update: (id: number, patch: Partial<IdeaInputDTO>) =>
    http<IdeaDTO>('PUT', `/api/v1/ideas/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/ideas/${id}`)
}
```

- [ ] **Step 3: Create `src/api/milestones.ts`**

```typescript
import { http } from './client'
import type { MilestoneDTO, MilestoneInputDTO } from './types'

export const milestonesApi = {
  list: (goalId: number) =>
    http<MilestoneDTO[]>('GET', `/api/v1/goals/${goalId}/milestones`),
  create: (input: MilestoneInputDTO) =>
    http<MilestoneDTO>('POST', '/api/v1/milestones', input),
  update: (id: number, patch: Partial<MilestoneInputDTO>) =>
    http<MilestoneDTO>('PUT', `/api/v1/milestones/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/milestones/${id}`)
}
```

- [ ] **Step 4: Create `src/api/reviews.ts`**

```typescript
import { http } from './client'
import type { ReviewDTO, ReviewInputDTO } from './types'

export const reviewsApi = {
  get: (date: string) =>
    http<ReviewDTO | null>('GET', `/api/v1/reviews/${date}`),
  upsert: (input: ReviewInputDTO) =>
    http<ReviewDTO>('PUT', '/api/v1/reviews', input)
}
```

- [ ] **Step 5: Update barrel `src/api/index.ts`**

```typescript
import { goalsApi } from './goals'
import { ideasApi } from './ideas'
import { milestonesApi } from './milestones'
import { reviewsApi } from './reviews'

export const api = {
  goals: goalsApi,
  ideas: ideasApi,
  milestones: milestonesApi,
  reviews: reviewsApi
}
```

- [ ] **Step 6: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 7: Commit**

```bash
git add src/api/
git commit -m "feat(api): ideas/milestones/reviews clients + barrel"
```

---

### Task 7: Extend adapter for snake_case legacy types

**Files:**
- Modify: `src/api/adapter.ts`

**Interfaces:**
- Produces: `dtoToLegacyIdea`, `legacyInputToIdeaDTO`, `dtoToLegacyMilestone`, `legacyInputToMilestoneDTO`, `dtoToLegacyReview`, `legacyInputToReviewDTO`.
- Produces:snake_case legacy objects matching the `Idea` / `Milestone` / `DailyReview` types in `src/shared/types.ts`.

- [ ] **Step 1: Read existing `src/api/adapter.ts` to confirm pattern**

```bash
cat src/api/adapter.ts
```

Confirm `dtoToLegacyGoal`, `legacyInputToDTO`, `stripUndefined` are present.

- [ ] **Step 2: Append idea/milestone/review adapters to `src/api/adapter.ts`**

```typescript
import type { IdeaDTO, IdeaInputDTO, MilestoneDTO, MilestoneInputDTO, ReviewDTO, ReviewInputDTO } from './types'
import type { Idea, IdeaInput, Milestone, DailyReview } from '@/lib/types'

export function dtoToLegacyIdea(d: IdeaDTO): Idea {
  return {
    id: d.id,
    content: d.content,
    color: d.color,
    created_at: d.createdAt,
    updated_at: d.updatedAt
  }
}

export function legacyInputToIdeaDTO(input: IdeaInput): IdeaInputDTO {
  return { content: input.content, color: input.color }
}

export function dtoToLegacyMilestone(m: MilestoneDTO): Milestone {
  return {
    id: m.id,
    goal_id: m.goalId,
    title: m.title,
    due_date: m.dueDate,
    completed: m.completed,
    sort_order: m.sortOrder,
    created_at: m.createdAt
  }
}

export function legacyInputToMilestoneDTO(
  input: Partial<Milestone> & { goal_id?: number; title?: string }
): MilestoneInputDTO {
  const out: MilestoneInputDTO = {
    goalId: input.goal_id ?? 0,
    title: input.title ?? ''
  }
  if (input.due_date !== undefined) out.dueDate = input.due_date
  if (input.completed !== undefined) out.completed = input.completed
  if (input.sort_order !== undefined) out.sortOrder = input.sort_order
  return out
}

export function dtoToLegacyReview(r: ReviewDTO): DailyReview {
  return {
    date: r.date,
    mood: r.mood,
    content: r.content,
    updated_at: r.updatedAt
  }
}

export function legacyInputToReviewDTO(
  input: Partial<DailyReview> & { date: string }
): ReviewInputDTO {
  const out: ReviewInputDTO = { date: input.date }
  if (input.mood !== undefined) out.mood = input.mood
  if (input.content !== undefined) out.content = input.content
  return out
}
```

- [ ] **Step 3: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes. If errors about `MilestoneInputDTO.goalId` requiring non-zero, the `goal_id ?? 0` fallback is only a type-level placeholder — runtime callers always pass `goal_id`. If typecheck fails, ensure callsites pass through correctly in the next task.

- [ ] **Step 4: Commit**

```bash
git add src/api/adapter.ts
git commit -m "feat(api): snake_case adapters for idea/milestone/review"
```

---

### Task 8: Migrate ideaStore to HTTP

**Files:**
- Modify: `src/stores/ideaStore.ts`

**Interfaces:**
- Produces: `useIdeaStore` calls `api.ideas.*` instead of `window.api.ideas.*`.
- Internal store type stays as legacy `Idea` (snake_case) — UI components don't change.

- [ ] **Step 1: Rewrite `src/stores/ideaStore.ts`**

```typescript
import { create } from 'zustand'
import type { Idea, IdeaInput } from '@/lib/types'
import { api } from '@/api'
import { dtoToLegacyIdea, legacyInputToIdeaDTO, stripUndefined } from '@/api/adapter'

interface IdeaStore {
  ideas: Idea[]
  loading: boolean
  load: () => Promise<void>
  add: (input: IdeaInput) => Promise<Idea>
  update: (id: number, patch: Partial<IdeaInput>) => Promise<void>
  remove: (id: number) => Promise<void>
  getById: (id: number | null) => Idea | undefined
}

const IDEA_COLORS = [
  '#6366f1', '#ec4899', '#f59e0b', '#10b981',
  '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'
]

export const randomIdeaColor = (): string => IDEA_COLORS[Math.floor(Math.random() * IDEA_COLORS.length)]

export const useIdeaStore = create<IdeaStore>((set, get) => ({
  ideas: [],
  loading: false,

  load: async () => {
    set({ loading: true })
    const dtos = await api.ideas.list()
    set({ ideas: dtos.map(dtoToLegacyIdea), loading: false })
  },

  add: async (input) => {
    const dto = await api.ideas.create(legacyInputToIdeaDTO(input))
    const idea = dtoToLegacyIdea(dto)
    set((s) => ({ ideas: [idea, ...s.ideas] }))
    return idea
  },

  update: async (id, patch) => {
    const dtoPatch = stripUndefined(legacyInputToIdeaDTO({ content: '', ...patch }))
    const dto = await api.ideas.update(id, dtoPatch)
    set((s) => ({ ideas: s.ideas.map((i) => (i.id === id ? dtoToLegacyIdea(dto) : i)) }))
  },

  remove: async (id) => {
    await api.ideas.remove(id)
    set((s) => ({ ideas: s.ideas.filter((i) => i.id !== id) }))
  },

  getById: (id) => (id == null ? undefined : get().ideas.find((i) => i.id === id))
}))
```

- [ ] **Step 2: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 3: Commit**

```bash
git add src/stores/ideaStore.ts
git commit -m "refactor(ideaStore): switch to HTTP api"
```

---

### Task 9: Migrate milestones calls in goalStore to HTTP

**Files:**
- Modify: `src/stores/goalStore.ts`

**Interfaces:**
- Produces: `useGoalStore.{loadMilestones, addMilestone, toggleMilestone, removeMilestone}` call `api.milestones.*` instead of `window.api.milestones.*`.

- [ ] **Step 1: Read current `src/stores/goalStore.ts`**

```bash
cat src/stores/goalStore.ts
```

The Phase 1 version already uses `api.goals.*` for goal CRUD but still calls `window.api.milestones.*` for milestones (see lines 52-83).

- [ ] **Step 2: Replace milestone methods**

In `src/stores/goalStore.ts`, replace the four milestone methods with:

```typescript
  loadMilestones: async (goalId) => {
    const dtos = await api.milestones.list(goalId)
    set((s) => ({ milestones: { ...s.milestones, [goalId]: dtos.map(dtoToLegacyMilestone) } }))
  },

  addMilestone: async (goalId, title, dueDate) => {
    const dto = await api.milestones.create({ goalId, title, dueDate: dueDate ?? null })
    const m = dtoToLegacyMilestone(dto)
    set((s) => ({
      milestones: { ...s.milestones, [goalId]: [...(s.milestones[goalId] ?? []), m] }
    }))
  },

  toggleMilestone: async (m) => {
    const dto = await api.milestones.update(m.id, { completed: !m.completed })
    const updated = dtoToLegacyMilestone(dto)
    set((s) => ({
      milestones: {
        ...s.milestones,
        [m.goal_id]: (s.milestones[m.goal_id] ?? []).map((x) => (x.id === m.id ? updated : x))
      }
    }))
  },

  removeMilestone: async (id) => {
    await api.milestones.remove(id)
    set((s) => {
      const next = { ...s.milestones }
      for (const k of Object.keys(next)) {
        next[Number(k)] = next[Number(k)].filter((x) => x.id !== id)
      }
      return { milestones: next }
    })
  },
```

Update imports at the top:

```typescript
import { dtoToLegacyGoal, legacyInputToDTO, stripUndefined, dtoToLegacyMilestone } from '@/api/adapter'
```

- [ ] **Step 3: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/stores/goalStore.ts
git commit -m "refactor(goalStore): milestones via HTTP api"
```

---

### Task 10: Migrate review calls to HTTP

**Files:**
- Modify: any page/store that calls `window.api.reviews.*`

**Interfaces:**
- Produces: all `window.api.reviews.get/upsert` calls replaced with `api.reviews.get/upsert`.

- [ ] **Step 1: Find all callsites**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
```

Use Grep (NOT bash grep) to find:

```text
pattern: window\.api\.reviews
path: src/
output_mode: files_with_matches
```

Expected output: typically `src/pages/<ReviewPage>.tsx` or similar.

- [ ] **Step 2: For each callsite, replace with adapter-wrapped api call**

For each file found:

```typescript
// BEFORE
const review = await window.api.reviews.get(date)
await window.api.reviews.upsert({ date, mood, content })

// AFTER
import { api } from '@/api'
import { dtoToLegacyReview, legacyInputToReviewDTO } from '@/api/adapter'

const dto = await api.reviews.get(date)
const review = dto ? dtoToLegacyReview(dto) : null
await api.reviews.upsert(legacyInputToReviewDTO({ date, mood, content }))
```

If the callsite uses the legacy `DailyReview` type as a local variable, keep it — the adapter returns snake_case.

- [ ] **Step 3: Verify typecheck**

```bash
npm run typecheck
```

Expected: passes.

- [ ] **Step 4: Commit**

```bash
git add src/
git commit -m "refactor(reviews): switch UI calls to HTTP api"
```

---

### Task 11: Data migration script (ideas + milestones + reviews)

**Files:**
- Create: `server/scripts/migrate-2a-from-sqlite.ts`

**Interfaces:**
- Produces: a runnable script that copies ideas/milestones/daily_reviews rows from SQLite into Postgres, preserving IDs and resetting sequences.

- [ ] **Step 1: Create `server/scripts/migrate-2a-from-sqlite.ts`**

```typescript
import 'dotenv/config'
import Database from 'better-sqlite3'
import { prisma } from '../src/lib/prisma'

const SQLITE_PATH = process.argv[2] ?? 'C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite'

interface SqlIdea {
  id: number; content: string; color: string; created_at: string; updated_at: string
}
interface SqlMilestone {
  id: number; goal_id: number; title: string; due_date: string | null
  completed: number; sort_order: number; created_at: string
}
interface SqlReview {
  date: string; mood: number | null; content: string | null; updated_at: string
}

async function migrateIdeas(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM ideas').all() as SqlIdea[]
  if (rows.length === 0) { console.log('ideas: 0 rows'); return }
  const existing = await prisma.idea.count()
  if (existing > 0) { console.error(`ideas 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.idea.create({
      data: {
        id: r.id, content: r.content, color: r.color,
        createdAt: r.created_at, updatedAt: r.updated_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('ideas', 'id'), ${maxId})`
  console.log(`ideas: 导入 ${rows.length} 条, max id=${maxId}`)
}

async function migrateMilestones(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM milestones').all() as SqlMilestone[]
  if (rows.length === 0) { console.log('milestones: 0 rows'); return }
  const existing = await prisma.milestone.count()
  if (existing > 0) { console.error(`milestones 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.milestone.create({
      data: {
        id: r.id, goalId: r.goal_id, title: r.title, dueDate: r.due_date,
        completed: r.completed, sortOrder: r.sort_order, createdAt: r.created_at
      }
    }))
  )
  const maxId = rows.reduce((m, r) => Math.max(m, r.id), 0)
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('milestones', 'id'), ${maxId})`
  console.log(`milestones: 导入 ${rows.length} 条, max id=${maxId}`)
}

async function migrateReviews(sqlite: Database.Database) {
  const rows = sqlite.prepare('SELECT * FROM daily_reviews').all() as SqlReview[]
  if (rows.length === 0) { console.log('daily_reviews: 0 rows'); return }
  const existing = await prisma.dailyReview.count()
  if (existing > 0) { console.error(`daily_reviews 已有 ${existing} 条,跳过`); return }
  await prisma.$transaction(
    rows.map((r) => prisma.dailyReview.create({
      data: { date: r.date, mood: r.mood, content: r.content, updatedAt: r.updated_at }
    }))
  )
  console.log(`daily_reviews: 导入 ${rows.length} 条`)
}

async function main() {
  const sqlite = new Database(SQLITE_PATH, { readonly: true })
  try {
    await migrateIdeas(sqlite)
    await migrateMilestones(sqlite)
    await migrateReviews(sqlite)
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
npx tsx scripts/migrate-2a-from-sqlite.ts
```

Expected: prints non-zero counts for each table that had data in SQLite.

- [ ] **Step 3: Verify in DB**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "
SELECT 'ideas' AS t, COUNT(*) FROM ideas
UNION ALL SELECT 'milestones', COUNT(*) FROM milestones
UNION ALL SELECT 'daily_reviews', COUNT(*) FROM daily_reviews;
"
```

Expected: counts match what the script reported.

- [ ] **Step 4: Commit**

```bash
git add server/scripts/migrate-2a-from-sqlite.ts
git commit -m "feat(server): one-shot migration for ideas/milestones/reviews"
```

---

### Task 12: End-to-end verification

**Files:** none.

- [ ] **Step 1: Backend running**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
cd server && npm run dev
```

- [ ] **Step 2: Electron running**

```bash
cd "D:/projects/TodayFocuse"
export PATH="/d/tools/NodeJS:$PATH"
npm run dev
```

- [ ] **Step 3: Verify Ideas page**

Navigate to "想法" page. Pre-existing ideas from SQLite (migrated in Task 11) should appear. Create a new idea → it shows up. Edit one → change persists. Delete one → disappears. Restart Electron → all changes persist.

- [ ] **Step 4: Verify Milestones (under a goal)**

Navigate to a goal's detail. Existing milestones appear. Add a new milestone → shows up. Tick/untick completion → checkbox toggles. Delete one → disappears. Restart → persists.

- [ ] **Step 5: Verify Daily Review**

Navigate to the review page (today's date). Pre-existing review (if any) loads. Save a review → next load shows the same content. Patch only mood → content stays the same (COALESCE works).

- [ ] **Step 6: Verify DB state**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c 'SELECT id, content FROM ideas ORDER BY id DESC LIMIT 5;'
```

Expected: shows ideas created/edited through UI.

- [ ] **Step 7: Commit any fixes**

If any fixes were needed during verification, commit them now.

---

## Self-Review Summary

**Spec coverage:**
- ✅ Three domains (ideas, milestones, daily reviews) migrated to HTTP — Tasks 3/4/5
- ✅ Shared Zod schemas — Task 2
- ✅ Prisma schema with FK cascade for milestones — Task 1
- ✅ Client APIs + barrel — Task 6
- ✅ Snake_case legacy adapters (UI components unchanged) — Task 7
- ✅ Store migrations (ideaStore, goalStore.milestones, review callsites) — Tasks 8/9/10
- ✅ Data preservation (SQLite → Postgres) — Task 11
- ✅ End-to-end verification — Task 12

**Out of scope (deferred to Phase 2B/2C):**
- tasks (Phase 2B) — parent_increment +N logic, repeating, daily focus
- pomodoro (Phase 2C) — task.actual_pomodoros cross-domain write
- stats (Phase 2C) — read-only aggregations

**Ordering constraint:** Phase 2B depends on milestones being available (tasks reference milestone_id) and goals being available (parent_increment writes to goals). This plan completes both preconditions.
