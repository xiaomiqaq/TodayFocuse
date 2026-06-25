# 大目标 / 小目标 重构 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将目标的 short/long 二分重构为 big/small（大目标/小目标）严格三层结构,列表页与详情页分页展示。

**Architecture:** Schema 层面修改 `goals.level` 的 CHECK 约束 + 数据迁移 v4;IPC 层面加层级约束校验(禁止大目标直接挂任务,禁止小目标有子目标);UI 层面拆分当前 GoalsPage 为 `GoalsListPage` (大目标网格) + `GoalDetailPage` (按 level 渲染两种布局),用路由参数 `/goals/:id` 替代 store 的 selectedId。

**Tech Stack:** Electron + electron-vite + React 18 + TypeScript + better-sqlite3 + Zustand + Tailwind + react-router-dom v6

## Global Constraints

- **本机 Git Bash 环境**: 任何 npm/node 命令前必须 `export PATH="/d/tools/NodeJS:$PATH"`
- **无测试框架**: 验证用 `npm run typecheck` + 启动 `npm run dev` 手动验证
- **Main 进程改动需重启 Electron**: electron-vite 不会热重载主进程
- **UI 文案语言**: 中文,匹配现有 UI
- **类型契约 load-bearing**: `src/shared/types.ts` 的 `Api` 接口变更必须同步 main/preload/renderer 三处,否则 typecheck 失败
- **Schema 迁移模式**: `PRAGMA table_info` 探测 → `ALTER TABLE ADD COLUMN`(增量)或 `CREATE TABLE _new + INSERT + DROP + RENAME`(CHECK 约束变更)
- **Path alias**: `@/` → `src/`

---

### Task 1: DB Schema + Migration v4

**Files:**
- Modify: `electron/main/db/schema.ts:7` (level CHECK 约束)
- Modify: `electron/main/db/index.ts:48-55` (runMigrations 注册) + 新增 `migrateGoalsLevelV4`

**Interfaces:**
- Produces: 数据库中 `goals.level` ∈ `('big','small')`;历史 `short` → `small`,`long` → `big`

- [ ] **Step 1: 修改 schema.ts 的 level CHECK**

打开 `electron/main/db/schema.ts`,找到 `goals` 表的 `level` 行(第 7 行):

```sql
level TEXT NOT NULL DEFAULT 'long' CHECK(level IN ('short','long')),
```

改为:

```sql
level TEXT NOT NULL DEFAULT 'big' CHECK(level IN ('big','small')),
```

- [ ] **Step 2: 在 db/index.ts 加 migrateGoalsLevelV4 函数**

在 `electron/main/db/index.ts` 找到 `migrateGoalsLevelV3` 函数(约 58-91 行)。

在 `migrateGoalsLevelV3` 函数之后(在 `migrateTasksGoalWeight` 之前)新增函数:

```typescript
// 把 goals.level 收敛到 ('big','small');v3 的 short/long → small/big
function migrateGoalsLevelV4(db: Database.Database): void {
  const cols = tableColumns(db, 'goals')
  if (cols.length === 0) return // 表不存在,schema.sql 创建

  const sql = tableSql(db, 'goals')
  const hasBigSmallCheck = sql.includes("'big'") && sql.includes("'small'")
  if (hasBigSmallCheck && !cols.some((c) => c.name === 'type')) return // 已是最新

  const levelExpr = `CASE level WHEN 'short' THEN 'small' WHEN 'long' THEN 'big' ELSE 'big' END`

  db.exec(`
    CREATE TABLE goals_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      level TEXT NOT NULL DEFAULT 'big' CHECK(level IN ('big','small')),
      parent_id INTEGER,
      parent_weight INTEGER NOT NULL DEFAULT 0,
      target_value INTEGER,
      current_value INTEGER NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed','archived')),
      color TEXT DEFAULT '#6366f1',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO goals_new (id, title, description, level, parent_id, parent_weight, target_value, current_value, start_date, end_date, status, color, created_at, updated_at)
      SELECT id, title, description, ${levelExpr}, parent_id, parent_weight, target_value, current_value, start_date, end_date, status, color, created_at, updated_at
      FROM goals;
    DROP TABLE goals;
    ALTER TABLE goals_new RENAME TO goals;
    CREATE INDEX IF NOT EXISTS idx_goals_level ON goals(level);
    CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
    CREATE INDEX IF NOT EXISTS idx_goals_parent ON goals(parent_id);
  `)
}
```

