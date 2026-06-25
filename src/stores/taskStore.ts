import { create } from 'zustand'
import type { Task, TaskInput } from '@/lib/types'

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
    const items = await window.api.tasks.list({ scheduled_date: today })
    set({ today: items, loading: false })
    try {
      const focus = await window.api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.task_id, focusIsManual: focus.is_manual })
    } catch {
      set({ focusTaskId: null, focusIsManual: false })
    }
  },

  loadByGoal: async (goalId) => {
    const items = await window.api.tasks.list({ goal_id: goalId })
    set((s) => ({ byGoal: { ...s.byGoal, [goalId]: items } }))
  },

  addTask: async (input) => {
    const task = await window.api.tasks.create(input)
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
    const updated = await window.api.tasks.update(id, patch)
    set((s) => ({ today: s.today.map((t) => (t.id === id ? updated : t)) }))
    if (updated.goal_id && get().byGoal[updated.goal_id]) {
      await get().loadByGoal(updated.goal_id)
    }
    await get().refreshFocus()
  },

  removeTask: async (id) => {
    await window.api.tasks.remove(id)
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
      const { completed } = await window.api.tasks.toggleCompletion(task.id, today)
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
    await window.api.tasks.reorder(ids)
  },

  setFocusTask: async (taskId) => {
    const today = todayStr()
    await window.api.tasks.setDailyFocus({ date: today, task_id: taskId })
    set({ focusTaskId: taskId, focusIsManual: true })
  },

  refreshFocus: async () => {
    const today = todayStr()
    try {
      const focus = await window.api.tasks.ensureDailyFocus(today)
      set({ focusTaskId: focus.task_id, focusIsManual: focus.is_manual })
    } catch {
      /* ignore */
    }
  }
}))
