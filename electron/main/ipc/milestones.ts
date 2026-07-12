import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { Milestone } from '../../../src/shared/types'

interface MilestoneInput {
  goal_id: number
  title: string
  due_date?: string | null
  completed?: boolean
  sort_order?: number
}

export function registerMilestonesIpc(): void {
  ipcMain.handle('milestones:list', (_e, goalId: number) => {
    const db = getDb()
    return db.prepare('SELECT * FROM milestones WHERE goal_id = ? AND deleted_at IS NULL ORDER BY sort_order, id')
      .all(goalId) as Milestone[]
  })

  ipcMain.handle('milestones:create', (_e, input: MilestoneInput) => {
    const db = getDb()
    const created_at = new Date().toISOString()
    const info = db.prepare(`
      INSERT INTO milestones (goal_id, title, due_date, completed, sort_order, created_at)
      VALUES (@goal_id, @title, @due_date, @completed, @sort_order, @created_at)
    `).run({
      goal_id: input.goal_id,
      title: input.title,
      due_date: input.due_date ?? null,
      completed: input.completed ? 1 : 0,
      sort_order: input.sort_order ?? 0,
      created_at
    })
    return db.prepare('SELECT * FROM milestones WHERE id = ?').get(info.lastInsertRowid) as Milestone
  })

  ipcMain.handle('milestones:update', (_e, id: number, patch: Partial<Milestone>) => {
    const db = getDb()
    const current = db.prepare('SELECT * FROM milestones WHERE id = ?').get(id) as Milestone | undefined
    if (!current) throw new Error('Milestone not found')
    const next = { ...current, ...patch, completed: typeof patch.completed === 'boolean' ? patch.completed : current.completed }
    db.prepare(`
      UPDATE milestones SET title=@title, due_date=@due_date, completed=@completed, sort_order=@sort_order
      WHERE id=@id
    `).run({
      id,
      title: next.title,
      due_date: next.due_date,
      completed: next.completed ? 1 : 0,
      sort_order: next.sort_order
    })
    return db.prepare('SELECT * FROM milestones WHERE id = ?').get(id) as Milestone
  })

  ipcMain.handle('milestones:remove', (_e, id: number) => {
    const db = getDb()
    const now = new Date().toISOString()
    db.prepare('UPDATE milestones SET deleted_at = ? WHERE id = ?').run(now, id)
  })
}
