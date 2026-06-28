import { z } from 'zod'

export const goalInputSchema = z.object({
  title: z.string().min(1, '标题不能为空'),
  description: z.string().nullable().optional(),
  level: z.enum(['big', 'small']),
  parentId: z.number().int().positive().nullable().optional(),
  parentWeight: z.number().int().nonnegative().optional(),
  targetValue: z.number().int().positive().nullable().optional(),
  currentValue: z.number().int().nonnegative().optional(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  color: z.string().min(1)
})

export type GoalInput = z.infer<typeof goalInputSchema>
