import type { GoalDTO, GoalInputDTO, IdeaDTO, IdeaInputDTO, MilestoneDTO, MilestoneInputDTO, ReviewDTO, ReviewInputDTO, TaskDTO, TaskInputDTO, PomodoroSessionDTO, PomodoroInputDTO } from './types'
import type { Goal, GoalInput, Idea, IdeaInput, Milestone, DailyReview, Task, TaskInput, PomodoroSession, PomodoroInput } from '@/lib/types'

// Phase 1 临时桥接:服务端 DTO (camelCase) ↔ 渲染端 legacy 类型 (snake_case)
// Phase 2 全部领域切完后,renderer 改用 camelCase,删除此文件。

export function dtoToLegacyGoal(d: GoalDTO): Goal {
  return {
    id: d.id,
    title: d.title,
    description: d.description,
    level: d.level,
    parent_id: d.parentId,
    parent_weight: d.parentWeight,
    target_value: d.targetValue,
    current_value: d.currentValue,
    start_date: d.startDate,
    end_date: d.endDate,
    status: d.status,
    color: d.color,
    created_at: d.createdAt,
    updated_at: d.updatedAt,
    progress: 0,
    taskCount: 0,
    completedTaskCount: 0,
    childCount: 0,
    parent_title: null,
    parent_color: null
  }
}

export function legacyInputToDTO(input: GoalInput): GoalInputDTO {
  return {
    title: input.title,
    description: input.description,
    level: input.level,
    parentId: input.parent_id ?? null,
    parentWeight: input.parent_weight,
    targetValue: input.target_value ?? null,
    currentValue: input.current_value,
    startDate: input.start_date,
    endDate: input.end_date,
    color: input.color
  }
}

// 清除值为 undefined 的 key,这样 PUT 时只发送真正要更新的字段
export function stripUndefined<T>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (v !== undefined) result[k] = v
  }
  return result as Partial<T>
}

export function dtoToLegacyIdea(d: IdeaDTO): Idea {
  return {
    id: d.id,
    content: d.content,
    color: d.color,
    created_at: d.createdAt,
    updated_at: d.updatedAt
  }
}

export function legacyInputToIdeaDTO(input: Partial<IdeaInput>): Partial<IdeaInputDTO> {
  const out: Partial<IdeaInputDTO> = {}
  if (input.content !== undefined) out.content = input.content
  if (input.color !== undefined) out.color = input.color
  return out
}

export function dtoToLegacyMilestone(m: MilestoneDTO): Milestone {
  return {
    id: m.id,
    goal_id: m.goalId,
    title: m.title,
    due_date: m.dueDate,
    completed: m.completed,
    sort_order: m.sortOrder,
    created_at: m.createdAt
  }
}

export function legacyInputToMilestoneDTO(
  input: Partial<Milestone> & { goal_id?: number; title?: string }
): MilestoneInputDTO {
  const out: MilestoneInputDTO = {
    goalId: input.goal_id ?? 0,
    title: input.title ?? ''
  }
  if (input.due_date !== undefined) out.dueDate = input.due_date
  if (input.completed !== undefined) out.completed = input.completed
  if (input.sort_order !== undefined) out.sortOrder = input.sort_order
  return out
}

export function dtoToLegacyReview(r: ReviewDTO): DailyReview {
  return {
    date: r.date,
    mood: r.mood,
    content: r.content,
    updated_at: r.updatedAt
  }
}

export function legacyInputToReviewDTO(
  input: Partial<DailyReview> & { date: string }
): ReviewInputDTO {
  const out: ReviewInputDTO = { date: input.date }
  if (input.mood !== undefined) out.mood = input.mood
  if (input.content !== undefined) out.content = input.content
  return out
}

export function dtoToLegacyTask(t: TaskDTO): Task {
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    goal_id: t.goalId,
    milestone_id: t.milestoneId,
    due_date: t.dueDate,
    scheduled_date: t.scheduledDate,
    priority: t.priority as Task['priority'],
    status: t.status as Task['status'],
    completed_at: t.completedAt,
    estimated_pomodoros: t.estimatedPomodoros,
    actual_pomodoros: t.actualPomodoros,
    parent_increment: t.parentIncrement,
    repeat_type: t.repeatType as Task['repeat_type'],
    sort_order: t.sortOrder,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
    goal_title: t.goalTitle,
    goal_color: t.goalColor,
    completed_today: t.completedToday ?? undefined
  }
}

export function legacyInputToTaskDTO(input: Partial<TaskInput>): Partial<TaskInputDTO> {
  const out: Partial<TaskInputDTO> = {}
  if (input.title !== undefined) out.title = input.title
  if (input.notes !== undefined) out.notes = input.notes
  if (input.goal_id !== undefined) out.goalId = input.goal_id
  if (input.milestone_id !== undefined) out.milestoneId = input.milestone_id
  if (input.due_date !== undefined) out.dueDate = input.due_date
  if (input.scheduled_date !== undefined) out.scheduledDate = input.scheduled_date
  if (input.priority !== undefined) out.priority = input.priority
  if (input.estimated_pomodoros !== undefined) out.estimatedPomodoros = input.estimated_pomodoros
  if (input.parent_increment !== undefined) out.parentIncrement = input.parent_increment
  if (input.repeat_type !== undefined) out.repeatType = input.repeat_type
  return out
}

export function dtoToLegacyPomodoro(p: PomodoroSessionDTO): PomodoroSession {
  return {
    id: p.id,
    task_id: p.taskId,
    goal_id: p.goalId,
    started_at: p.startedAt,
    completed_at: p.completedAt,
    duration_minutes: p.durationMinutes,
    type: p.type,
    cancelled: p.cancelled
  }
}

export function legacyInputToPomodoroDTO(input: PomodoroInput): PomodoroInputDTO {
  const out: PomodoroInputDTO = {
    durationMinutes: input.duration_minutes,
    type: input.type,
    completedAt: input.completed_at
  }
  if (input.task_id !== undefined) out.taskId = input.task_id
  if (input.goal_id !== undefined) out.goalId = input.goal_id
  if (input.cancelled !== undefined) out.cancelled = input.cancelled
  return out
}