- [ ] **Step 3: 注册到 runMigrations**

在同一文件 `runMigrations` 函数(约 47-55 行)中,在 `migrateGoalsLevelV3(db)` 之后加一行:

```typescript
function runMigrations(db: Database.Database): void {
  migrateGoalsLevelV3(db)
  migrateGoalsLevelV4(db)  // 新增
  migrateTasksGoalWeight(db)
  migrateTasksRepeat(db)
  migrateGoalsParent(db)
  migrateGoalsQuantity(db)
  migrateTasksParentIncrement(db)
  migrateDailyFocus(db)
}
```

- [ ] **Step 4: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS(无错误输出)

- [ ] **Step 5: 启动验证迁移生效**

```bash
cmd.exe //c "taskkill /F /IM electron.exe /T 2>nul; exit 0"
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run dev
```

启动后:
- 应用窗口正常显示,无白屏
- 主进程终端无错误
- 用 SQLite 工具打开 `%APPDATA%/TodayFocuse/db.sqlite`,执行 `SELECT level, COUNT(*) FROM goals GROUP BY level`,只看到 `big`/`small`,不再有 `long`/`short`

- [ ] **Step 6: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add electron/main/db/schema.ts electron/main/db/index.ts
git commit -m "feat(db): migrate goals.level to big/small (v4)"
```

---

### Task 2: Types + IPC 层级校验

**Files:**
- Modify: `src/shared/types.ts:3` (GoalLevel 类型)
- Modify: `electron/main/ipc/goals.ts` (create/update 校验)
- Modify: `electron/main/ipc/tasks.ts` (create/update 校验)

**Interfaces:**
- Consumes: `goals.level` 现在是 `'big' | 'small'`
- Produces: IPC 在以下情况抛错:
  - goal level != 'big'/'small'
  - goal parent 是 small 但尝试创建子目标
  - goal 已有子目标但尝试改成 small
  - goal 已有直接 task 但尝试改成 big(理论上不应该发生,但防御)
  - task goal_id 指向 big goal

- [ ] **Step 1: 修改 GoalLevel 类型**

打开 `src/shared/types.ts`,第 3 行:

```typescript
export type GoalLevel = 'short' | 'long'
```

改为:

```typescript
export type GoalLevel = 'big' | 'small'
```

- [ ] **Step 2: 在 goals.ts 加校验辅助函数**

打开 `electron/main/ipc/goals.ts`,在 `getDescendants` 函数(约 16 行)之后新增:

```typescript
// 层级约束校验:小目标必须有 big 父;big 父的子项必须是 small
function assertGoalConstraints(
  db: ReturnType<typeof getDb>,
  input: { level?: GoalLevel; parent_id?: number | null },
  currentId?: number
): void {
  const level = input.level
  if (level != null && level !== 'big' && level !== 'small') {
    throw new Error(`无效的目标等级: ${level}`)
  }

  // parent 必须是 big(若有)
  if (input.parent_id != null) {
    const parent = db.prepare('SELECT level FROM goals WHERE id = ?').get(input.parent_id) as
      | { level: string }
      | undefined
    if (!parent) throw new Error('父目标不存在')
    if (parent.level !== 'big') throw new Error('小目标不能再有子目标(只能挂在大目标下)')
  }

  // 改 level 时检查当前是否已有子项(变 small 时)或已有任务(变 big 时)
  if (currentId != null && level === 'small') {
    const childCount = db.prepare('SELECT COUNT(*) AS n FROM goals WHERE parent_id = ?').get(currentId) as { n: number }
    if (childCount.n > 0) throw new Error('该目标已有子目标,不能改为小目标')
  }
  if (currentId != null && level === 'big') {
    const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE goal_id = ? AND status != "cancelled"').get(currentId) as { n: number }
    if (taskCount.n > 0) throw new Error('该目标已关联任务,不能改为大目标')
  }
}
```

需要在文件顶部 import 加 `GoalLevel`:

```typescript
import type { Goal, GoalInput, GoalLevel } from '../../../src/shared/types'
```

- [ ] **Step 3: 在 goals:create 调用校验**

在 `electron/main/ipc/goals.ts` 的 `goals:create` handler(约 93 行)中,在 `const info = db.prepare(...)` 之前插入:

```typescript
    assertGoalConstraints(db, input)
