import { z } from 'zod'

export const ideaInputSchema = z.object({
  content: z.string().min(1, '内容不能为空'),
  color: z.string().optional()
})

export type IdeaInput = z.infer<typeof ideaInputSchema>
