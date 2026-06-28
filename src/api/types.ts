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
