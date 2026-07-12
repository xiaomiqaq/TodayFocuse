# Phase A: Schema 双侧改造 + 回退已切 HTTP 的模块

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 local-first 同步打底:本地 sqlite 与远端 Postgres 都加上 `uid` + `deleted_at` 字段、新建 `sync_state` 表;同时把已切到 HTTP 的全部 store 改回走 IPC,保证数据路径统一,后续 Phase B/C 才能在此基础上跑同步。

**Architecture:** sqlite schema (`electron/main/db/schema.ts`) 与 Prisma schema (`server/prisma/schema.prisma`) 同步加字段。本地侧靠 `runMigrations()` 里新增的 ALTER ADD COLUMN 函数兼容老库,Prisma 侧走 `prisma migrate dev`。IPC handler 改造仅涉及 `goals/tasks/milestones/ideas` 四张有 remove 操作的表(软删 + list 过滤);`pomodoro_sessions/daily_reviews/daily_focus/task_completions` 只加列不改行为(Phase A 不引入额外复杂度)。回退 HTTP 时直接复用既有 IPC 实现,删掉 renderer 的 `src/api/*` 适配层。

**Tech Stack:** better-sqlite3 (sqlite migrations),Prisma 5 + PostgreSQL 16 (server schema),TypeScript 5,Fastify (server 维持不变),Electron IPC (renderer 重新走 `window.api`)。

## Global Constraints

- Node.js 20+ via `/d/tools/NodeJS`; always `export PATH="/d/tools/NodeJS:$PATH"` before any npm/node command。
- Postgres 容器映射到 **15432** 端口(本机 5432 被占),`DATABASE_URL` 用 `postgresql://todayfocuse:todayfocuse@localhost:15432/todayfocuse`。
- 唯一验证门是 `npm run typecheck`(无测试框架)。每个 Task 完成后必须跑一次并确认通过。
- `src/shared/types.ts` 是 main/preload/renderer 三方的契约,改字段要保证 typecheck 跨进程通过。
- 服务端 HTTP routes/services **不动**——Phase B 的同步层会复用它们。
- `uid` 默认值用 `lower(hex(randomblob(4)))` 生成 8 字符 hex(sqlite)/ `uuid()` (Postgres);已有数据 ALTER 时自动回填。
- `window.api.system.notify` 与 `window.api.system.pomodoroComplete` 一直在 IPC,本 phase 不动。
- spec(`docs/superpowers/specs/2026-07-09-local-first-sync-design.md`)的 Phase A 范围里只点了 pomodoro/stats/calendar 三个模块,但实际 git 历史显示 **所有** store 都已迁到 HTTP(`843be40/edfdda4/8bef2c3` 及更早的 goals/tasks/ideas commits)。本计划按"数据路径必须统一"的 spec 意图,**回退所有 store**,而非只回退三个。

---

### Task 1: sqlite schema 加 uid/deleted_at + sync_state 表

**Files:**
- Modify: `electron/main/db/schema.ts`

**Interfaces:**
- Produces: 业务表 `goals/tasks/milestones/ideas/pomodoro_sessions/daily_reviews/daily_focus/task_completions` 各加 `uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))` + `deleted_at TEXT`。新表 `sync_state(key TEXT PRIMARY KEY, value TEXT NOT NULL)`。
- Note: fresh install 走 CREATE TABLE 路径,带上新字段;已有库走 Task 2 的 ALTER 路径。

- [ ] **Step 1: 在 `electron/main/db/schema.ts` 的 SCHEMA_SQL 里给每张业务表 CREATE 语句追加两列**

逐张表追加(插在 `created_at`/`updated_at` 之后,或对没有这俩字段的表插在末尾):

```sql
-- goals: 在 updated_at TEXT NOT NULL 之后追加
goals:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- tasks: 在 updated_at TEXT NOT NULL 之后追加
tasks:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- milestones: 在 created_at TEXT NOT NULL 之后追加(此表没有 updated_at)
milestones:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- ideas: 在 updated_at TEXT NOT NULL 之后追加
ideas:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- pomodoro_sessions: 在 cancelled INTEGER DEFAULT 0 之后追加
pomodoro_sessions:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- daily_reviews: 在 updated_at TEXT NOT NULL 之后追加
daily_reviews:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- daily_focus: 在 set_at TEXT NOT NULL 之后追加
daily_focus:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT,

-- task_completions: 在 created_at TEXT NOT NULL 之后追加
task_completions:
  uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)))),
  deleted_at TEXT
```

