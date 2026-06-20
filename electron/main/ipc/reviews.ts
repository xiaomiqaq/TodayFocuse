import { ipcMain } from 'electron'
import { getDb } from '../db'
import type { DailyReview } from '../../../src/shared/types'

export function registerReviewsIpc(): void {
  ipcMain.handle('reviews:get', (_e, date: string) => {
    const db = getDb()
    return (db.prepare('SELECT * FROM daily_reviews WHERE date = ?').get(date) as DailyReview) ?? null
  })

  ipcMain.handle('reviews:upsert', (_e, input: Partial<DailyReview> & { date: string }) => {
    const db = getDb()
    const updated_at = new Date().toISOString()
    db.prepare(`
      INSERT INTO daily_reviews (date, mood, content, updated_at)
      VALUES (@date, @mood, @content, @updated_at)
      ON CONFLICT(date) DO UPDATE SET
        mood = COALESCE(excluded.mood, daily_reviews.mood),
        content = COALESCE(excluded.content, daily_reviews.content),
        updated_at = excluded.updated_at
    `).run({
      date: input.date,
      mood: input.mood ?? null,
      content: input.content ?? null,
      updated_at
    })
    return db.prepare('SELECT * FROM daily_reviews WHERE date = ?').get(input.date) as DailyReview
  })
}
