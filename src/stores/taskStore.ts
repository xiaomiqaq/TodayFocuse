import { create } from 'zustand'
import type { Task, TaskInput } from '@/lib/types'
import { api } from '@/api'
import type { TaskInputDTO } from '@/api/types'
import { dtoToLegacyTask, legacyInputToTaskDTO, stripUndefined } from '@/api/adapter'

interface TaskStore {
  today: Task[]
  byGoal: Record<number, Task[]>
  loading: boolean
  focusTaskId: number | null
  focusIsManual: boolean
  loadToday: () => Promise<void>
  loadByGoal: (goalId: number) => Promise<void>
  addTask: (input: TaskInput) => Promise<Task>
  updateTask: (id: number, patch: Partial<Task>) => Promise<void>
  removeTask: (id: number) => Promise<void>
  toggleComplete: (task: Task) => Promise<void>
  reorder: (ids: number[]) => Promise<void>
  setFocusTask: (taskId: number | null) => Promise<void>
  refreshFocus: () => Promise<void>
}

const todayStr = () => new Date().toISOString().slice(0, 10)

export const useTaskStore = create<TaskStore>((set, get) => ({
  today: [],
  byGoal: {},
  loading: false,
  focusTaskId: null,
  focusIsManual: false,

  loadToday: async () => {
    const today = todayStr()
    set({ loading: true })
    const dtos = await api.tasks.list({ scheduledDate: today })
    const items = dtos.map(dtoToLegacyTask)
    set({ today: items, loading: false })
    try {
      const focus = await api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.taskId, focusIsManual: focus.isManual })
    } catch {
      set({ focusTaskId: null, focusIsManual: false })
    }
  },

  loadByGoal: async (goalId) => {
    const dtos = await api.tasks.list({ goalId })
    set((s) => ({ byGoal: { ...s.byGoal, [goalId]: dtos.map(dtoToLegacyTask) } }))
  },

  addTask: async (input) => {
    const dto = await api.tasks.create(legacyInputToTaskDTO(input) as TaskInputDTO)
    const task = dtoToLegacyTask(dto)
    const today = todayStr()
    if (task.scheduled_date === today) {
      set((s) => ({ today: [task, ...s.today] }))
    } else if (task.repeat_type !== 'none') {
      await get().loadToday()
      return task
    }
    if (task.goal_id && get().byGoal[task.goal_id]) {
      await get().loadByGoal(task.goal_id)
    }
    if (task.scheduled_date === today) {
      await get().refreshFocus()
    }
    return task
  },

  updateTask: async (id, patch) => {
    const dtoPatch = stripUndefined(legacyInputToTaskDTO(patch))
    if (patch.status !== undefined) (dtoPatch as { status?: string }).status = patch.status
    const dto = await api.tasks.update(id, dtoPatch)
    const updated = dtoToLegacyTask(dto)
    set((s) => ({ today: s.today.map((t) => (t.id === id ? updated : t)) }))
    if (updated.goal_id && get().byGoal[updated.goal_id]) {
      await get().loadByGoal(updated.goal_id)
    }
    await get().refreshFocus()
  },

  removeTask: async (id) => {
    await api.tasks.remove(id)
    set((s) => {
      const byGoal: Record<number, Task[]> = {}
      for (const [gid, list] of Object.entries(s.byGoal)) {
        byGoal[Number(gid)] = list.filter((t) => t.id !== id)
      }
      const nextFocus = s.focusTaskId === id ? null : s.focusTaskId
      return {
        today: s.today.filter((t) => t.id !== id),
        byGoal,
        focusTaskId: nextFocus
      }
    })
    await get().refreshFocus()
  },

  toggleComplete: async (task) => {
    if (task.repeat_type !== 'none') {
      const today = todayStr()
      const { completed } = await api.tasks.toggleCompletion(task.id, today)
      set((s) => ({
        today: s.today.map((t) => (t.id === task.id ? { ...t, completed_today: completed } : t))
      }))
      await get().refreshFocus()
      return
    }
    const next = task.status === 'completed' ? 'pending' : 'completed'
    await get().updateTask(task.id, { status: next })
  },

  reorder: async (ids) => {
    await api.tasks.reorder(ids)
  },

  setFocusTask: async (taskId) => {
    const today = todayStr()
    await api.tasks.setDailyFocus({ date: today, taskId })
    set({ focusTaskId: taskId, focusIsManual: true })
  },

  refreshFocus: async () => {
    const today = todayStr()
    try {
      const focus = await api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.taskId, focusIsManual: focus.isManual })
    } catch {
      /* ignore */
    }
  }
}))
