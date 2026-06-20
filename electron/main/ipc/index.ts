import { registerGoalsIpc } from './goals'
import { registerMilestonesIpc } from './milestones'
import { registerTasksIpc } from './tasks'
import { registerPomodoroIpc } from './pomodoro'
import { registerReviewsIpc } from './reviews'
import { registerStatsIpc } from './stats'

export function registerIpc(): void {
  registerGoalsIpc()
  registerMilestonesIpc()
  registerTasksIpc()
  registerPomodoroIpc()
  registerReviewsIpc()
  registerStatsIpc()
}