注意:`daily_reviews` 与 `daily_focus` 用 `date` 做 PRIMARY KEY,加 `uid` 列后表结构仍是 date 主键,uid 只是辅助同步标识。

- [ ] **Step 2: 在 SCHEMA_SQL 末尾(最后那个反引号之前)追加 sync_state 表**

```sql
CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

- [ ] **Step 3: 在所有业务表 CREATE 之后,为加过 uid/deleted_at 的表建索引**

紧接 sync_state 之前追加:

```sql
CREATE INDEX IF NOT EXISTS idx_goals_deleted ON goals(deleted_at);
CREATE INDEX IF NOT EXISTS idx_tasks_deleted ON tasks(deleted_at);
CREATE INDEX IF NOT EXISTS idx_milestones_deleted ON milestones(deleted_at);
CREATE INDEX IF NOT EXISTS idx_ideas_deleted ON ideas(deleted_at);
CREATE INDEX IF NOT EXISTS idx_pomodoro_deleted ON pomodoro_sessions(deleted_at);
CREATE INDEX IF NOT EXISTS idx_reviews_deleted ON daily_reviews(deleted_at);
CREATE INDEX IF NOT EXISTS idx_daily_focus_deleted ON daily_focus(deleted_at);
CREATE INDEX IF NOT EXISTS idx_completions_deleted ON task_completions(deleted_at);
```

- [ ] **Step 4: 跑 typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:通过(schema.ts 是纯字符串,TS 校验只看 export 类型)。

- [ ] **Step 5: Commit**

```bash
git add electron/main/db/schema.ts
git commit -m "feat(db): add uid/deleted_at to sqlite schema + sync_state table

