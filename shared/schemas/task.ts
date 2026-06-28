import { z } from 'zod'

export const taskInputSchema = z.object({
  title: z.string().min(1, '标题不能为空'),
  notes: z.string().nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  milestoneId: z.number().int().positive().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  scheduledDate: z.string().nullable().optional(),
  priority: z.union([z.literal(0), z.literal(1), z.literal(2)]).optional(),
  estimatedPomodoros: z.number().int().nonnegative().optional(),
  parentIncrement: z.number().int().nonnegative().optional(),
  repeatType: z.enum(['none', 'daily', 'weekdays', 'weekly']).optional(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional(),
  sortOrder: z.number().int().optional()
})

export type TaskInput = z.infer<typeof taskInputSchema>

export const taskFilterSchema = z.object({
  scheduledDate: z.string().optional(),
  goalId: z.number().int().positive().optional(),
  status: z.enum(['pending', 'completed', 'cancelled']).optional()
})

export type TaskFilter = z.infer<typeof taskFilterSchema>
