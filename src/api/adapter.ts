import type { GoalDTO, GoalInputDTO } from './types'
import type { Goal, GoalInput } from '@/lib/types'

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
