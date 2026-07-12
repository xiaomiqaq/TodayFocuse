import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { Task, TaskInput, TaskStatus, RepeatType } from '../../../src/shared/types'

interface TaskFilter {
  scheduled_date?: string
  goal_id?: number
  status?: TaskStatus
}

// 把布尔子查询转成数字(0/1)
function normalizeTask(row: any): Task {
  if (row && typeof row.completed_today !== 'boolean') {
    return { ...row, completed_today: !!row.completed_today }
  }
  return row
}

export function registerTasksIpc(): void {
  ipcMain.handle('tasks:list', (_e, filter: TaskFilter | null) => {
    const db = getDb()
    const where: string[] = ["t.status != 'cancelled'", 't.deleted_at IS NULL']
    const params: Record<string, unknown> = {}

    if (filter?.goal_id) {
      where.push('t.goal_id = @goal_id')
      params.goal_id = filter.goal_id
    }
    if (filter?.status) {
      where.push('t.status = @status')
      params.status = filter.status
    }

    // 若指定了日期,需把该日适用的重复任务也包含进来
    let repeatClause = ''
    let completedTodayExpr = '0'
    if (filter?.scheduled_date) {
      params.scheduled_date = filter.scheduled_date
      const date = filter.scheduled_date
      const dow = new Date(date + 'T00:00:00').getDay() // 0=Sun, 6=Sat
      const isWeekday = dow !== 0 && dow !== 6
      const refDow = `substr(COALESCE(NULLIF(t.scheduled_date, ''), substr(t.created_at, 1, 10)), 1, 10)`
      const appliesToday = `
        (t.repeat_type = 'daily')
        OR (t.repeat_type = 'weekdays' AND ${isWeekday ? '1=1' : '1=0'})
        OR (t.repeat_type = 'weekly' AND CAST(strftime('%w', ${refDow}) AS INTEGER) = ${dow})
      `
      // 重复任务在该日出现,且 (无 scheduled_date 或 scheduled_date = date)
      repeatClause = `OR (t.repeat_type != 'none' AND (${appliesToday}))`
      // 但当 status 过滤时,不引入重复任务(仅按字面 status 过滤)
      if (filter.status) repeatClause = ''
      completedTodayExpr = `CASE WHEN t.repeat_type != 'none' THEN
        EXISTS(SELECT 1 FROM task_completions tc WHERE tc.task_id = t.id AND tc.completed_date = @scheduled_date)
      ELSE 0 END`
    }

    const sql = `
      SELECT t.*,
        ${completedTodayExpr} AS completed_today,
        g.title AS goal_title, g.color AS goal_color
      FROM tasks t
      LEFT JOIN goals g ON g.id = t.goal_id
      WHERE (${where.join(' AND ')}) ${repeatClause}
      ORDER BY t.sort_order, t.created_at DESC
    `
    const rows = db.prepare(sql).all(params) as any[]
    return rows.map(normalizeTask) as Task[]
  })

  ipcMain.handle('tasks:create', (_e, input: TaskInput) => {
    const db = getDb()
    if (input.goal_id != null) {
      const g = db.prepare('SELECT level FROM goals WHERE id = ?').get(input.goal_id) as { level: string } | undefined
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
    const now = new Date().toISOString()
    const info = db.prepare(`
      INSERT INTO tasks (title, notes, goal_id, milestone_id, due_date, scheduled_date,
        priority, status, estimated_pomodoros, actual_pomodoros, goal_weight, parent_increment, repeat_type, sort_order, created_at, updated_at)
      VALUES (@title, @notes, @goal_id, @milestone_id, @due_date, @scheduled_date,
        @priority, 'pending', @estimated_pomodoros, 0, 0, @parent_increment, @repeat_type, 0, @now, @now)
    `).run({
      title: input.title,
      notes: input.notes ?? null,
      goal_id: input.goal_id ?? null,
      milestone_id: input.milestone_id ?? null,
      due_date: input.due_date ?? null,
      scheduled_date: input.scheduled_date ?? null,
      priority: input.priority ?? 1,
      estimated_pomodoros: input.estimated_pomodoros ?? 0,
      parent_increment: input.parent_increment ?? 0,
      repeat_type: input.repeat_type ?? 'none',
      now
    })
    const task = db.prepare(`
      SELECT t.*, g.title AS goal_title, g.color AS goal_color
      FROM tasks t LEFT JOIN goals g ON g.id = t.goal_id
      WHERE t.id = ?
    `).get(info.lastInsertRowid) as Task
    return task
  })

  ipcMain.handle('tasks:update', (_e, id: number, patch: Partial<Task>) => {
    const db = getDb()
    const current = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task | undefined
    if (!current) throw new Error('Task not found')
    if (patch.goal_id !== undefined && patch.goal_id !== null) {
      const g = db.prepare('SELECT level FROM goals WHERE id = ?').get(patch.goal_id) as { level: string } | undefined
      if (!g) throw new Error('关联目标不存在')
      if (g.level !== 'small') throw new Error('任务只能关联到小目标')
    }
    const next: Task = { ...current, ...patch, updated_at: new Date().toISOString() }
    if (patch.status === 'completed' && current.status !== 'completed') {
      next.completed_at = new Date().toISOString()
    } else if (patch.status === 'pending') {
      next.completed_at = null
    }
    db.prepare(`
      UPDATE tasks SET
        title=@title, notes=@notes, goal_id=@goal_id, milestone_id=@milestone_id,
        due_date=@due_date, scheduled_date=@scheduled_date, priority=@priority,
        status=@status, completed_at=@completed_at,
        estimated_pomodoros=@estimated_pomodoros, actual_pomodoros=@actual_pomodoros,
        parent_increment=@parent_increment, repeat_type=@repeat_type,
        sort_order=@sort_order, updated_at=@updated_at
      WHERE id=@id
    `).run({
      id,
      title: next.title,
      notes: next.notes,
      goal_id: next.goal_id,
      milestone_id: next.milestone_id,
      due_date: next.due_date,
      scheduled_date: next.scheduled_date,
      priority: next.priority,
      status: next.status,
      completed_at: next.completed_at,
      estimated_pomodoros: next.estimated_pomodoros,
      actual_pomodoros: next.actual_pomodoros,
      parent_increment: next.parent_increment,
      repeat_type: next.repeat_type,
      sort_order: next.sort_order,
      updated_at: next.updated_at
    })

    // 一次性任务:status 翻转时同步父目标 current_value
    if (next.repeat_type === 'none' && next.parent_increment > 0 && next.goal_id) {
      if (patch.status === 'completed' && current.status !== 'completed') {
        db.prepare('UPDATE goals SET current_value = current_value + ? WHERE id = ?')
          .run(next.parent_increment, next.goal_id)
      } else if (patch.status === 'pending' && current.status === 'completed') {
        db.prepare('UPDATE goals SET current_value = current_value - ? WHERE id = ?')
          .run(next.parent_increment, next.goal_id)
      }
    }

    return db.prepare(`
      SELECT t.*, g.title AS goal_title, g.color AS goal_color
      FROM tasks t LEFT JOIN goals g ON g.id = t.goal_id
      WHERE t.id = ?
    `).get(id) as Task
  })

  ipcMain.handle('tasks:remove', (_e, id: number) => {
    const db = getDb()
    const now = new Date().toISOString()
    db.prepare('UPDATE tasks SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
  })

  ipcMain.handle('tasks:reorder', (_e, ids: number[]) => {
    const db = getDb()
    const stmt = db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?')
    const tx = db.transaction((items: number[]) => {
      items.forEach((id, idx) => stmt.run(idx, id))
    })
    tx(ids)
  })

  ipcMain.handle('tasks:toggleCompletion', (_e, taskId: number, dateKey: string) => {
    const db = getDb()
    const task = db.prepare('SELECT goal_id, parent_increment FROM tasks WHERE id = ?').get(taskId) as
      | { goal_id: number | null; parent_increment: number }
      | undefined
    const existing = db.prepare('SELECT id FROM task_completions WHERE task_id = ? AND completed_date = ?')
      .get(taskId, dateKey)
    if (existing) {
      db.prepare('DELETE FROM task_completions WHERE task_id = ? AND completed_date = ?').run(taskId, dateKey)
      // 取消完成:父目标 current -= N
      if (task && task.parent_increment > 0 && task.goal_id) {
        db.prepare('UPDATE goals SET current_value = current_value - ? WHERE id = ?')
          .run(task.parent_increment, task.goal_id)
      }
      return { completed: false }
    }
    db.prepare('INSERT INTO task_completions (task_id, completed_date, created_at) VALUES (?, ?, ?)')
      .run(taskId, dateKey, new Date().toISOString())
    // 标记完成:父目标 current += N
    if (task && task.parent_increment > 0 && task.goal_id) {
      db.prepare('UPDATE goals SET current_value = current_value + ? WHERE id = ?')
        .run(task.parent_increment, task.goal_id)
    }
    return { completed: true }
  })

  // 自动推荐一个今日聚焦任务:有目标 > 高优先级 > 早截止日
  ipcMain.handle('tasks:ensureDailyFocus', (_e, date: string) => {
    const db = getDb()
    const existing = db.prepare('SELECT task_id, is_manual FROM daily_focus WHERE date = ?').get(date) as
      | { task_id: number; is_manual: number }
      | undefined

    if (existing) {
      // manual 记录:用户明确选的,即使任务完成也保留(当天还想看到)
      if (existing.is_manual === 1) {
        return { task_id: existing.task_id, is_manual: true }
      }
      // auto 记录:若任务已完成/取消/改期,重新推荐
      const t = db.prepare('SELECT status, scheduled_date FROM tasks WHERE id = ?').get(existing.task_id) as
        | { status: string; scheduled_date: string | null }
        | undefined
      if (t && t.status === 'pending' && t.scheduled_date === date) {
        return { task_id: existing.task_id, is_manual: false }
      }
    }

    // 推荐新任务
    const candidate = db.prepare(`
      SELECT t.id FROM tasks t
      LEFT JOIN goals g ON g.id = t.goal_id AND g.status = 'active'
      WHERE t.scheduled_date = ? AND t.status = 'pending'
      ORDER BY
        (t.goal_id IS NOT NULL) DESC,
        t.priority DESC,
        t.due_date IS NULL, t.due_date,
        t.id ASC
      LIMIT 1
    `).get(date) as { id: number } | undefined

    if (!candidate) {
      // 没候选:清空当日记录
      db.prepare('DELETE FROM daily_focus WHERE date = ?').run(date)
      return { task_id: null, is_manual: false }
    }

    db.prepare(`
      INSERT INTO daily_focus (date, task_id, is_manual, set_at) VALUES (?, ?, 0, ?)
      ON CONFLICT(date) DO UPDATE SET task_id = excluded.task_id, is_manual = excluded.is_manual, set_at = excluded.set_at
    `).run(date, candidate.id, new Date().toISOString())

    return { task_id: candidate.id, is_manual: false }
  })

  ipcMain.handle('tasks:setDailyFocus', (_e, input: { date: string; task_id: number | null }) => {
    const db = getDb()
    if (input.task_id == null) {
      db.prepare('DELETE FROM daily_focus WHERE date = ?').run(input.date)
      return
    }
    db.prepare(`
      INSERT INTO daily_focus (date, task_id, is_manual, set_at) VALUES (?, ?, 1, ?)
      ON CONFLICT(date) DO UPDATE SET task_id = excluded.task_id, is_manual = 1, set_at = excluded.set_at
    `).run(input.date, input.task_id, new Date().toISOString())
  })
}
