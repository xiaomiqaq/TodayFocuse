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
