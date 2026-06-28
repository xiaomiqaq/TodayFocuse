// HTTP API 返回的对象用 camelCase (匹配 Prisma)
// 与 src/shared/types.ts 里的 legacy Goal (snake_case) 区分

export interface GoalDTO {
  id: number
  title: string
  description: string | null
  level: 'big' | 'small'
  parentId: number | null
  parentWeight: number
  targetValue: number | null
  currentValue: number
  startDate: string
  endDate: string
  status: 'active' | 'completed' | 'archived'
  color: string
  createdAt: string
  updatedAt: string
}

export interface GoalInputDTO {
  title: string
  description?: string | null
  level: 'big' | 'small'
  parentId?: number | null
  parentWeight?: number
  targetValue?: number | null
  currentValue?: number
  startDate: string
  endDate: string
  color: string
}

export interface IdeaDTO {
  id: number
  content: string
  color: string
  createdAt: string
  updatedAt: string
}

export interface IdeaInputDTO {
  content: string
  color?: string
}

export interface MilestoneDTO {
  id: number
  goalId: number
  title: string
  dueDate: string | null
  completed: boolean
  sortOrder: number
  createdAt: string
}

export interface MilestoneInputDTO {
  goalId: number
  title: string
  dueDate?: string | null
  completed?: boolean
  sortOrder?: number
}

export interface ReviewDTO {
  date: string
  mood: number | null
  content: string | null
  updatedAt: string
}

export interface ReviewInputDTO {
  date: string
  mood?: number | null
  content?: string | null
}

export interface TaskDTO {
  id: number
  title: string
  notes: string | null
  goalId: number | null
  milestoneId: number | null
  dueDate: string | null
  scheduledDate: string | null
  priority: number
  status: 'pending' | 'completed' | 'cancelled'
  completedAt: string | null
  estimatedPomodoros: number
  actualPomodoros: number
  parentIncrement: number
  repeatType: 'none' | 'daily' | 'weekdays' | 'weekly'
  sortOrder: number
  createdAt: string
  updatedAt: string
  goalTitle: string | null
  goalColor: string | null
  completedToday: boolean | null
}

export interface TaskInputDTO {
  title: string
  notes?: string | null
  goalId?: number | null
  milestoneId?: number | null
  dueDate?: string | null
  scheduledDate?: string | null
  priority?: 0 | 1 | 2
  estimatedPomodoros?: number
  parentIncrement?: number
  repeatType?: 'none' | 'daily' | 'weekdays' | 'weekly'
  status?: 'pending' | 'completed' | 'cancelled'
  sortOrder?: number
}

export interface TaskFilterDTO {
  scheduledDate?: string
  goalId?: number
  status?: 'pending' | 'completed' | 'cancelled'
}

export interface PomodoroSessionDTO {
  id: number
  taskId: number | null
  goalId: number | null
  startedAt: string
  completedAt: string | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  cancelled: boolean
}

export interface PomodoroInputDTO {
  taskId?: number | null
  goalId?: number | null
  durationMinutes: number
  type: 'focus' | 'short_break' | 'long_break'
  completedAt: string
  cancelled?: boolean
}

export interface PomodoroFilterDTO {
  from?: string
  to?: string
}

export interface StatsRowDTO {
  focusMinutes: number
  pomodoroCount: number
  taskCompleted: number
  taskCreated: number
  byDay: Array<{ date: string; focus: number; completed: number; created: number }>
}
