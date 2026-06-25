import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Flag, Target } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'

export function GoalsListPage() {
  const navigate = useNavigate()
  const { goals, load } = useGoalStore()
  const [dialogOpen, setDialogOpen] = useState(false)

  useEffect(() => {
    load()
  }, [])

  const bigGoals = goals.filter((g) => g.level === 'big')

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">目标</div>
          <h1 className="text-3xl font-bold tracking-tight">大目标</h1>
        </div>
        <button className="btn-primary" onClick={() => setDialogOpen(true)}>
          <Plus size={15} /> 新建大目标
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        {bigGoals.length === 0 ? (
          <Empty
            icon={<Flag size={20} />}
            title="还没有大目标"
            hint="把愿望变成大目标,再拆解成可执行的小目标"
            action={<button className="btn-primary" onClick={() => setDialogOpen(true)}>
              <Plus size={15} /> 创建大目标
            </button>}
          />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
            {bigGoals.map((g) => {
              const childCount = goals.filter((x) => x.parent_id === g.id).length
              return (
                <button
                  key={g.id}
                  onClick={() => navigate(`/goals/${g.id}`)}
                  className="card !rounded-xl p-4 text-left transition-all hover:shadow-soft-lg hover:-translate-y-0.5 flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <ProgressRing value={g.progress ?? 0} size={48} stroke={5} color={g.color}>
                      <span className="text-[11px] font-bold">{g.progress ?? 0}</span>
                    </ProgressRing>
                    <div className="flex-1 min-w-0">
                      <div className="text-base font-semibold truncate">{g.title}</div>
                      <div className="text-[11px] text-muted mt-0.5 line-clamp-2">
                        {g.description || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted pt-2 border-t border-border flex-wrap">
                    <span className="flex items-center gap-1">
                      <Target size={10} /> {childCount} 小目标
                    </span>
                    <span>·</span>
                    <span>{g.end_date.slice(5)}</span>
                    {g.target_value != null && g.target_value > 0 && (
                      <>
                        <span>·</span>
                        <span className="tabular-nums">{g.current_value}/{g.target_value}</span>
                      </>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      <GoalDialog open={dialogOpen} onClose={() => setDialogOpen(false)} />
    </div>
  )
}
