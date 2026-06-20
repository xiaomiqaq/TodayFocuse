import { create } from 'zustand'
import type { Task, TaskInput } from '@/lib/types'

interface TaskStore {
  today: Task[]
  byGoal: Record<number, Task[]>
  loading: boolean
  loadToday: () => Promise<void>
  loadByGoal: (goalId: number) => Promise<void>
  addTask: (input: TaskInput) => Promise<Task>
  updateTask: (id: number, patch: Partial<Task>) => Promise<void>
  removeTask: (id: number) => Promise<void>
  toggleComplete: (task: Task) => Promise<void>
  reorder: (ids: number[]) => Promise<void>
}

export const useTaskStore = create<TaskStore>((set, get) => ({
  today: [],
  byGoal: {},
  loading: false,

  loadToday: async () => {
    const today = new Date().toISOString().slice(0, 10)
    set({ loading: true })
    const items = await window.api.tasks.list({ scheduled_date: today })
    set({ today: items, loading: false })
  },

  loadByGoal: async (goalId) => {
    const items = await window.api.tasks.list({ goal_id: goalId })
    set((s) => ({ byGoal: { ...s.byGoal, [goalId]: items } }))
  },

  addTask: async (input) => {
    const task = await window.api.tasks.create(input)
    const today = new Date().toISOString().slice(0, 10)
    if (task.scheduled_date === today) {
      set((s) => ({ today: [task, ...s.today] }))
    } else if (task.repeat_type !== 'none') {
      // 重复任务:重新拉取今日列表以包含适用的任务
      await get().loadToday()
    }
    // 刷新关联目标的缓存
    if (task.goal_id && get().byGoal[task.goal_id]) {
      await get().loadByGoal(task.goal_id)
    }
    return task
  },

  updateTask: async (id, patch) => {
    const updated = await window.api.tasks.update(id, patch)
    set((s) => ({ today: s.today.map((t) => (t.id === id ? updated : t)) }))
    if (updated.goal_id && get().byGoal[updated.goal_id]) {
      await get().loadByGoal(updated.goal_id)
    }
  },

  removeTask: async (id) => {
    await window.api.tasks.remove(id)
    set((s) => {
      const byGoal: Record<number, Task[]> = {}
      for (const [gid, list] of Object.entries(s.byGoal)) {
        byGoal[Number(gid)] = list.filter((t) => t.id !== id)
      }
      return { today: s.today.filter((t) => t.id !== id), byGoal }
    })
  },

  toggleComplete: async (task) => {
    // 重复任务:按日完成记录切换;非重复任务:切换 status
    if (task.repeat_type !== 'none') {
      const today = new Date().toISOString().slice(0, 10)
      const { completed } = await window.api.tasks.toggleCompletion(task.id, today)
      set((s) => ({
        today: s.today.map((t) => (t.id === task.id ? { ...t, completed_today: completed } : t))
      }))
      return
    }
    const next = task.status === 'completed' ? 'pending' : 'completed'
    await get().updateTask(task.id, { status: next })
  },

  reorder: async (ids) => {
    await window.api.tasks.reorder(ids)
  }
}))
