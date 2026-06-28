import { http } from './client'
import type { TaskDTO, TaskInputDTO, TaskFilterDTO } from './types'

export const tasksApi = {
  list: (filter: TaskFilterDTO = {}) =>
    http<TaskDTO[]>('GET', `/api/v1/tasks?${new URLSearchParams(
      Object.entries(filter).filter(([, v]) => v != null) as [string, string][]
    ).toString()}`),
  create: (input: TaskInputDTO) => http<TaskDTO>('POST', '/api/v1/tasks', input),
  update: (id: number, patch: Partial<TaskInputDTO>) =>
    http<TaskDTO>('PUT', `/api/v1/tasks/${id}`, patch),
  remove: (id: number) => http<void>('DELETE', `/api/v1/tasks/${id}`),
  reorder: (ids: number[]) => http<{ ok: boolean }>('POST', '/api/v1/tasks/reorder', { ids }),
  toggleCompletion: (taskId: number, dateKey: string) =>
    http<{ completed: boolean }>('POST', `/api/v1/tasks/${taskId}/toggle-completion`, { dateKey }),
  ensureDailyFocus: (date: string) =>
    http<{ taskId: number | null; isManual: boolean }>('GET', `/api/v1/daily-focus/${date}`),
  setDailyFocus: (input: { date: string; taskId: number | null }) =>
    http<{ ok: boolean }>('PUT', '/api/v1/daily-focus', input)
}
