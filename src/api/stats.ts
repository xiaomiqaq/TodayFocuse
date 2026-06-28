import { http } from './client'
import type { StatsRowDTO } from './types'

export const statsApi = {
  range: (from: string, to: string) =>
    http<StatsRowDTO>('GET', `/api/v1/stats?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
}
