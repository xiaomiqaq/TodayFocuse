import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { Goal, GoalInput, GoalLevel } from '../../../src/shared/types'

interface RawGoal extends Goal {
  directTaskCount?: number
  directCompletedTaskCount?: number
}

interface TaskAgg {
  goal_id: number
  taskCount: number
  completedTaskCount: number
}

function getDescendants(goalId: number, all: Array<{ id: number; parent_id: number | null }>): Set<number> {
  const result = new Set<number>()
  const queue = [goalId]
  while (queue.length) {
    const id = queue.shift()!
    for (const g of all) {
      if (g.parent_id === id && !result.has(g.id) && g.id !== goalId) {
        result.add(g.id)
        queue.push(g.id)
      }
    }
  }
  return result
}

// 层级约束校验:小目标必须挂在大目标下;big 不能直接挂任务
function assertGoalConstraints(
  db: ReturnType<typeof getDb>,
  input: { level?: GoalLevel; parent_id?: number | null },
  currentId?: number
): void {
  const level = input.level
  if (level != null && level !== 'big' && level !== 'small') {
    throw new Error(`无效的目标等级: ${level}`)
  }

  if (input.parent_id != null) {
    const parent = db.prepare('SELECT level FROM goals WHERE id = ?').get(input.parent_id) as
      | { level: string }
      | undefined
    if (!parent) throw new Error('父目标不存在')
    if (parent.level !== 'big') throw new Error('子目标只能挂在大目标下')
  }

  if (currentId == null) return
  const current = db.prepare('SELECT level FROM goals WHERE id = ?').get(currentId) as { level: string } | undefined
  if (!current) return
  // 只在 level 真的发生变化时才做切换约束校验,否则会阻塞所有无关字段编辑
  if (level == null || level === current.level) return

  if (level === 'small') {
    const childCount = db.prepare('SELECT COUNT(*) AS n FROM goals WHERE parent_id = ?').get(currentId) as { n: number }
    if (childCount.n > 0) throw new Error('该目标已有子目标,不能改为小目标')
  }
  if (level === 'big') {
    const taskCount = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE goal_id = ? AND status != "cancelled"').get(currentId) as { n: number }
    if (taskCount.n > 0) throw new Error('该目标已关联任务,不能改为大目标')
  }
}

function fetchTaskCounts(db: ReturnType<typeof getDb>): Map<number, TaskAgg> {
  const rows = db.prepare(`
    SELECT t.goal_id,
      COUNT(*) AS taskCount,
      SUM(CASE WHEN t.status='completed' THEN 1 ELSE 0 END) AS completedTaskCount
    FROM tasks t
    WHERE t.goal_id IS NOT NULL AND t.status != 'cancelled'
    GROUP BY t.goal_id
  `).all() as TaskAgg[]
  return new Map(rows.map((r) => [r.goal_id, r]))
}

// 进度纯粹由 current/target 决定,不再做任务/子目标聚合
function computeProgress(goals: RawGoal[]): Map<number, number> {
  const memo = new Map<number, number>()
  for (const g of goals) {
    const p = (g.target_value != null && g.target_value > 0)
      ? Math.min(100, Math.round((g.current_value / g.target_value) * 100))
      : 0
    memo.set(g.id, p)
  }
  return memo
}

function decorate(goals: RawGoal[], progressMap: Map<number, number>): Goal[] {
  const byId = new Map(goals.map((g) => [g.id, g]))
  const childrenCount = new Map<number, number>()
  for (const g of goals) {
    if (g.parent_id == null) continue
    childrenCount.set(g.parent_id, (childrenCount.get(g.parent_id) ?? 0) + 1)
  }
  return goals.map((g) => {
    const agg = byId.get(g.id)
    const taskCount = agg?.directTaskCount ?? 0
    const completedTaskCount = agg?.directCompletedTaskCount ?? 0
    const parent = g.parent_id != null ? byId.get(g.parent_id) : undefined
    return {
      ...g,
      taskCount,
      completedTaskCount,
      progress: progressMap.get(g.id) ?? 0,
      childCount: childrenCount.get(g.id) ?? 0,
      parent_title: parent?.title ?? null,
      parent_color: parent?.color ?? null
    } as Goal
  })
}

