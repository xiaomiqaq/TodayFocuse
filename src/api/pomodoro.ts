import { http } from './client'
import type { PomodoroSessionDTO, PomodoroInputDTO, PomodoroFilterDTO } from './types'

export const pomodoroApi = {
  list: (filter: PomodoroFilterDTO = {}) =>
    http<PomodoroSessionDTO[]>('GET', `/api/v1/pomodoro?${new URLSearchParams(
      Object.entries(filter).filter(([, v]) => v != null) as [string, string][]
    ).toString()}`),
  save: (input: PomodoroInputDTO) =>
    http<PomodoroSessionDTO>('POST', '/api/v1/pomodoro', input)
}
