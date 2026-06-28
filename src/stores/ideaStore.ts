import { create } from 'zustand'
import type { Idea, IdeaInput } from '@/lib/types'
import { api } from '@/api'
import { dtoToLegacyIdea, legacyInputToIdeaDTO, stripUndefined } from '@/api/adapter'

interface IdeaStore {
  ideas: Idea[]
  loading: boolean
  load: () => Promise<void>
  add: (input: IdeaInput) => Promise<Idea>
  update: (id: number, patch: Partial<IdeaInput>) => Promise<void>
  remove: (id: number) => Promise<void>
  getById: (id: number | null) => Idea | undefined
}

const IDEA_COLORS = [
  '#6366f1', '#ec4899', '#f59e0b', '#10b981',
  '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'
]

export const randomIdeaColor = (): string => IDEA_COLORS[Math.floor(Math.random() * IDEA_COLORS.length)]

export const useIdeaStore = create<IdeaStore>((set, get) => ({
  ideas: [],
  loading: false,

  load: async () => {
    set({ loading: true })
    const dtos = await api.ideas.list()
    set({ ideas: dtos.map(dtoToLegacyIdea), loading: false })
  },

  add: async (input) => {
    const dto = await api.ideas.create(legacyInputToIdeaDTO(input))
    const idea = dtoToLegacyIdea(dto)
    set((s) => ({ ideas: [idea, ...s.ideas] }))
    return idea
  },

  update: async (id, patch) => {
    const dtoPatch = stripUndefined(legacyInputToIdeaDTO({ content: '', ...patch } as IdeaInput))
    const dto = await api.ideas.update(id, dtoPatch)
    set((s) => ({ ideas: s.ideas.map((i) => (i.id === id ? dtoToLegacyIdea(dto) : i)) }))
  },

  remove: async (id) => {
    await api.ideas.remove(id)
    set((s) => ({ ideas: s.ideas.filter((i) => i.id !== id) }))
  },

  getById: (id) => (id == null ? undefined : get().ideas.find((i) => i.id === id))
}))
