import { http } from './client'
import type { IdeaDTO, IdeaInputDTO } from './types'

export const ideasApi = {
  list: () => http<IdeaDTO[]>('GET', '/api/v1/ideas'),
  create: (input: IdeaInputDTO) => http<IdeaDTO>('POST', '/api/v1/ideas', input),
  update: (id: number, patch: Partial<IdeaInputDTO>) =>
    http<IdeaDTO>('PUT', `/api/v1/ideas/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/ideas/${id}`)
}