export function registerGoalsIpc(): void {
  ipcMain.handle('goals:list', () => {
    const db = getDb()
    const rows = db.prepare('SELECT * FROM goals WHERE deleted_at IS NULL ORDER BY status ASC, end_date ASC').all() as RawGoal[]
    const taskAgg = fetchTaskCounts(db)
    for (const g of rows) {
      const agg = taskAgg.get(g.id)
      g.directTaskCount = agg?.taskCount ?? 0
      g.directCompletedTaskCount = agg?.completedTaskCount ?? 0
    }
    const progressMap = computeProgress(rows)
    return decorate(rows, progressMap)
  })

  ipcMain.handle('goals:create', (_e, input: GoalInput) => {
    const db = getDb()
    const now = new Date().toISOString()
    if (input.parent_id != null) {
      const all = db.prepare('SELECT id, parent_id FROM goals').all() as Array<{ id: number; parent_id: number | null }>
      const desc = getDescendants(input.parent_id, all)
      if (desc.has(input.parent_id) || input.parent_id === input.parent_id) {
        // parent must not be self — guard anyway
      }
    }
    assertGoalConstraints(db, input)
    const info = db.prepare(`
      INSERT INTO goals (title, description, level, parent_id, parent_weight, target_value, current_value, start_date, end_date, status, color, created_at, updated_at)
      VALUES (@title, @description, @level, @parent_id, @parent_weight, @target_value, @current_value, @start_date, @end_date, 'active', @color, @now, @now)
    `).run({
      ...input,
      description: input.description ?? null,
      parent_id: input.parent_id ?? null,
      parent_weight: input.parent_weight ?? 0,
      target_value: input.target_value ?? null,
      current_value: input.current_value ?? 0,
      now
    })
    const row = db.prepare('SELECT * FROM goals WHERE id = ?').get(info.lastInsertRowid) as RawGoal
    return decorate([row], new Map([[row.id, 0]])).map((g) => ({ ...g, progress: 0, taskCount: 0, completedTaskCount: 0 }))[0]
  })

  ipcMain.handle('goals:update', (_e, id: number, patch: Partial<GoalInput> & { status?: Goal['status'] }) => {
    const db = getDb()
    const current = db.prepare('SELECT * FROM goals WHERE id = ?').get(id) as RawGoal | undefined
    if (!current) throw new Error('Goal not found')

    // 环检测:若改 parent_id,确保不是自身或后代
    if (patch.parent_id !== undefined && patch.parent_id !== null) {
      if (patch.parent_id === id) throw new Error('不能将目标设为自身的子目标')
      const all = db.prepare('SELECT id, parent_id FROM goals').all() as Array<{ id: number; parent_id: number | null }>
      const desc = getDescendants(id, all)
      if (desc.has(patch.parent_id)) throw new Error('不能将目标设为其后代的子目标,会形成环')
    }

    assertGoalConstraints(db, { ...patch, parent_id: patch.parent_id !== undefined ? patch.parent_id : current.parent_id }, id)

    const next: RawGoal = { ...current, ...patch, updated_at: new Date().toISOString() }
    db.prepare(`
      UPDATE goals SET
        title=@title, description=@description, level=@level,
        parent_id=@parent_id, parent_weight=@parent_weight,
        target_value=@target_value, current_value=@current_value,
        start_date=@start_date, end_date=@end_date, status=@status,
        color=@color, updated_at=@updated_at
      WHERE id=@id
    `).run({
      id,
      title: next.title,
      description: next.description,
      level: next.level,
      parent_id: next.parent_id,
      parent_weight: next.parent_weight,
      target_value: next.target_value,
      current_value: next.current_value,
      start_date: next.start_date,
      end_date: next.end_date,
      status: next.status,
      color: next.color,
      updated_at: next.updated_at
    })

    // 返回时也计算最新进度
    const rows = db.prepare('SELECT * FROM goals WHERE deleted_at IS NULL').all() as RawGoal[]
    const progressMap = computeProgress(rows)
    const decorated = decorate(rows, progressMap)
    return decorated.find((g) => g.id === id)!
  })

  ipcMain.handle('goals:remove', (_e, id: number) => {
    const db = getDb()
    const now = new Date().toISOString()
    // 子目标的 parent_id 仍然要先置 NULL(原行为)
    db.prepare('UPDATE goals SET parent_id = NULL WHERE parent_id = ?').run(id)
    db.prepare('UPDATE goals SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
  })
}