Phase A of local-first sync. Fresh installs get the new columns via
CREATE TABLE; existing dbs are migrated in the next commit."
```

---

### Task 2: sqlite migration for existing DBs

**Files:**
- Modify: `electron/main/db/index.ts`

**Interfaces:**
- Produces: `migrateSyncColumns(db)` 函数,对每张业务表检测 `uid` / `deleted_at` 是否缺失,缺则 `ALTER TABLE ADD COLUMN`。在 `runMigrations()` 末尾调用。

- [ ] **Step 1: 在 `electron/main/db/index.ts` 的 `runMigrations` 函数末尾追加调用**

```ts
function runMigrations(db: Database.Database): void {
  migrateGoalsLevelV3(db)
  migrateTasksGoalWeight(db)
  migrateTasksRepeat(db)
  migrateGoalsParent(db)
  migrateGoalsQuantity(db)
  migrateGoalsLevelV4(db)
  migrateTasksParentIncrement(db)
  migrateDailyFocus(db)
  migrateSyncColumns(db)  // 新增
}
```

- [ ] **Step 2: 在文件末尾追加 `migrateSyncColumns` 实现**

```ts
// Phase A local-first sync: 给每张业务表追加 uid + deleted_at(已存在则跳过)
function migrateSyncColumns(db: Database.Database): void {
  const tables = [
    'goals', 'tasks', 'milestones', 'ideas',
    'pomodoro_sessions', 'daily_reviews', 'daily_focus', 'task_completions'
  ]
  for (const t of tables) {
    const cols = tableColumns(db, t)
    if (cols.length === 0) continue // 表不存在,由 SCHEMA_SQL 创建
    if (!cols.some((c) => c.name === 'uid')) {
      db.exec(`ALTER TABLE ${t} ADD COLUMN uid TEXT NOT NULL DEFAULT (lower(hex(randomblob(4))))`)
    }
    if (!cols.some((c) => c.name === 'deleted_at')) {
      db.exec(`ALTER TABLE ${t} ADD COLUMN deleted_at TEXT`)
    }
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${t}_deleted ON ${t}(deleted_at)`)
  }
}
```

- [ ] **Step 3: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:通过。

- [ ] **Step 4: 启动 dev,确认旧 db 完成迁移**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run dev
```

应用启动后,用 sqlite3 打开 `C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite`(或 DBeaver),执行:

```sql
SELECT name FROM pragma_table_info('goals') WHERE name IN ('uid','deleted_at');
-- 预期返回两行
SELECT COUNT(*) FROM goals WHERE uid IS NULL OR uid = '';
-- 预期 0(已有行已回填)
SELECT COUNT(*) FROM sync_state;
-- 预期 0(空表)
```

无 sqlite3 客户端的话跳过这步,Task 10 末尾会做端到端验证。退出 dev(`Ctrl+C` 或 `cmd.exe //c "taskkill /F /IM electron.exe /T"`)。

- [ ] **Step 5: Commit**

```bash
git add electron/main/db/index.ts
git commit -m "feat(db): migrate existing sqlite dbs with uid/deleted_at

Idempotent: detects missing columns via PRAGMA table_info and ALTERs
only when needed. Fresh installs short-circuit because SCHEMA_SQL
already has the columns."
```

---

### Task 3: shared types 加 uid + deleted_at 字段

**Files:**
- Modify: `src/shared/types.ts`

**Interfaces:**
- Produces: `Goal/Task/Milestone/Idea/PomodoroSession/DailyReview` 接口都加上 `uid: string` 与 `deleted_at: string | null`。`Api` 接口本身不变(返回类型变了,preload 自然继承)。

- [ ] **Step 1: 给业务接口加字段**

`Goal` 接口加:
```ts
  uid: string
  deleted_at: string | null
```

`Task` 接口加(在 `updated_at: string` 之后,运行时关联字段之前):
```ts
  uid: string
  deleted_at: string | null
```

`Milestone` 接口加(在 `created_at: string` 之后):
```ts
  uid: string
  deleted_at: string | null
```

`PomodoroSession` 接口加(在 `cancelled: boolean` 之后):
```ts
  uid: string
  deleted_at: string | null
```

`DailyReview` 接口加(在 `updated_at: string` 之后):
```ts
  uid: string
  deleted_at: string | null
```

`Idea` 接口加(在 `updated_at: string` 之后):
```ts
  uid: string
  deleted_at: string | null
```

- [ ] **Step 2: 修复 `Api.milestones.create` 签名**

`milestones.create` 当前用 `Omit<Milestone, 'id' | 'created_at' | 'completed' | 'sort_order'>`,加上 `uid` / `deleted_at` 字段后这个 Omit 仍会把它们当成 required 输入。把 Omit 列表扩充:

```ts
  milestones: {
    list(goalId: number): Promise<Milestone[]>
    create(input: Omit<Milestone, 'id' | 'created_at' | 'completed' | 'sort_order' | 'uid' | 'deleted_at'> & { completed?: boolean; sort_order?: number }): Promise<Milestone>
    update(id: number, patch: Partial<Milestone>): Promise<Milestone>
    remove(id: number): Promise<void>
  }
```

`goals.create` / `tasks.create` / `ideas.create` 用的是独立 Input 类型(`GoalInput`/`TaskInput`/`IdeaInput`),不含 uid/deleted_at,**不用改**。

`tasks.update` / `ideas.update` 用 `Partial<...>`,uid/deleted_at 自动变成可选,**不用改**。

- [ ] **Step 3: typecheck(可能局部失败,正常)**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck:node
```

预期:`typecheck:node` 通过(不校验 SQL 返回结构)。`typecheck:web` 可能因 stores 仍在用 adapter 而失败——Task 7-9 删 adapter 后会彻底解决。本步只确认 `typecheck:node` 不出错。

- [ ] **Step 4: Commit**

```bash
git add src/shared/types.ts
git commit -m "feat(types): add uid + deleted_at to domain interfaces + fix milestones.create Omit"
```

---

### Task 4: IPC handler 软删 + list 过滤

**Files:**
- Modify: `electron/main/ipc/goals.ts`
- Modify: `electron/main/ipc/tasks.ts`
- Modify: `electron/main/ipc/milestones.ts`
- Modify: `electron/main/ipc/ideas.ts`

**Interfaces:**
- Consumes: Task 1/2/3 后,业务表已有 `deleted_at` 列;types 已声明 `deleted_at`。
- Produces: `goals:list/tasks:list/milestones:list/ideas:list` 过滤掉软删行;`goals:remove/tasks:remove/milestones:remove/ideas:remove` 改成 `UPDATE ... SET deleted_at = ?, updated_at = ?`。

- [ ] **Step 1: goals.ts — list 过滤 + remove 软删**

在 `registerGoalsIpc` 里:

`goals:list` 的 SQL:
```ts
const rows = db.prepare('SELECT * FROM goals WHERE deleted_at IS NULL ORDER BY status ASC, end_date ASC').all() as RawGoal[]
```

`goals:remove` 改成:
```ts
ipcMain.handle('goals:remove', (_e, id: number) => {
  const db = getDb()
  const now = new Date().toISOString()
  // 子目标的 parent_id 仍然要先置 NULL(原行为)
  db.prepare('UPDATE goals SET parent_id = NULL WHERE parent_id = ?').run(id)
  db.prepare('UPDATE goals SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
})
```

- [ ] **Step 2: tasks.ts — list 过滤 + remove 软删**

`tasks:list` 在 `where` 数组里追加:
```ts
where.push('t.deleted_at IS NULL')
```
(放在 `"t.status != 'cancelled'"` 之后)

`tasks:remove` 改成:
```ts
ipcMain.handle('tasks:remove', (_e, id: number) => {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
})
```

- [ ] **Step 3: milestones.ts — list 过滤 + remove 软删**

`milestones:list`:
```ts
return db.prepare('SELECT * FROM milestones WHERE goal_id = ? AND deleted_at IS NULL ORDER BY sort_order, id')
  .all(goalId) as Milestone[]
```

`milestones:remove`:
```ts
ipcMain.handle('milestones:remove', (_e, id: number) => {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare('UPDATE milestones SET deleted_at = ? WHERE id = ?').run(now, id)
})
```

注:milestones 没有 updated_at 列,只更新 deleted_at。

- [ ] **Step 4: ideas.ts — list 过滤 + remove 软删**

`ideas:list`:
```ts
return db.prepare('SELECT * FROM ideas WHERE deleted_at IS NULL ORDER BY created_at DESC').all() as Idea[]
```

`ideas:remove`:
```ts
ipcMain.handle('ideas:remove', (_e, id: number) => {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare('UPDATE ideas SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
})
```

- [ ] **Step 5: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:通过。

- [ ] **Step 6: Commit**

```bash
git add electron/main/ipc/goals.ts electron/main/ipc/tasks.ts electron/main/ipc/milestones.ts electron/main/ipc/ideas.ts
git commit -m "refactor(ipc): soft-delete goals/tasks/milestones/ideas

list queries now filter deleted_at IS NULL; remove handlers flip
deleted_at instead of DELETE. pomodoro/reviews/completions untouched
in Phase A - they have no remove path."
```

---

### Task 5: Prisma schema 加 uid/deleted_at + SyncState 模型

**Files:**
- Modify: `server/prisma/schema.prisma`

**Interfaces:**
- Produces: 每个业务 model 加 `uid` + `deletedAt` 字段(均带 `@map` snake_case)、`@@unique([uid])`、`@@index([deletedAt])`。新 model `SyncState(key, value)`。

- [ ] **Step 1: 改 `Goal` model**

在 `updatedAt` 之后追加:
```prisma
  uid       String   @default(uuid()) @map("uid")
  deletedAt String?  @map("deleted_at")
```

在 model 末尾的 `@@index([parentId])` 之后、`@@map("goals")` 之前追加:
```prisma
  @@unique([uid])
  @@index([deletedAt])
  @@index([updatedAt])
```

- [ ] **Step 2: 同样改造其它业务 model**

对 `Idea / Milestone / DailyReview / Task / TaskCompletion / DailyFocus / PomodoroSession` 重复 Step 1 模式:

每个 model 加:
```prisma
  uid       String   @default(uuid()) @map("uid")
  deletedAt String?  @map("deleted_at")
```

并加索引:
```prisma
  @@unique([uid])
  @@index([deletedAt])
```

`Task` 额外加 `@@index([updatedAt])`(给 Phase B 的 Pull 查询用)。

注意 `DailyReview` 与 `DailyFocus` 已有 `@id` 字段(date),新增 `uid` 仅作同步标识,不能当主键。

- [ ] **Step 3: 在 schema.prisma 末尾追加 SyncState model**

```prisma
model SyncState {
  key   String @id
  value String

  @@map("sync_state")
}
```

- [ ] **Step 4: typecheck(server)**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npm run typecheck
```

预期:Prisma 生成 client 在 `npm install` 时已跑过;schema 改后 typecheck 可能因为 client 未重新生成而报错。如果是,先跑 `npx prisma generate`。

- [ ] **Step 5: Commit(还没生成 migration,先提交 schema)**

```bash
git add server/prisma/schema.prisma
git commit -m "feat(prisma): add uid/deleted_at + SyncState model

Phase A server-side schema prep. Migration generated next."
```

---

### Task 6: Prisma migration 生成并应用

**Files:**
- Generated: `server/prisma/migrations/<timestamp>_add_sync_fields/`

**Interfaces:**
- Produces: 一个新 migration,包含所有业务表的 `uid` / `deleted_at` 列、唯一索引、删除索引,以及 `sync_state` 表。

- [ ] **Step 1: 启动 Postgres(如未运行)**

```bash
cd "D:/projects/TodayFocuse"
docker compose up -d postgres
```

确认:
```bash
docker compose ps postgres
```
状态为 `healthy`。

- [ ] **Step 2: 生成并应用 migration**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npx prisma migrate dev --name add_sync_fields
```

输出应包含:`✔ Generated Prisma Client`、`✔ Applied migration`。

- [ ] **Step 3: 验证字段就位**

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "\d goals"
```

应看到 `uid | text` + `deleted_at | text` 两列,以及 `goals_uid_key` unique 索引。

```bash
docker compose exec postgres psql -U todayfocuse -d todayfocuse -c "\dt sync_state"
```

应看到 `sync_state` 表。

- [ ] **Step 4: 跑 server 验证启动无报错**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse/server"
npm run dev &
sleep 5
curl -s http://localhost:3000/api/v1/health
# 预期 {"status":"ok",...}
kill %1 2>/dev/null
```

- [ ] **Step 5: Commit(Prisma 已自动把 migration 目录加到 git)**

```bash
git add server/prisma/migrations
git commit -m "feat(prisma): migration add_sync_fields"
```

---

### Task 7: 回退 goalStore + ideaStore 到 window.api

**Files:**
- Modify: `src/stores/goalStore.ts`
- Modify: `src/stores/ideaStore.ts`

**Interfaces:**
- Consumes: `window.api` 上的 `goals/milestones/ideas` 通道(已在 `electron/preload/index.ts` 暴露),返回 legacy snake_case 类型(`Goal/Milestone/Idea`),不再需要 `dtoToLegacy*` 转换。

- [ ] **Step 1: 重写 `src/stores/goalStore.ts`**

把整个文件替换为:

```ts
import { create } from 'zustand'
import type { Goal, GoalInput, Milestone } from '@/lib/types'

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
    const goals = await window.api.goals.list()
    set({ goals, loading: false })
  },

  add: async (input) => {
    const goal = await window.api.goals.create(input)
    set((s) => ({ goals: [goal, ...s.goals] }))
    return goal
  },

  update: async (id, patch) => {
    const updated = await window.api.goals.update(id, patch)
    set((s) => ({ goals: s.goals.map((g) => (g.id === id ? updated : g)) }))
  },

  remove: async (id) => {
    await window.api.goals.remove(id)
    set((s) => ({ goals: s.goals.filter((g) => g.id !== id) }))
  },

  loadMilestones: async (goalId) => {
    const list = await window.api.milestones.list(goalId)
    set((s) => ({ milestones: { ...s.milestones, [goalId]: list } }))
  },

  addMilestone: async (goalId, title, dueDate) => {
    const m = await window.api.milestones.create({
      goal_id: goalId,
      title,
      due_date: dueDate ?? null
    })
    set((s) => ({
      milestones: { ...s.milestones, [goalId]: [...(s.milestones[goalId] ?? []), m] }
    }))
  },

  toggleMilestone: async (m) => {
    const updated = await window.api.milestones.update(m.id, { completed: !m.completed })
    set((s) => ({
      milestones: {
        ...s.milestones,
        [m.goal_id]: (s.milestones[m.goal_id] ?? []).map((x) => (x.id === m.id ? updated : x))
      }
    }))
  },

  removeMilestone: async (id) => {
    await window.api.milestones.remove(id)
    set((s) => {
      const next = { ...s.milestones }
      for (const k of Object.keys(next)) {
        next[Number(k)] = next[Number(k)].filter((x) => x.id !== id)
      }
      return { milestones: next }
    })
  },

  getById: (id) => (id == null ? undefined : get().goals.find((g) => g.id === id))
}))
```

注意:删掉了 `import { api } from '@/api'` 和 adapter 导入。

- [ ] **Step 2: 重写 `src/stores/ideaStore.ts`**

```ts
import { create } from 'zustand'
import type { Idea, IdeaInput } from '@/lib/types'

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
    const ideas = await window.api.ideas.list()
    set({ ideas, loading: false })
  },

  add: async (input) => {
    const idea = await window.api.ideas.create(input)
    set((s) => ({ ideas: [idea, ...s.ideas] }))
    return idea
  },

  update: async (id, patch) => {
    const updated = await window.api.ideas.update(id, patch)
    set((s) => ({ ideas: s.ideas.map((i) => (i.id === id ? updated : i)) }))
  },

  remove: async (id) => {
    await window.api.ideas.remove(id)
    set((s) => ({ ideas: s.ideas.filter((i) => i.id !== id) }))
  },

  getById: (id) => (id == null ? undefined : get().ideas.find((i) => i.id === id))
}))
```

- [ ] **Step 3: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:可能仍有错误(因为 `@/api/adapter` 还在被 taskStore/pomodoroStore 引用),但 goalStore/ideaStore 本身应无错。完整通过要等 Task 8/9 完成。

- [ ] **Step 4: Commit**

```bash
git add src/stores/goalStore.ts src/stores/ideaStore.ts
git commit -m "refactor(stores): goal/idea stores back to window.api