```

- [ ] **Step 4: 在 goals:update 调用校验**

在同一文件 `goals:update` handler(约 119 行)中,在环检测之后、`const next: RawGoal = ...` 之前插入:

```typescript
    assertGoalConstraints(db, { ...patch, parent_id: patch.parent_id !== undefined ? patch.parent_id : current.parent_id }, id)
```

- [ ] **Step 5: 在 tasks.ts 加 goal_id 校验**

打开 `electron/main/ipc/tasks.ts`,在 `tasks:create` handler(约 70 行)的 `const now = new Date().toISOString()` 之前插入:

```typescript
    if (input.goal_id != null) {
      const g = db.prepare('SELECT level FROM goals WHERE id = ?').get(input.goal_id) as { level: string } | undefined
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
```

在 `tasks:update` handler(约 99 行)中,在 `if (!current) throw new Error('Task not found')` 之后插入:

```typescript
    if (patch.goal_id !== undefined && patch.goal_id !== null) {
      const g = db.prepare('SELECT level FROM goals WHERE id = ?').get(patch.goal_id) as { level: string } | undefined
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
```

- [ ] **Step 6: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 7: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/shared/types.ts electron/main/ipc/goals.ts electron/main/ipc/tasks.ts
git commit -m "feat(ipc): enforce big/small goal layer constraints"
```

---

### Task 3: UI 文案常量

**Files:**
- Modify: `src/lib/utils.ts:44-54` (GOAL_LEVEL_LABELS / HINTS / ORDER)

**Interfaces:**
- Produces: `GOAL_LEVEL_LABELS = { big: '大目标', small: '小目标' }` 等

- [ ] **Step 1: 修改三个常量**

打开 `src/lib/utils.ts`,找到第 44-54 行(三个 GOAL_LEVEL_* 常量):

```typescript
export const GOAL_LEVEL_LABELS: Record<string, string> = {
  short: '短期目标',
  long: '长期目标'
}

export const GOAL_LEVEL_ORDER: string[] = ['short', 'long']

export const GOAL_LEVEL_HINTS: Record<string, string> = {
  short: '几个月内',
  long: '1 年以上'
}
```

改为:

```typescript
export const GOAL_LEVEL_LABELS: Record<string, string> = {
  big: '大目标',
  small: '小目标'
}

export const GOAL_LEVEL_ORDER: string[] = ['big', 'small']

export const GOAL_LEVEL_HINTS: Record<string, string> = {
  big: '宏观目标,需要继续拆解',
  small: '已拆到底,可直接关联任务'
}
```

- [ ] **Step 2: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 3: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/lib/utils.ts
git commit -m "refactor(ui): rename goal level labels to big/small"
```

---

### Task 4: GoalDialog - parent 决定 level

**Files:**
- Modify: `src/components/goals/GoalDialog.tsx`

**Interfaces:**
- Consumes: `defaultParentId?: number | null` (已有)
- Produces: 对话框不再显示 level 单选;parent_id=null 时 level='big',否则 level='small';父目标下拉只列 big goal

- [ ] **Step 1: 重写 blank 函数与 onChangeLevel 逻辑**

打开 `src/components/goals/GoalDialog.tsx`。

找到 `blank` 常量(约 39-50 行),把 `level: 'long'` 改为 `level: 'big'`,`defaultsFor('long')` 改为 `defaultsFor('big')`:

```typescript
const blank: GoalInput = {
  title: '',
  description: '',
  level: 'big',
  parent_id: null,
  parent_weight: 0,
  target_value: null,
  current_value: 0,
  start_date: defaultsFor('big').start,
  end_date: defaultsFor('big').end,
  color: GOAL_COLORS[0]
}
```

- [ ] **Step 2: 删除 onChangeLevel 函数和等级 UI 块**

找到 `onChangeLevel` 函数(约 87-91 行),整段删除。

找到 JSX 中的「等级」区块(在 `<div className="space-y-3">` 之后,以 `<div className="text-xs text-muted mb-1.5">等级</div>` 开头的整个 `<div>`),整段删除。

- [ ] **Step 3: 改造 useEffect,根据 defaultParentId 决定 level**

找到 `useEffect(() => { if (open) { ... } }, [open, goal, defaultParentId])`(约 66-86 行)。

替换为(在 goal 分支和 else 分支都保证 level 与 parent 一致):

```typescript
  useEffect(() => {
    if (open) {
      const derivedLevel = (parentId: number | null): GoalLevel => (parentId == null ? 'big' : 'small')
      if (goal) {
        setForm({
          title: goal.title,
          description: goal.description ?? '',
          level: goal.level,
          parent_id: goal.parent_id,
          parent_weight: goal.parent_weight,
          target_value: goal.target_value,
          current_value: goal.current_value,
          start_date: goal.start_date,
          end_date: goal.end_date,
          color: goal.color
        })
      } else {
        const pid = defaultParentId ?? null
        setForm({ ...blank, parent_id: pid, level: derivedLevel(pid) })
      }
    }
  }, [open, goal, defaultParentId])
```

- [ ] **Step 4: parent 下拉只列 big goal,且 onChange 时同步 level**

找到父目标选择器(搜索 `form.parent_id ?? ''`),把 `{parentCandidates.map((g) => ...)}` 保持,但在 `onChange` 里同时更新 level:

```typescript
          <label className="space-y-1 block">
            <span className="text-xs text-muted">父目标(可选)</span>
            <select
              className="input"
              value={form.parent_id ?? ''}
              onChange={(e) => {
                const pid = e.target.value ? Number(e.target.value) : null
                setForm({ ...form, parent_id: pid, level: pid == null ? 'big' : 'small' })
              }}
            >
              <option value="">无(大目标)</option>
              {parentCandidates.map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
            <span className="text-[10px] text-muted">
              {form.parent_id == null ? '当前为大目标' : '当前为小目标,挂在所选大目标下'}
            </span>
          </label>
```

- [ ] **Step 5: parentCandidates 只返回 big goal**

找到 `parentCandidates` useMemo(约 59-64 行),改为只过滤 big:

```typescript
  const parentCandidates = useMemo(() => {
    const forbidden = goal ? getDescendants(goal.id, goals) : new Set<number>()
    if (goal) forbidden.add(goal.id)
    return goals.filter((g) => g.level === 'big' && !forbidden.has(g.id))
  }, [goals, goal])
```

- [ ] **Step 6: defaultsFor 调用改为 big**

如果文件中还有 `defaultsFor('long')` 或 `defaultsFor('short')`,统一改为 `defaultsFor('big')`。`defaultsFor` 函数本身的 `level === 'short'` 判断改为 `level === 'small'`,`end.setMonth(end.getMonth() + 3)`(短期=3个月)改为对应小目标的更短期(可保持 3 月):

```typescript
function defaultsFor(level: GoalLevel): { start: string; end: string } {
  const now = new Date()
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  if (level === 'small') end.setMonth(end.getMonth() + 3)
  else end.setFullYear(end.getFullYear() + 1)
  return { start: fmt(start), end: fmt(end) }
}
```

- [ ] **Step 7: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 8: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/components/goals/GoalDialog.tsx
git commit -m "refactor(GoalDialog): derive level from parent (big/small)"
```

---

### Task 5: TaskDialog - 关联目标只列 small

**Files:**
- Modify: `src/components/tasks/TaskDialog.tsx:91-104` (goal 下拉)

**Interfaces:**
- Produces: 关联目标下拉只显示 `level === 'small'` 的目标

- [ ] **Step 1: 过滤 goals prop**

打开 `src/components/tasks/TaskDialog.tsx`,找到关联目标下拉的 map(约 100-102 行):

```tsx
              {goals.map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
```

改为:

```tsx
              {goals.filter((g) => g.level === 'small').map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
```

- [ ] **Step 2: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 3: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/components/tasks/TaskDialog.tsx
git commit -m "refactor(TaskDialog): only list small goals in association dropdown"
```

---

### Task 6: 创建 GoalsListPage (大目标网格)

**Files:**
- Create: `src/pages/GoalsListPage.tsx`

**Interfaces:**
- Consumes: `useGoalStore().goals` + `load` + `add`;`useNavigate` from react-router-dom
- Produces: 路由 `/goals` 渲染此页面;点击卡片导航到 `/goals/:id`

- [ ] **Step 1: 创建文件**

新建 `src/pages/GoalsListPage.tsx`:

```typescript
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Flag, Target } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { useState } from 'react'

export function GoalsListPage() {
  const navigate = useNavigate()
  const { goals, load, add } = useGoalStore()
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    load()
  }, [])

  const bigGoals = goals.filter((g) => g.level === 'big')

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">目标</div>
          <h1 className="text-3xl font-bold tracking-tight">大目标</h1>
        </div>
        <button className="btn-primary" onClick={() => setDialogOpen(true)}>
          <Plus size={15} /> 新建大目标
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        {bigGoals.length === 0 ? (
          <Empty
            icon={<Flag size={20} />}
            title="还没有大目标"
            hint="把愿望变成大目标,再拆解成可执行的小目标"
            action={<button className="btn-primary" onClick={() => setDialogOpen(true)}>
              <Plus size={15} /> 创建大目标
            </button>}
          />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {bigGoals.map((g) => {
              const childCount = goals.filter((x) => x.parent_id === g.id).length
              return (
                <button
                  key={g.id}
                  onClick={() => navigate(`/goals/${g.id}`)}
                  className="card !rounded-xl p-4 text-left transition-all hover:shadow-soft-lg hover:-translate-y-0.5 flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <ProgressRing value={g.progress ?? 0} size={48} stroke={5} color={g.color}>
                      <span className="text-[11px] font-bold">{g.progress ?? 0}</span>
                    </ProgressRing>
                    <div className="flex-1 min-w-0">
                      <div className="text-base font-semibold truncate">{g.title}</div>
                      <div className="text-[11px] text-muted mt-0.5 line-clamp-2">
                        {g.description || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-muted pt-2 border-t border-border">
                    <span className="flex items-center gap-1">
                      <Target size={10} /> {childCount} 小目标
                    </span>
                    <span>·</span>
                    <span>{g.end_date.slice(5)}</span>
                    {g.target_value != null && g.target_value > 0 && (
                      <>
                        <span>·</span>
                        <span className="tabular-nums">{g.current_value}/{g.target_value}</span>
                      </>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <GoalDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </div>
  )
}
```

- [ ] **Step 2: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 3: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/pages/GoalsListPage.tsx
git commit -m "feat(GoalsListPage): big goals grid with navigation to detail"
```

---

### Task 7: 创建 GoalDetailPage (大/小双布局)

**Files:**
- Create: `src/pages/GoalDetailPage.tsx`

**Interfaces:**
- Consumes: `useParams` from react-router-dom 获取 `id`;`useGoalStore` + `useTaskStore`;`GoalDialog`、`TaskDialog`、`TaskItem`
- Produces: 路由 `/goals/:id` 渲染此页面;根据 goal.level 渲染 big 或 small 布局

- [ ] **Step 1: 创建文件**

新建 `src/pages/GoalDetailPage.tsx`:

```typescript
import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Plus, Flag, Trash2, Calendar, Check, Target, ListChecks, CornerDownRight, ChevronLeft } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { useTaskStore } from '@/stores/taskStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { TaskItem } from '@/components/tasks/TaskItem'
import { cn } from '@/lib/utils'
import type { Goal } from '@/lib/types'

export function GoalDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const goalId = Number(id)

  const { goals, load, milestones, loadMilestones, addMilestone, toggleMilestone, removeMilestone, remove, update, getById } = useGoalStore()
  const loadByGoal = useTaskStore((s) => s.loadByGoal)
  const byGoal = useTaskStore((s) => s.byGoal)

  const [goalDialogOpen, setGoalDialogOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [dialogParentId, setDialogParentId] = useState<number | null>(null)
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [newMilestone, setNewMilestone] = useState('')

  useEffect(() => {
    load()
  }, [])

  const selected = getById(goalId)

  useEffect(() => {
    if (selected) {
      loadMilestones(selected.id)
      loadByGoal(selected.id)
    }
  }, [selected?.id])

  const selectedMilestones = selected ? milestones[selected.id] ?? [] : []
  const selectedTasks = selected ? byGoal[selected.id] ?? [] : []
  const childGoals = useMemo(
    () => goals.filter((g) => g.parent_id === goalId),
    [goals, goalId]
  )
  const parentGoal = selected?.parent_id ? getById(selected.parent_id) : undefined

  const onAddMilestone = async () => {
    if (!selected || !newMilestone.trim()) return
    await addMilestone(selected.id, newMilestone.trim())
    setNewMilestone('')
  }

  if (!selected) {
    return (
      <div className="h-full flex items-center justify-center">
        <Empty icon={<Flag size={20} />} title="目标不存在" hint="可能已被删除" action={
          <button className="btn-primary" onClick={() => navigate('/goals')}>返回列表</button>
        } />
      </div>
    )
  }

  const isBig = selected.level === 'big'

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-6 pb-2">
        <button
          onClick={() => navigate(parentGoal ? `/goals/${parentGoal.id}` : '/goals')}
          className="flex items-center gap-1.5 text-xs text-muted hover:text-fg transition-colors"
        >
          <ChevronLeft size={14} />
          {parentGoal ? parentGoal.title : '全部大目标'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* 头部卡片 */}
          <div className="card p-5">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selected.color }} />
                <span className="text-[10px] uppercase tracking-wider text-muted font-bold">
                  {isBig ? '大目标' : '小目标'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  className="btn-ghost text-xs"
                  onClick={() => { setEditingGoal(selected); setDialogParentId(null); setGoalDialogOpen(true) }}
                >
                  编辑
                </button>
                <button
                  className="btn-ghost !p-1.5 text-muted hover:!text-danger"
                  onClick={() => confirm('确定删除此目标?') && remove(selected.id).then(() => navigate('/goals'))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <h2 className="text-xl font-bold mb-1">{selected.title}</h2>
            {selected.description && (
              <p className="text-sm text-muted mb-3">{selected.description}</p>
            )}
            <div className="flex items-center gap-3 text-xs text-muted mb-4 flex-wrap">
              <span className="flex items-center gap-1"><Calendar size={12} /> {selected.start_date.slice(5)} - {selected.end_date.slice(5)}</span>
              {!isBig && (
                <span className="flex items-center gap-1"><ListChecks size={12} /> {selected.completedTaskCount ?? 0}/{selected.taskCount ?? 0} 任务</span>
              )}
              {isBig && (
                <span className="flex items-center gap-1"><Target size={12} /> {childGoals.length} 小目标</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <ProgressRing value={selected.progress ?? 0} size={64} stroke={6} color={selected.color}>
                <span className="text-base font-bold">{selected.progress ?? 0}%</span>
              </ProgressRing>
              {selected.target_value != null && selected.target_value > 0 ? (
                <div className="flex-1">
                  <div className="text-2xl font-bold tabular-nums">
                    <span className="text-fg">{selected.current_value}</span>
                    <span className="text-muted text-base font-normal"> / {selected.target_value}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {[1, 5, 10].map((n) => (
                      <button
                        key={n}
                        className="btn-outline !py-1 !px-2.5 text-xs tabular-nums"
                        onClick={() => update(selected.id, { current_value: selected.current_value + n })}
                      >
                        +{n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      className="input !py-1 !px-2 text-xs w-20 tabular-nums"
                      defaultValue={selected.current_value}
                      key={`${selected.id}-${selected.current_value}`}
                      onBlur={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0)
                        if (v !== selected.current_value) update(selected.id, { current_value: v })
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    />
                    <button
                      className="btn-ghost !py-1 !px-2 text-xs text-muted hover:!text-danger"
                      title="重置为 0"
                      onClick={() => update(selected.id, { current_value: 0 })}
                    >
                      重置
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-between">
                  <span className="text-xs text-muted">未设置目标数量,进度固定为 0%</span>
                  <button
                    className="btn-outline !py-1 !px-2.5 text-xs"
                    onClick={() => update(selected.id, { target_value: 100, current_value: 0 })}
                  >
                    设置数量
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 大目标:子小目标卡片 */}
          {isBig && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <Target size={15} className="text-muted" />
                <h3 className="text-sm font-semibold">小目标</h3>
                <span className="text-xs text-muted">({childGoals.length})</span>
                <div className="flex-1" />
                <button
                  className="btn-outline !py-1 !px-2.5 text-xs"
                  onClick={() => { setEditingGoal(null); setDialogParentId(selected.id); setGoalDialogOpen(true) }}
                >
                  <Plus size={13} /> 新建小目标
                </button>
              </div>
              <div className="space-y-1">
                {childGoals.length === 0 && (
                  <p className="text-xs text-muted py-2">还没拆解小目标。把大目标拆成小目标,从小目标开始行动。</p>
                )}
                {childGoals.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/goals/${c.id}`)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-surface-2/50 transition-colors text-left"
                  >
                    <ProgressRing value={c.progress ?? 0} size={30} stroke={3} color={c.color}>
                      <span className="text-[9px] font-bold">{c.progress ?? 0}</span>
                    </ProgressRing>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{c.title}</div>
                      <div className="text-[11px] text-muted">
                        {c.end_date.slice(5)}
                        {c.target_value != null && c.target_value > 0 && (
                          <> · {c.current_value}/{c.target_value}</>
                        )}
                      </div>
                    </div>
                    <CornerDownRight size={12} className="text-muted shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 里程碑卡片 (大/小都有) */}
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <Flag size={15} className="text-muted" />
              <h3 className="text-sm font-semibold">里程碑</h3>
            </div>
            <div className="space-y-1">
              {selectedMilestones.length === 0 && (
                <p className="text-xs text-muted py-2">暂无里程碑,添加一个把目标拆解</p>
              )}
              {selectedMilestones.map((m) => (
                <div key={m.id} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-surface-2/50">
                  <button
                    className={cn(
                      'w-4 h-4 rounded-full border flex items-center justify-center transition-colors',
                      m.completed ? 'bg-accent border-accent text-accent-fg' : 'border-border'
                    )}
                    onClick={() => toggleMilestone(m)}
                  >
                    {m.completed && <Check size={9} strokeWidth={3} />}
                  </button>
                  <span className={cn('text-sm flex-1', m.completed && 'line-through text-muted')}>{m.title}</span>
                  {m.due_date && <span className="text-[11px] text-muted">{m.due_date.slice(5)}</span>}
                  <button
                    className="btn-ghost !p-1 opacity-0 group-hover:opacity-100 text-muted hover:!text-danger"
                    onClick={() => removeMilestone(m.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 mt-3">
              <input
                className="input !py-1.5 text-sm"
                placeholder="添加里程碑..."
                value={newMilestone}
                onChange={(e) => setNewMilestone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onAddMilestone()}
              />
              <button className="btn-outline !px-3" onClick={onAddMilestone}>
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* 小目标:关联任务卡片 */}
          {!isBig && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <ListChecks size={15} className="text-muted" />
                <h3 className="text-sm font-semibold">关联任务</h3>
                <span className="text-xs text-muted">({selectedTasks.length})</span>
                <div className="flex-1" />
                <button
                  className="btn-outline !py-1 !px-2.5 text-xs"
                  onClick={() => setTaskDialogOpen(true)}
                >
                  <Plus size={13} /> 新建任务
                </button>
              </div>
              <div className="space-y-1">
                {selectedTasks.length === 0 && (
                  <p className="text-xs text-muted py-2">点击右上角新建任务,完成后可自动给此小目标 +N</p>
                )}
                {selectedTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <TaskItem task={t} />
                    </div>
                    {t.parent_increment > 0 && (
                      <span className="chip bg-accent/10 text-accent text-[10px] tabular-nums shrink-0">
                        +{t.parent_increment}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <GoalDialog
        open={goalDialogOpen}
        onClose={() => setGoalDialogOpen(false)}
        goal={editingGoal}
        defaultParentId={dialogParentId}
      />
      <TaskDialog
        open={taskDialogOpen}
        onClose={() => setTaskDialogOpen(false)}
        goals={goals}
        defaultGoalId={selected.id}
      />
    </div>
  )
}
```

- [ ] **Step 2: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS

- [ ] **Step 3: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/pages/GoalDetailPage.tsx
git commit -m "feat(GoalDetailPage): dual layout for big/small goals"
```

---

### Task 8: 路由切换 + 清理 GoalsPage + 清理 goalStore

**Files:**
- Modify: `src/router.tsx`
- Delete: `src/pages/GoalsPage.tsx`
- Modify: `src/stores/goalStore.ts` (移除 selectedId / select)

**Interfaces:**
- Produces: 路由 `/goals` → `GoalsListPage`,`/goals/:id` → `GoalDetailPage`;旧的 GoalsPage 删除;goalStore.selectedId 移除

- [ ] **Step 1: 修改 router.tsx**

打开 `src/router.tsx`,替换为:

```typescript
import { Routes, Route } from 'react-router-dom'
import { TodayPage } from './pages/TodayPage'
import { GoalsListPage } from './pages/GoalsListPage'
import { GoalDetailPage } from './pages/GoalDetailPage'
import { CalendarPage } from './pages/CalendarPage'
import { StatsPage } from './pages/StatsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<TodayPage />} />
      <Route path="/goals" element={<GoalsListPage />} />
      <Route path="/goals/:id" element={<GoalDetailPage />} />
      <Route path="/calendar" element={<CalendarPage />} />
      <Route path="/stats" element={<StatsPage />} />
    </Routes>
  )
}
```

- [ ] **Step 2: 删除 GoalsPage.tsx**

```bash
rm "D:/projects/TodayFocuse/src/pages/GoalsPage.tsx"
```

- [ ] **Step 3: 移除 goalStore.selectedId 和 select**

打开 `src/stores/goalStore.ts`。

接口中删除 `selectedId: number | null` 和 `select: (id: number | null) => void` 两行。

实现中删除 `selectedId: null,` 这一行,以及 `select: (id) => set({ selectedId: id }),`。

在 `remove` 实现中,移除 `selectedId: s.selectedId === id ? null : s.selectedId`:

```typescript
  remove: async (id) => {
    await window.api.goals.remove(id)
    set((s) => ({
      goals: s.goals.filter((g) => g.id !== id),
    }))
  },
```

- [ ] **Step 4: typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS(若失败,搜索代码中是否还有 `.selectedId` 或 `.select(` 引用,逐一替换为 navigate)

- [ ] **Step 5: 启动验证**

```bash
cmd.exe //c "taskkill /F /IM electron.exe /T 2>nul; exit 0"
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run dev
```

手动验证:
- 点击侧边栏「目标」→ 进入大目标网格页
- 点击「新建大目标」→ 对话框默认 level=big,父目标=无
- 创建一个大目标 → 卡片出现在网格
- 点击大目标卡片 → 进入大目标详情页,顶部有「← 全部大目标」
- 大目标详情页有「小目标」「里程碑」卡片,无「关联任务」
- 点击「新建小目标」→ 对话框父目标已预选为当前大目标,level 隐式为 small
- 创建小目标 → 在小目标列表出现
- 点击小目标 → 进入小目标详情页,顶部有「← [大目标名]」
- 小目标详情页有「里程碑」「关联任务」,无「小目标」卡片
- 点击「关联任务」的「新建任务」→ 关联目标默认为当前小目标
- 创建任务并勾选完成 → 小目标 current_value 增加(parent_increment 设了的话)
- 点击面包屑回到大目标 → 大目标网格正常

- [ ] **Step 6: 提交**

```bash
cd "D:/projects/TodayFocuse"
git add src/router.tsx src/stores/goalStore.ts
git rm src/pages/GoalsPage.tsx
git commit -m "refactor: split goals page into list + detail routes"
```

---

### Task 9: 最终 typecheck + 端到端验证

**Files:**
- 无新文件,仅验证

- [ ] **Step 1: 完整 typecheck**

```bash
export PATH="/d/tools/NodeJS:$PATH" && cd "D:/projects/TodayFocuse" && npm run typecheck
```

Expected: PASS(零错误零警告)

- [ ] **Step 2: 端到端验证清单**

启动应用,逐项核对:

- [ ] 应用启动无错误,goals 表 level 列只有 big/small
- [ ] 现有 long 目标自动变 big,short 自动变 small
- [ ] 列表页只显示大目标(顶级)
- [ ] 点击大目标 → 进入大目标详情页
- [ ] 大目标详情页有「← 全部大目标」返回按钮
- [ ] 大目标详情页有「小目标」+「里程碑」,无「关联任务」
- [ ] 大目标详情页点「新建小目标」→ 默认 parent=当前,自动为 small
- [ ] 点击小目标 → 进入小目标详情页
- [ ] 小目标详情页有面包屑回到大目标
- [ ] 小目标详情页有「里程碑」+「关联任务」,无「小目标」卡片
- [ ] TaskDialog 关联目标下拉只列小目标
- [ ] 尝试创建 big goal 并选 small goal 为父 → IPC 报错
- [ ] 尝试给 big goal 关联任务 → IPC 报错
- [ ] 尝试给已有子小目标的大目标改 level=small → IPC 报错

- [ ] **Step 3: 完成**

无需提交(本任务无代码改动)。如果一切通过,实施结束。

## Self-Review 已完成

- ✅ Spec 覆盖:每节 spec 都有对应 task
- ✅ 无 placeholder:所有代码块完整
- ✅ 类型一致:GoalLevel、defaultParentId、navigate 路径前后一致
