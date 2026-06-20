import { create } from 'zustand'
import type { Goal, GoalInput, Milestone } from '@/lib/types'

interface GoalStore {
  goals: Goal[]
  loading: boolean
  selectedId: number | null
  milestones: Record<number, Milestone[]>
  load: () => Promise<void>
  select: (id: number | null) => void
  add: (input: GoalInput) => Promise<Goal>
  update: (id: number, patch: Partial<GoalInput> & { status?: Goal['status'] }) => Promise<void>
  remove: (id: number) => Promise<void>
  loadMilestones: (goalId: number) => Promise<void>
  addMilestone: (goalId: number, title: string, dueDate?: string | null) => Promise<void>
  toggleMilestone: (m: Milestone) => Promise<void>
  removeMilestone: (id: number) => Promise<void>
  getById: (id: number | null) => Goal | undefined
}

export const useGoalStore = create<GoalStore>((set, get) => ({
  goals: [],
  loading: false,
  selectedId: null,
  milestones: {},

  load: async () => {
    set({ loading: true })
    const goals = await window.api.goals.list()
    set({ goals, loading: false })
  },

  select: (id) => set({ selectedId: id }),

  add: async (input) => {
    const goal = await window.api.goals.create(input)
    set((s) => ({ goals: [goal, ...s.goals] }))
    return goal
  },

  update: async (id, patch) => {
    const goal = await window.api.goals.update(id, patch)
    set((s) => ({ goals: s.goals.map((g) => (g.id === id ? goal : g)) }))
  },

  remove: async (id) => {
    await window.api.goals.remove(id)
    set((s) => ({
      goals: s.goals.filter((g) => g.id !== id),
      selectedId: s.selectedId === id ? null : s.selectedId
    }))
  },

  loadMilestones: async (goalId) => {
    const list = await window.api.milestones.list(goalId)
    set((s) => ({ milestones: { ...s.milestones, [goalId]: list } }))
  },

  addMilestone: async (goalId, title, dueDate) => {
    const m = await window.api.milestones.create({ goal_id: goalId, title, due_date: dueDate ?? null })
    set((s) => ({
      milestones: { ...s.milestones, [goalId]: [...(s.milestones[goalId] ?? []), m] }
    }))
  },

  toggleMilestone: async (m) => {
    const updated = await window.api.milestones.update(m.id, { completed: !m.completed })
    set((s) => ({
      milestones: {
        ...s.milestones,
        [m.goal_id]: (s.milestones[m.goal_id] ?? []).map((x) => (x.id === m.id ? updated : x))
      }
    }))
  },

  removeMilestone: async (id) => {
    await window.api.milestones.remove(id)
    set((s) => {
      const next = { ...s.milestones }
      for (const k of Object.keys(next)) {
        next[Number(k)] = next[Number(k)].filter((x) => x.id !== id)
      }
      return { milestones: next }
    })
  },

  getById: (id) => (id == null ? undefined : get().goals.find((g) => g.id === id))
}))
