import { http } from './client'
import type { MilestoneDTO, MilestoneInputDTO } from './types'

export const milestonesApi = {
  list: (goalId: number) =>
    http<MilestoneDTO[]>('GET', `/api/v1/goals/${goalId}/milestones`),
  create: (input: MilestoneInputDTO) =>
    http<MilestoneDTO>('POST', '/api/v1/milestones', input),
  update: (id: number, patch: Partial<MilestoneInputDTO>) =>
    http<MilestoneDTO>('PUT', `/api/v1/milestones/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/milestones/${id}`)
}
