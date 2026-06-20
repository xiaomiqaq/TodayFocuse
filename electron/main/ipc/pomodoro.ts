import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { PomodoroInput, PomodoroSession } from '../../../src/shared/types'

interface PomodoroFilter {
  from?: string
  to?: string
}

export function registerPomodoroIpc(): void {
  ipcMain.handle('pomodoro:list', (_e, filter: PomodoroFilter | null) => {
    const db = getDb()
    const where: string[] = []
    const params: Record<string, unknown> = {}
    if (filter?.from) {
      where.push('started_at >= @from')
      params.from = filter.from
    }
    if (filter?.to) {
      where.push('started_at <= @to')
      params.to = filter.to
    }
    const sql = `
      SELECT * FROM pomodoro_sessions
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY started_at DESC
    `
    return db.prepare(sql).all(params) as PomodoroSession[]
  })

  ipcMain.handle('pomodoro:save', (_e, input: PomodoroInput) => {
    const db = getDb()
    const started_at = new Date(Date.now() - input.duration_minutes * 60 * 1000).toISOString()
    const info = db.prepare(`
      INSERT INTO pomodoro_sessions (task_id, goal_id, started_at, completed_at, duration_minutes, type, cancelled)
      VALUES (@task_id, @goal_id, @started_at, @completed_at, @duration_minutes, @type, @cancelled)
    `).run({
      task_id: input.task_id,
      goal_id: input.goal_id,
      started_at,
      completed_at: input.completed_at,
      duration_minutes: input.duration_minutes,
      type: input.type,
      cancelled: input.cancelled ? 1 : 0
    })
    // 同步累加任务的实际番茄钟数
    if (input.task_id && !input.cancelled && input.type === 'focus') {
      db.prepare('UPDATE tasks SET actual_pomodoros = actual_pomodoros + 1 WHERE id = ?')
        .run(input.task_id)
    }
    return db.prepare('SELECT * FROM pomodoro_sessions WHERE id = ?')
      .get(info.lastInsertRowid) as PomodoroSession
  })
}