Removes HTTP client + DTO adapter; legacy types come straight from IPC.
Path is now uniform for Phase A."
```

---

### Task 8: 回退 taskStore 到 window.api

**Files:**
- Modify: `src/stores/taskStore.ts`

**Interfaces:**
- Consumes: `window.api.tasks.*` 通道,返回 legacy `Task`(snake_case)。

- [ ] **Step 1: 重写 `src/stores/taskStore.ts`**

```ts
import { create } from 'zustand'
import type { Task, TaskInput } from '@/lib/types'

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
    const items = await window.api.tasks.list({ scheduled_date: today })
    set({ today: items, loading: false })
    try {
      const focus = await window.api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.task_id, focusIsManual: focus.is_manual })
    } catch {
      set({ focusTaskId: null, focusIsManual: false })
    }
  },

  loadByGoal: async (goalId) => {
    const items = await window.api.tasks.list({ goal_id: goalId })
    set((s) => ({ byGoal: { ...s.byGoal, [goalId]: items } }))
  },

  addTask: async (input) => {
    const task = await window.api.tasks.create(input)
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
    const updated = await window.api.tasks.update(id, patch)
    set((s) => ({ today: s.today.map((t) => (t.id === id ? updated : t)) }))
    if (updated.goal_id && get().byGoal[updated.goal_id]) {
      await get().loadByGoal(updated.goal_id)
    }
    await get().refreshFocus()
  },

  removeTask: async (id) => {
    await window.api.tasks.remove(id)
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
      const { completed } = await window.api.tasks.toggleCompletion(task.id, today)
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
    await window.api.tasks.reorder(ids)
  },

  setFocusTask: async (taskId) => {
    const today = todayStr()
    await window.api.tasks.setDailyFocus({ date: today, task_id: taskId })
    set({ focusTaskId: taskId, focusIsManual: true })
  },

  refreshFocus: async () => {
    const today = todayStr()
    try {
      const focus = await window.api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.task_id, focusIsManual: focus.is_manual })
    } catch {
      /* ignore */
    }
  }
}))
```

注意:`ensureDailyFocus` 返回 `{ task_id, is_manual }`(snake_case),与 server DTO `{ taskId, isManual }` 不同。

- [ ] **Step 2: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:`taskStore` 通过,但 `CalendarPage` 仍引用 `api.tasks` + adapter,可能整体不通过。继续 Task 9。

- [ ] **Step 3: Commit**

```bash
git add src/stores/taskStore.ts
git commit -m "refactor(stores): taskStore back to window.api"
```

---

### Task 9: 回退 pomodoroStore + CalendarPage + StatsPage 到 window.api

**Files:**
- Modify: `src/stores/pomodoroStore.ts`
- Modify: `src/pages/CalendarPage.tsx`
- Modify: `src/pages/StatsPage.tsx`

**Interfaces:**
- Consumes: `window.api.pomodoro.save`, `window.api.tasks.list`, `window.api.stats.range`。

- [ ] **Step 1: 改 `src/stores/pomodoroStore.ts` 的 `tick` 内 `api.pomodoro.save` 调用**

找到 `tick` 函数里的这段(约 123-130 行):
```ts
      api.pomodoro.save({
        taskId,
        goalId,
        durationMinutes: mins,
        type: mode,
        completedAt: completedAt,
        cancelled: false
      }).catch((e) => console.error('pomodoro save failed:', e))
