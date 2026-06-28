import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Flag, Target, ChevronRight, CornerDownRight } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { cn } from '@/lib/utils'
import type { Goal } from '@/lib/types'

export function GoalsListPage() {
  const navigate = useNavigate()
  const { goals, load } = useGoalStore()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogParentId, setDialogParentId] = useState<number | null>(null)
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())

  useEffect(() => {
    load()
  }, [])

  // 顶层目标 = 没有父目标的(不管 level 字段,基于 parent_id 判定更鲁棒)
  const topGoals = useMemo(() => goals.filter((g) => g.parent_id == null), [goals])
  const childrenOf = useMemo(() => {
    const map = new Map<number, Goal[]>()
    for (const g of goals) {
      if (g.parent_id == null) continue
      const arr = map.get(g.parent_id) ?? []
      arr.push(g)
      map.set(g.parent_id, arr)
    }
    return map
  }, [goals])

  // 首次加载后,默认展开所有有子目标的节点
  useEffect(() => {
    if (topGoals.length === 0) return
    setExpanded((prev) => {
      if (prev.size > 0) return prev
      const next = new Set<number>()
      for (const g of goals) {
        if (childrenOf.has(g.id)) next.add(g.id)
      }
      return next
    })
  }, [topGoals.length])

  const toggle = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openAddChild = (parentId: number) => {
    setDialogParentId(parentId)
    setDialogOpen(true)
    setExpanded((prev) => new Set(prev).add(parentId))
  }

  const openAddTop = () => {
    setDialogParentId(null)
    setDialogOpen(true)
  }

  const renderNode = (g: Goal, depth: number): React.ReactNode => {
    const children = childrenOf.get(g.id) ?? []
    const isOpen = expanded.has(g.id)
    const hasChildren = children.length > 0
    return (
      <div key={g.id} className={cn(depth > 0 && 'mt-0.5')}>
        <div
          className={cn(
            'group flex items-center gap-2 rounded-xl hover:bg-surface-2/60 transition-colors pr-2',
            depth > 0 && 'pl-2'
          )}
          style={depth > 0 ? { marginLeft: depth * 20 } : undefined}
        >
          {depth > 0 && (
            <CornerDownRight size={12} className="text-muted/40 shrink-0" />
          )}
          <button
            className={cn(
              'w-6 h-6 flex items-center justify-center rounded-md shrink-0 transition-colors',
              hasChildren
                ? 'text-muted hover:text-fg hover:bg-surface-2'
                : 'text-muted/30 cursor-default'
            )}
            onClick={() => hasChildren && toggle(g.id)}
          >
            <ChevronRight size={14} className={cn('transition-transform', isOpen && 'rotate-90')} />
          </button>
          <button
            onClick={() => navigate(`/goals/${g.id}`)}
            className="flex-1 flex items-center gap-3 py-2 text-left min-w-0"
          >
            <ProgressRing
              value={g.progress ?? 0}
              size={depth === 0 ? 36 : 26}
              stroke={depth === 0 ? 4 : 3}
              color={g.color}
            >
              <span className={cn('font-bold', depth === 0 ? 'text-[9px]' : 'text-[8px]')}>
                {g.progress ?? 0}
              </span>
            </ProgressRing>
            <div className="flex-1 min-w-0">
              <div className={cn('truncate', depth === 0 ? 'text-sm font-semibold' : 'text-sm')}>
                {g.title}
              </div>
              <div className="text-[11px] text-muted flex items-center gap-1.5">
                {hasChildren ? (
                  <span className="flex items-center gap-0.5">
                    <Target size={10} /> {children.length} 子目标
                  </span>
                ) : depth === 0 ? (
                  <span className="text-muted/60">hover 后 + 添加子目标</span>
                ) : null}
                {(hasChildren || depth === 0) && <span>·</span>}
                <span>{g.end_date.slice(5)}</span>
                {g.target_value != null && g.target_value > 0 && (
                  <>
                    <span>·</span>
                    <span className="tabular-nums">{g.current_value}/{g.target_value}</span>
                  </>
                )}
              </div>
            </div>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); openAddChild(g.id) }}
            className="opacity-0 group-hover:opacity-100 transition-opacity w-7 h-7 rounded-md flex items-center justify-center text-muted hover:text-accent hover:bg-surface-2 shrink-0"
            title="添加子目标"
          >
            <Plus size={14} />
          </button>
        </div>

        {hasChildren && isOpen && (
          <div className={cn('mt-0.5 mb-1 space-y-0.5')} style={{ marginLeft: depth * 20 + 8 }}>
            <div className="ml-3 pl-3 border-l border-border/40 space-y-0.5">
              {children.map((c) => renderNode(c, depth + 1))}
              <button
                onClick={() => openAddChild(g.id)}
                className="w-full flex items-center gap-2 py-1.5 pr-3 pl-2 rounded-lg text-[11px] text-muted hover:text-accent transition-colors text-left"
              >
                <Plus size={11} />
                添加子目标
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">目标</div>
          <h1 className="text-3xl font-bold tracking-tight">全部目标</h1>
        </div>
        <button className="btn-primary" onClick={openAddTop}>
          <Plus size={15} /> 新建目标
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        {topGoals.length === 0 ? (
          <Empty
            icon={<Flag size={20} />}
            title="还没有目标"
            hint="把愿望变成目标,再拆解成可执行的子目标"
            action={<button className="btn-primary" onClick={openAddTop}>
              <Plus size={15} /> 创建目标
            </button>}
          />
        ) : (
          <div className="card !rounded-2xl p-2 max-w-3xl mx-auto">
            {topGoals.map((g) => renderNode(g, 0))}
          </div>
        )}
      </div>

      <GoalDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        defaultParentId={dialogParentId}
      />
    </div>
  )
}
