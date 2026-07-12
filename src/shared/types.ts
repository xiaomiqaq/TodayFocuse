// 主进程与渲染进程共享的领域类型

export type GoalLevel = 'big' | 'small'
export type GoalStatus = 'active' | 'completed' | 'archived'

export interface Goal {
  id: number
  title: string
  description: string | null
  level: GoalLevel
  parent_id: number | null
  parent_weight: number
  target_value: number | null
  current_value: number
  start_date: string
  end_date: string
  status: GoalStatus
  color: string
  created_at: string
  updated_at: string
  uid: string
  deleted_at: string | null
  // 运行时计算(非 DB 字段)
  progress?: number
  taskCount?: number
  completedTaskCount?: number
  depth?: number
  parent_title?: string | null
  parent_color?: string | null
  childCount?: number
}

export interface Milestone {
  id: number
  goal_id: number
  title: string
  due_date: string | null
  completed: boolean
  sort_order: number
  created_at: string
  uid: string
  deleted_at: string | null
}

export type TaskPriority = 0 | 1 | 2
export type TaskStatus = 'pending' | 'completed' | 'cancelled'
export type RepeatType = 'none' | 'daily' | 'weekdays' | 'weekly'

export interface Task {
  id: number
  title: string
  notes: string | null
  goal_id: number | null
  milestone_id: number | null
  due_date: string | null
  scheduled_date: string | null
  priority: TaskPriority
  status: TaskStatus
  completed_at: string | null
  estimated_pomodoros: number
  actual_pomodoros: number
  parent_increment: number
  repeat_type: RepeatType
  sort_order: number
  created_at: string
  updated_at: string
  uid: string
  deleted_at: string | null
  // 运行时关联
  goal_title?: string | null
  goal_color?: string | null
  completed_today?: boolean
}

export type PomodoroType = 'focus' | 'short_break' | 'long_break'

export interface PomodoroSession {
  id: number
  task_id: number | null
  goal_id: number | null
  started_at: string
  completed_at: string | null
  duration_minutes: number
  type: PomodoroType
  cancelled: boolean
  uid: string
  deleted_at: string | null
}

export interface DailyReview {
  date: string
  mood: number | null
  content: string | null
  updated_at: string
  uid: string
  deleted_at: string | null
}

export interface DailyFocusState {
  task_id: number | null
  is_manual: boolean
}

export interface Idea {
  id: number
  content: string
  color: string
  created_at: string
  updated_at: string
  uid: string
  deleted_at: string | null
}

// 创建/更新载荷
export type IdeaInput = Pick<Idea, 'content' | 'color'>
export type GoalInput = Pick<Goal, 'title' | 'description' | 'level' | 'start_date' | 'end_date' | 'color' | 'parent_id' | 'parent_weight' | 'target_value' | 'current_value'>
export type TaskInput = Partial<Pick<Task, 'title' | 'notes' | 'goal_id' | 'milestone_id' | 'due_date' | 'scheduled_date' | 'priority' | 'estimated_pomodoros' | 'parent_increment' | 'repeat_type'>> & {
  title: string
}
export type PomodoroInput = Pick<PomodoroSession, 'task_id' | 'goal_id' | 'duration_minutes' | 'type'> & {
  completed_at: string
  cancelled?: boolean
}

// IPC API 接口契约
export interface Api {
  goals: {
    list(): Promise<Goal[]>
    create(input: GoalInput): Promise<Goal>
    update(id: number, patch: Partial<GoalInput> & { status?: GoalStatus }): Promise<Goal>
    remove(id: number): Promise<void>
  }
  milestones: {
    list(goalId: number): Promise<Milestone[]>
    create(input: Omit<Milestone, 'id' | 'created_at' | 'completed' | 'sort_order' | 'uid' | 'deleted_at'> & { completed?: boolean; sort_order?: number }): Promise<Milestone>
    update(id: number, patch: Partial<Milestone>): Promise<Milestone>
    remove(id: number): Promise<void>
  }
  tasks: {
    list(filter?: { scheduled_date?: string; goal_id?: number; status?: TaskStatus }): Promise<Task[]>
    create(input: TaskInput): Promise<Task>
    update(id: number, patch: Partial<Task>): Promise<Task>
    remove(id: number): Promise<void>
    reorder(ids: number[]): Promise<void>
    toggleCompletion(taskId: number, dateKey: string): Promise<{ completed: boolean }>
    ensureDailyFocus(date: string): Promise<DailyFocusState>
    setDailyFocus(input: { date: string; task_id: number | null }): Promise<void>
  }
  pomodoro: {
    list(filter?: { from?: string; to?: string }): Promise<PomodoroSession[]>
    save(input: PomodoroInput): Promise<PomodoroSession>
  }
  reviews: {
    get(date: string): Promise<DailyReview | null>
    upsert(input: Partial<DailyReview> & { date: string }): Promise<DailyReview>
  }
  stats: {
    range(from: string, to: string): Promise<{
      focusMinutes: number
      pomodoroCount: number
      taskCompleted: number
      taskCreated: number
      byDay: Array<{ date: string; focus: number; completed: number; created: number }>
    }>
  }
  system: {
    notify(title: string, body: string): Promise<void>
    pomodoroComplete(payload: { taskId: number | null; type: PomodoroType }): Promise<void>
    onPomodoroComplete(cb: (payload: { taskId: number | null; type: PomodoroType }) => void): () => void
  }
  ideas: {
    list(): Promise<Idea[]>
    create(input: IdeaInput): Promise<Idea>
    update(id: number, patch: Partial<IdeaInput>): Promise<Idea>
    remove(id: number): Promise<void>
  }
}

declare global {
  interface Window {
    api: Api
  }
}
