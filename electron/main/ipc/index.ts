import { registerGoalsIpc } from './goals'
import { registerMilestonesIpc } from './milestones'
import { registerTasksIpc } from './tasks'
import { registerPomodoroIpc } from './pomodoro'
import { registerReviewsIpc } from './reviews'
import { registerStatsIpc } from './stats'
import { registerIdeasIpc } from './ideas'

export function registerIpc(): void {
  registerGoalsIpc()
  registerMilestonesIpc()
  registerTasksIpc()
  registerPomodoroIpc()
  registerReviewsIpc()
  registerStatsIpc()
  registerIdeasIpc()
}
