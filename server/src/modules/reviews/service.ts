import { prisma } from '../../lib/prisma'
import type { DailyReview } from '@prisma/client'
import type { ReviewInput } from '../../../../shared/schemas/review'

export const reviewsService = {
  async getByDate(date: string): Promise<DailyReview | null> {
    return prisma.dailyReview.findUnique({ where: { date } })
  },

  async upsert(input: ReviewInput): Promise<DailyReview> {
    const updatedAt = new Date().toISOString()
    const mood = input.mood ?? null
    const content = input.content ?? null

    // COALESCE 语义:patch 字段为 null 时不覆盖已有值
    // Prisma upsert 不支持 COALESCE,需要先 read 再决定
    const existing = await prisma.dailyReview.findUnique({ where: { date: input.date } })
    const nextMood = mood !== null ? mood : existing?.mood ?? null
    const nextContent = content !== null ? content : existing?.content ?? null

    return prisma.dailyReview.upsert({
      where: { date: input.date },
      create: { date: input.date, mood: nextMood, content: nextContent, updatedAt },
      update: { mood: nextMood, content: nextContent, updatedAt }
    })
  }
}
