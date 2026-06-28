import { http } from './client'
import type { GoalDTO, GoalInputDTO } from './types'

export const goalsApi = {
  list: () => http<GoalDTO[]>('GET', '/api/v1/goals'),
  create: (input: GoalInputDTO) => http<GoalDTO>('POST', '/api/v1/goals', input),
  update: (id: number, patch: Partial<GoalInputDTO>) =>
    http<GoalDTO>('PUT', `/api/v1/goals/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/goals/${id}`)
}
