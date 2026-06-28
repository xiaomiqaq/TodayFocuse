import { http } from './client'
import type { ReviewDTO, ReviewInputDTO } from './types'

export const reviewsApi = {
  get: (date: string) =>
    http<ReviewDTO | null>('GET', `/api/v1/reviews/${date}`),
  upsert: (input: ReviewInputDTO) =>
    http<ReviewDTO>('PUT', '/api/v1/reviews', input)
}
