import { z } from 'zod'

export const milestoneInputSchema = z.object({
  goalId: z.number().int().positive(),
  title: z.string().min(1, '标题不能为空'),
  dueDate: z.string().nullable().optional(),
  completed: z.boolean().optional(),
  sortOrder: z.number().int().optional()
})

export type MilestoneInput = z.infer<typeof milestoneInputSchema>
