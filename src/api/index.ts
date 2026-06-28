import { goalsApi } from './goals'

// Phase 1 只暴露 goals。其它领域在 Phase 2 加入。
export const api = {
  goals: goalsApi
}
