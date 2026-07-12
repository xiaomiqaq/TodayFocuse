import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { Idea, IdeaInput } from '../../../src/shared/types'

export function registerIdeasIpc(): void {
  ipcMain.handle('ideas:list', () => {
    const db = getDb()
    return db.prepare('SELECT * FROM ideas WHERE deleted_at IS NULL ORDER BY created_at DESC').all() as Idea[]
  })

  ipcMain.handle('ideas:create', (_e, input: IdeaInput) => {
    const db = getDb()
    const now = new Date().toISOString()
    const info = db.prepare(`
      INSERT INTO ideas (content, color, created_at, updated_at)
      VALUES (@content, @color, @now, @now)
    `).run({
      content: input.content,
      color: input.color ?? '#6366f1',
      now
    })
    return db.prepare('SELECT * FROM ideas WHERE id = ?').get(info.lastInsertRowid) as Idea
  })

  ipcMain.handle('ideas:update', (_e, id: number, patch: Partial<IdeaInput>) => {
    const db = getDb()
    const current = db.prepare('SELECT * FROM ideas WHERE id = ?').get(id) as Idea | undefined
    if (!current) throw new Error('Idea not found')
    const next: Idea = {
      ...current,
      ...patch,
      updated_at: new Date().toISOString()
    }
    db.prepare(`
      UPDATE ideas SET content=@content, color=@color, updated_at=@updated_at WHERE id=@id
    `).run({
      id,
      content: next.content,
      color: next.color,
      updated_at: next.updated_at
    })
    return db.prepare('SELECT * FROM ideas WHERE id = ?').get(id) as Idea
  })

  ipcMain.handle('ideas:remove', (_e, id: number) => {
    const db = getDb()
    const now = new Date().toISOString()
    db.prepare('UPDATE ideas SET deleted_at = ?, updated_at = ? WHERE id = ?').run(now, now, id)
  })
}
