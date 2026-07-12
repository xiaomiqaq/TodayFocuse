import { ipcMain } from 'electron'
import { getDb } from '../db'

interface StatsRow {
  focusMinutes: number
  pomodoroCount: number
  taskCompleted: number
  taskCreated: number
  byDay: Array<{ date: string; focus: number; completed: number; created: number }>
}

export function registerStatsIpc(): void {
  ipcMain.handle('stats:range', (_e, from: string, to: string): StatsRow => {
    const db = getDb()

    const pomoRow = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN cancelled=0 THEN duration_minutes ELSE 0 END), 0) AS focusMinutes,
        COUNT(CASE WHEN cancelled=0 AND type='focus' THEN 1 END) AS pomodoroCount
      FROM pomodoro_sessions
      WHERE started_at >= ? AND started_at <= ? AND deleted_at IS NULL
    `).get(from, to) as { focusMinutes: number; pomodoroCount: number }

    const taskRow = db.prepare(`
      SELECT
        COUNT(CASE WHEN completed_at IS NOT NULL AND completed_at >= ? AND completed_at <= ? THEN 1 END) AS taskCompleted,
        COUNT(CASE WHEN created_at >= ? AND created_at <= ? THEN 1 END) AS taskCreated
      FROM tasks
      WHERE deleted_at IS NULL
    `).get(from, to, from, to) as { taskCompleted: number; taskCreated: number }

    const focusByDay = db.prepare(`
      SELECT substr(started_at, 1, 10) AS date,
        SUM(CASE WHEN cancelled=0 THEN duration_minutes ELSE 0 END) AS focus
      FROM pomodoro_sessions
      WHERE started_at >= ? AND started_at <= ? AND deleted_at IS NULL
      GROUP BY substr(started_at, 1, 10)
    `).all(from, to) as Array<{ date: string; focus: number }>

    const completedByDay = db.prepare(`
      SELECT substr(completed_at, 1, 10) AS date, COUNT(*) AS completed
      FROM tasks
      WHERE completed_at IS NOT NULL AND completed_at >= ? AND completed_at <= ? AND deleted_at IS NULL
      GROUP BY substr(completed_at, 1, 10)
    `).all(from, to) as Array<{ date: string; completed: number }>

    const createdByDay = db.prepare(`
      SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS created
      FROM tasks
      WHERE created_at >= ? AND created_at <= ? AND deleted_at IS NULL
      GROUP BY substr(created_at, 1, 10)
    `).all(from, to) as Array<{ date: string; created: number }>

    const map = new Map<string, { focus: number; completed: number; created: number }>()
    for (const r of focusByDay) map.set(r.date, { focus: r.focus, completed: 0, created: 0 })
    for (const r of completedByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.completed = r.completed
      map.set(r.date, e)
    }
    for (const r of createdByDay) {
      const e = map.get(r.date) ?? { focus: 0, completed: 0, created: 0 }
      e.created = r.created
      map.set(r.date, e)
    }

    return {
      focusMinutes: pomoRow.focusMinutes ?? 0,
      pomodoroCount: pomoRow.pomodoroCount ?? 0,
      taskCompleted: taskRow.taskCompleted ?? 0,
      taskCreated: taskRow.taskCreated ?? 0,
      byDay: Array.from(map.entries())
        .map(([date, v]) => ({ date, ...v }))
        .sort((a, b) => a.date.localeCompare(b.date))
    }
  })
}
