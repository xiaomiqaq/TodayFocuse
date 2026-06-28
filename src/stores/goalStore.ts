import { create } from 'zustand'
import type { Goal, GoalInput, Milestone } from '@/lib/types'
import { api } from '@/api'
import { dtoToLegacyGoal, legacyInputToDTO, stripUndefined, dtoToLegacyMilestone } from '@/api/adapter'

interface GoalStore {
  goals: Goal[]
  loading: boolean
  milestones: Record<number, Milestone[]>
  load: () => Promise<void>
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
  milestones: {},

  load: async () => {
    set({ loading: true })
    const dtos = await api.goals.list()
    set({ goals: dtos.map(dtoToLegacyGoal), loading: false })
  },

  add: async (input) => {
    const dto = await api.goals.create(legacyInputToDTO(input))
    const goal = dtoToLegacyGoal(dto)
    set((s) => ({ goals: [goal, ...s.goals] }))
    return goal
  },

  update: async (id, patch) => {
    const dtoPatch = stripUndefined(legacyInputToDTO({ ...({} as GoalInput), ...patch }))
    if (patch.status !== undefined) (dtoPatch as { status?: string }).status = patch.status
    const dto = await api.goals.update(id, dtoPatch)
    set((s) => ({ goals: s.goals.map((g) => (g.id === id ? dtoToLegacyGoal(dto) : g)) }))
  },

  remove: async (id) => {
    await api.goals.remove(id)
    set((s) => ({ goals: s.goals.filter((g) => g.id !== id) }))
  },

  loadMilestones: async (goalId) => {
    const dtos = await api.milestones.list(goalId)
    set((s) => ({ milestones: { ...s.milestones, [goalId]: dtos.map(dtoToLegacyMilestone) } }))
  },

  addMilestone: async (goalId, title, dueDate) => {
    const dto = await api.milestones.create({ goalId, title, dueDate: dueDate ?? null })
    const m = dtoToLegacyMilestone(dto)
    set((s) => ({
      milestones: { ...s.milestones, [goalId]: [...(s.milestones[goalId] ?? []), m] }
    }))
  },

  toggleMilestone: async (m) => {
    const dto = await api.milestones.update(m.id, { completed: !m.completed })
    const updated = dtoToLegacyMilestone(dto)
    set((s) => ({
      milestones: {
        ...s.milestones,
        [m.goal_id]: (s.milestones[m.goal_id] ?? []).map((x) => (x.id === m.id ? updated : x))
      }
    }))
  },

  removeMilestone: async (id) => {
    await api.milestones.remove(id)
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
