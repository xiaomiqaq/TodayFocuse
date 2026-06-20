import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { Goal, GoalInput } from '../../../src/shared/types'

interface RawGoal extends Goal {
  // 直接任务聚合(不含子目标贡献)
  directTaskCount?: number
  directCompletedTaskCount?: number
  directWeightTotal?: number
  directWeightDone?: number
}

interface TaskAgg {
  goal_id: number
  taskCount: number
  completedTaskCount: number
  weightTotal: number
  weightDone: number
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

function fetchTaskAggregations(db: ReturnType<typeof getDb>, today: string): Map<number, TaskAgg> {
  const rows = db.prepare(`
    SELECT t.goal_id,
      COUNT(*) AS taskCount,
      SUM(CASE WHEN t.status='completed' THEN 1 ELSE 0 END) AS completedTaskCount,
      COALESCE(SUM(CASE WHEN t.goal_weight > 0 THEN t.goal_weight ELSE 1 END), 0) AS weightTotal,
      COALESCE(SUM(
        CASE
          WHEN t.repeat_type = 'none' AND t.status='completed' AND t.goal_weight > 0 THEN t.goal_weight
          WHEN t.repeat_type = 'none' AND t.status='completed' THEN 1
          WHEN t.repeat_type != 'none' AND EXISTS(
            SELECT 1 FROM task_completions tc WHERE tc.task_id = t.id AND tc.completed_date = ?
          ) AND t.goal_weight > 0 THEN t.goal_weight
          WHEN t.repeat_type != 'none' AND EXISTS(
            SELECT 1 FROM task_completions tc WHERE tc.task_id = t.id AND tc.completed_date = ?
          ) THEN 1
          ELSE 0 END
      ), 0) AS weightDone
    FROM tasks t
    WHERE t.goal_id IS NOT NULL AND t.status != 'cancelled'
    GROUP BY t.goal_id
  `).all(today, today) as TaskAgg[]
  return new Map(rows.map((r) => [r.goal_id, r]))
}

function computeProgress(goals: RawGoal[], taskAgg: Map<number, TaskAgg>): Map<number, number> {
  const byId = new Map(goals.map((g) => [g.id, g]))
  const childrenMap = new Map<number, RawGoal[]>()
  for (const g of goals) {
    if (g.parent_id == null) continue
    if (!childrenMap.has(g.parent_id)) childrenMap.set(g.parent_id, [])
    childrenMap.get(g.parent_id!)!.push(g)
  }
  const memo = new Map<number, number>()
  const visiting = new Set<number>()
  function calc(id: number): number {
    if (memo.has(id)) return memo.get(id)!
    if (visiting.has(id)) return 0 // 环保护
    visiting.add(id)
    const agg = taskAgg.get(id)
    let total = agg?.weightTotal ?? 0
    let done = agg?.weightDone ?? 0
    for (const c of childrenMap.get(id) ?? []) {
      const w = c.parent_weight > 0 ? c.parent_weight : 1
      total += w
      done += (w * calc(c.id)) / 100
    }
    visiting.delete(id)
    const p = total > 0 ? Math.round((done / total) * 100) : 0
    memo.set(id, p)
    return p
  }
  for (const g of goals) calc(g.id)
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
    const today = new Date().toISOString().slice(0, 10)
    const rows = db.prepare('SELECT * FROM goals ORDER BY status ASC, end_date ASC').all() as RawGoal[]
    const taskAgg = fetchTaskAggregations(db, today)
    for (const g of rows) {
      const agg = taskAgg.get(g.id)
      g.directTaskCount = agg?.taskCount ?? 0
      g.directCompletedTaskCount = agg?.completedTaskCount ?? 0
    }
    const progressMap = computeProgress(rows, taskAgg)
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
    const info = db.prepare(`
      INSERT INTO goals (title, description, level, parent_id, parent_weight, start_date, end_date, status, color, created_at, updated_at)
      VALUES (@title, @description, @level, @parent_id, @parent_weight, @start_date, @end_date, 'active', @color, @now, @now)
    `).run({
      ...input,
      description: input.description ?? null,
      parent_id: input.parent_id ?? null,
      parent_weight: input.parent_weight ?? 0,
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

    const next: RawGoal = { ...current, ...patch, updated_at: new Date().toISOString() }
    db.prepare(`
      UPDATE goals SET
        title=@title, description=@description, level=@level,
        parent_id=@parent_id, parent_weight=@parent_weight,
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
      start_date: next.start_date,
      end_date: next.end_date,
      status: next.status,
      color: next.color,
      updated_at: next.updated_at
    })

    // 返回时也计算最新进度
    const today = new Date().toISOString().slice(0, 10)
    const rows = db.prepare('SELECT * FROM goals').all() as RawGoal[]
    const taskAgg = fetchTaskAggregations(db, today)
    const progressMap = computeProgress(rows, taskAgg)
    const decorated = decorate(rows, progressMap)
    return decorated.find((g) => g.id === id)!
  })

  ipcMain.handle('goals:remove', (_e, id: number) => {
    const db = getDb()
    // 子目标的 parent_id 会被 ON DELETE SET NULL 等价效果(我们没建外键,手动处理)
    db.prepare('UPDATE goals SET parent_id = NULL WHERE parent_id = ?').run(id)
    db.prepare('DELETE FROM goals WHERE id = ?').run(id)
  })
}
