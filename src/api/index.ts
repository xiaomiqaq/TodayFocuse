import { goalsApi } from './goals'
import { ideasApi } from './ideas'
import { milestonesApi } from './milestones'
import { reviewsApi } from './reviews'
import { tasksApi } from './tasks'
import { pomodoroApi } from './pomodoro'
import { statsApi } from './stats'

export const api = {
  goals: goalsApi,
  ideas: ideasApi,
  milestones: milestonesApi,
  reviews: reviewsApi,
  tasks: tasksApi,
  pomodoro: pomodoroApi,
  stats: statsApi
}
