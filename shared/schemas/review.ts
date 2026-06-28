import { z } from 'zod'

export const reviewInputSchema = z.object({
  date: z.string().min(1, '日期不能为空'),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  content: z.string().nullable().optional()
})

export type ReviewInput = z.infer<typeof reviewInputSchema>
