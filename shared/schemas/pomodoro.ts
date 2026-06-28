import { z } from 'zod'

export const pomodoroInputSchema = z.object({
  taskId: z.number().int().positive().nullable().optional(),
  goalId: z.number().int().positive().nullable().optional(),
  durationMinutes: z.number().int().positive(),
  type: z.enum(['focus', 'short_break', 'long_break']),
  completedAt: z.string(),
  cancelled: z.boolean().optional()
})

export type PomodoroInput = z.infer<typeof pomodoroInputSchema>

export const pomodoroFilterSchema = z.object({
  from: z.string().optional(),
  to: z.string().optional()
})

export type PomodoroFilter = z.infer<typeof pomodoroFilterSchema>