```

替换为:
```ts
      window.api.pomodoro.save({
        task_id: taskId,
        goal_id: goalId,
        duration_minutes: mins,
        type: mode,
        completed_at: completedAt,
        cancelled: false
      }).catch((e) => console.error('pomodoro save failed:', e))
```

并把文件顶部的 `import { api } from '@/api'` 删掉。

- [ ] **Step 2: 改 `src/pages/CalendarPage.tsx`**

文件顶部 import 删掉:
```ts
import { api } from '@/api'
import { dtoToLegacyTask } from '@/api/adapter'
```

`loadMonth` 函数改为:
```ts
  const loadMonth = useCallback(async () => {
    const items = await window.api.tasks.list({})
    setAllTasks(items)
  }, [])
```

(删除 `dtos.map(dtoToLegacyTask)` 转换,因为 IPC 直接返回 legacy Task。)

- [ ] **Step 3: 改 `src/pages/StatsPage.tsx`**

文件顶部 import 删掉:
```ts
import { api } from '@/api'
```

`useEffect` 里改:
```ts
    window.api.stats.range(from, to).then(setStats)
```

注意:`window.api.stats.range` 返回的 shape 跟 `setStats` 的 state 类型一致(focusMinutes/pomodoroCount/...),不需要 adapter。

- [ ] **Step 4: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:仍可能报错,因为 `src/api/*` 还存在但已无人引用,且 `@/api` 在某些地方可能仍被 import。先继续 Task 10 删除 `src/api/*` 后再 typecheck。

- [ ] **Step 5: Commit**

```bash
git add src/stores/pomodoroStore.ts src/pages/CalendarPage.tsx src/pages/StatsPage.tsx
git commit -m "refactor(ui): pomodoro/calendar/stats back to window.api

Final rollback: all renderer modules now route through IPC. HTTP
client (src/api/*) becomes dead code, removed next."
```

---

### Task 10: 删除 src/api/* + SettingsPage 简化 + 最终验证

**Files:**
- Delete: `src/api/adapter.ts`
- Delete: `src/api/client.ts`
- Delete: `src/api/config.ts`
- Delete: `src/api/goals.ts`
- Delete: `src/api/ideas.ts`
- Delete: `src/api/index.ts`
- Delete: `src/api/milestones.ts`
- Delete: `src/api/pomodoro.ts`
- Delete: `src/api/reviews.ts`
- Delete: `src/api/stats.ts`
- Delete: `src/api/tasks.ts`
- Delete: `src/api/types.ts`
- Modify: `src/pages/SettingsPage.tsx`(保留 base/token 输入,但保存改为本地存 + 提示已切回 IPC)

**Interfaces:**
- Produces: renderer 不再持有 HTTP 客户端;Settings 页保留 base/token 输入框(localStorage 持久化),为 Phase C 的 sync worker 配置做铺垫,但当前 phase 不发起任何 HTTP 请求。

- [ ] **Step 1: 删除 src/api 目录**

```bash
cd "D:/projects/TodayFocuse"
git rm -r src/api
```

- [ ] **Step 2: 重写 `src/pages/SettingsPage.tsx`**

Settings 页在 Phase A 里**保留** base/token 输入(localStorage 持久化),供 Phase C 的 sync worker 读取。但删除"测试连接"按钮——本 phase 不再发起 HTTP 请求,直接保存即可。

```tsx
import { useState } from 'react'
import { Check } from 'lucide-react'

const API_BASE_KEY = 'tf_api_base'
const API_TOKEN_KEY = 'tf_api_token'

export function SettingsPage() {
  const [base, setBase] = useState(() =>
    localStorage.getItem(API_BASE_KEY) ?? 'http://localhost:3000')
  const [token, setToken] = useState(() => localStorage.getItem(API_TOKEN_KEY) ?? '')
  const [saved, setSaved] = useState(false)

  const save = () => {
    localStorage.setItem(API_BASE_KEY, base.replace(/\/$/, ''))
    localStorage.setItem(API_TOKEN_KEY, token)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4">
        <div className="text-xs text-muted mb-1">设置</div>
        <h1 className="text-3xl font-bold tracking-tight">同步配置</h1>
      </div>
      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="card p-5 max-w-xl space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-muted">同步服务端地址</span>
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
            <button className="btn-primary" onClick={save}>保存</button>
            {saved && (
              <span className="text-xs text-success flex items-center gap-1">
                <Check size={12} /> 已保存
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted">
            Phase A:数据已全部走本地 IPC。这两项配置将在 Phase C 的同步 worker 中读取并发起 HTTP 请求。
          </p>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: 全量 typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run typecheck
```

预期:**通过**。如果报 `Cannot find module '@/api/...'` 之类错误,说明某处还有遗漏 import,grep 全部清掉:

```bash
cd "D:/projects/TodayFocuse"
# 用 Grep 工具搜索 `from '@/api'` 与 `from '@/api/`
```

逐一删掉残留 import。

- [ ] **Step 4: 端到端冒烟(本地 + 远端都跑一次)**

启动 dev:
```bash
export PATH="/d/tools/NodeJS:$PATH"
cd "D:/projects/TodayFocuse"
npm run dev
```

逐项验证:

| 操作 | 预期 |
|---|---|
| 应用启动 | 无报错;main 进程日志显示迁移成功 |
| 创建一个 goal | `goals` 表新行 `uid` 非空,`deleted_at` NULL |
| 删除该 goal | `SELECT * FROM goals WHERE deleted_at IS NOT NULL` 返回该行 |
| 创建一个 task + 完成 | `tasks` 表 + `task_completions` 表都有 `uid` |
| 番茄钟走一轮 | `pomodoro_sessions` 新行有 `uid` |
| 日历页 | 能渲染本月任务(说明 `window.api.tasks.list` 通) |
| 统计页 | 能显示专注时长(说明 `window.api.stats.range` 通) |
| 设置页 | 能保存 base/token 到 localStorage,无 HTTP 请求 |

用 sqlite 工具读 `C:/Users/赵鹏磊/AppData/Roaming/today-focuse/TodayFocuse/db.sqlite`:

```sql
SELECT uid, deleted_at FROM goals LIMIT 1;          -- 应有 8 字符 hex uid
SELECT COUNT(*) FROM sync_state;                    -- 0
SELECT name FROM sqlite_master WHERE type='table';  -- 应包含 sync_state
```

- [ ] **Step 5: Commit**

```bash
git add -u
git commit -m "refactor(renderer): remove HTTP client, simplify Settings

Phase A complete: all data flows through IPC; src/api/* deleted.
Settings page keeps base/token inputs in localStorage for Phase C
sync worker to pick up."
```

---

## Self-Review

**Spec coverage check (Phase A sub-items A1-A5):**
- A1 sqlite schema + sync_state: Task 1 + Task 2 ✓
- A2 Postgres migration: Task 5 + Task 6 ✓
- A3 IPC handler 软删 + create 生成 uid: Task 4(soft-delete + list filter);uid 由 schema default 自动生成,无代码改 ✓
- A4 回退 HTTP 模块: Task 7 + 8 + 9(超出 spec 文本只点名的三个模块,实际覆盖所有 store + 两个 page)✓
- A5 typecheck + 全功能回归: Task 10 ✓

**Placeholder scan:** 无 TBD/TODO;每步都有具体代码或命令。

**Type consistency check:**
- `ensureDailyFocus` 返回类型在 `Api` interface 是 `{ task_id: number | null; is_manual: boolean }` (snake_case),与 taskStore 用法一致 ✓
- `toggleCompletion` 返回 `{ completed: boolean }`,与 taskStore 用法一致 ✓
- `Goal/Task/...` 接口加了 `uid` + `deleted_at` 后,所有引用这些接口的 IPC return 都从 sqlite `SELECT *` 取,自动包含新列 ✓
- Prisma 改后 `prisma migrate dev` 会重新生成 client,server typecheck 自动同步 ✓

**Spec vs reality 偏离说明:**
- spec A4 文本只说回退 pomodoro/stats/calendar,实际全部 store 都已迁过 HTTP,本计划按 spec 的"数据路径统一"意图全量回退。
- spec 没说删除 `src/api/*`,但本计划在 Task 10 删除以避免死代码。Phase B/C 的同步 worker 在 main 进程,会自建 fetch,不依赖 renderer 的 `src/api/`。
- spec 没提 `updated_at` 缺失问题(milestones/pomodoro_sessions/task_completions 等表没这列)。Phase A 仅按 spec 加 uid/deleted_at,不加 updated_at;Phase B 计划时再决定是否补加。

---

## Phase A 完成判定

执行完本计划后,以下 spec 验证清单项应全部可勾:

- [x] `npm run typecheck` 通过
- [x] 应用启动无报错,所有 CRUD 正常
- [x] `SELECT uid, deleted_at FROM goals LIMIT 1` 返回有效 uid,null deleted_at
- [x] 删除一条 goal 后,`SELECT * FROM goals WHERE deleted_at IS NOT NULL` 有记录
- [x] pomodoro/stats/calendar **及 goals/tasks/ideas/milestones** 走 IPC 而非 HTTP(网络断开后仍可用)

**下一阶段:** Phase B(sync API endpoints)→ `docs/superpowers/plans/2026-07-12-local-first-sync-phase-b.md`(待写)。
