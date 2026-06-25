import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Plus, Flag, Trash2, Calendar, Check, Target, ListChecks, CornerDownRight, ChevronLeft } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { useTaskStore } from '@/stores/taskStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { TaskItem } from '@/components/tasks/TaskItem'
import { cn } from '@/lib/utils'
import type { Goal } from '@/lib/types'

export function GoalDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const goalId = Number(id)

  const { goals, load, milestones, loadMilestones, addMilestone, toggleMilestone, removeMilestone, remove, update, getById } = useGoalStore()
  const loadByGoal = useTaskStore((s) => s.loadByGoal)
  const byGoal = useTaskStore((s) => s.byGoal)

  const [goalDialogOpen, setGoalDialogOpen] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [dialogParentId, setDialogParentId] = useState<number | null>(null)
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [newMilestone, setNewMilestone] = useState('')

  useEffect(() => {
    load()
  }, [])

  const selected = getById(goalId)

  useEffect(() => {
    if (selected) {
      loadMilestones(selected.id)
      loadByGoal(selected.id)
    }
  }, [selected?.id])

  const selectedMilestones = selected ? milestones[selected.id] ?? [] : []
  const selectedTasks = selected ? byGoal[selected.id] ?? [] : []
  const childGoals = useMemo(
    () => goals.filter((g) => g.parent_id === goalId),
    [goals, goalId]
  )
  const parentGoal = selected?.parent_id ? getById(selected.parent_id) : undefined

  const onAddMilestone = async () => {
    if (!selected || !newMilestone.trim()) return
    await addMilestone(selected.id, newMilestone.trim())
    setNewMilestone('')
  }

  if (!selected) {
    return (
      <div className="h-full flex items-center justify-center">
        <Empty
          icon={<Flag size={20} />}
          title="目标不存在"
          hint="可能已被删除"
          action={<button className="btn-primary" onClick={() => navigate('/goals')}>返回列表</button>}
        />
      </div>
    )
  }

  const isBig = selected.level === 'big'

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-6 pb-2">
        <button
          onClick={() => navigate(parentGoal ? `/goals/${parentGoal.id}` : '/goals')}
          className="flex items-center gap-1.5 text-xs text-muted hover:text-fg transition-colors"
        >
          <ChevronLeft size={14} />
          {parentGoal ? parentGoal.title : '全部大目标'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="max-w-3xl mx-auto space-y-4">
          {/* 头部卡片 */}
          <div className="card p-5">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selected.color }} />
                <span className="text-[10px] uppercase tracking-wider text-muted font-bold">
                  {isBig ? '大目标' : '小目标'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  className="btn-ghost text-xs"
                  onClick={() => { setEditingGoal(selected); setDialogParentId(null); setGoalDialogOpen(true) }}
                >
                  编辑
                </button>
                <button
                  className="btn-ghost !p-1.5 text-muted hover:!text-danger"
                  onClick={() => {
                    if (confirm('确定删除此目标?')) {
                      remove(selected.id).then(() => navigate('/goals'))
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <h2 className="text-xl font-bold mb-1">{selected.title}</h2>
            {selected.description && (
              <p className="text-sm text-muted mb-3">{selected.description}</p>
            )}
            <div className="flex items-center gap-3 text-xs text-muted mb-4 flex-wrap">
              <span className="flex items-center gap-1"><Calendar size={12} /> {selected.start_date.slice(5)} - {selected.end_date.slice(5)}</span>
              {!isBig && (
                <span className="flex items-center gap-1"><ListChecks size={12} /> {selected.completedTaskCount ?? 0}/{selected.taskCount ?? 0} 任务</span>
              )}
              {isBig && (
                <span className="flex items-center gap-1"><Target size={12} /> {childGoals.length} 小目标</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              <ProgressRing value={selected.progress ?? 0} size={64} stroke={6} color={selected.color}>
                <span className="text-base font-bold">{selected.progress ?? 0}%</span>
              </ProgressRing>
              {selected.target_value != null && selected.target_value > 0 ? (
                <div className="flex-1">
                  <div className="text-2xl font-bold tabular-nums">
                    <span className="text-fg">{selected.current_value}</span>
                    <span className="text-muted text-base font-normal"> / {selected.target_value}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {[1, 5, 10].map((n) => (
                      <button
                        key={n}
                        className="btn-outline !py-1 !px-2.5 text-xs tabular-nums"
                        onClick={() => update(selected.id, { current_value: selected.current_value + n })}
                      >
                        +{n}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      className="input !py-1 !px-2 text-xs w-20 tabular-nums"
                      defaultValue={selected.current_value}
                      key={`${selected.id}-${selected.current_value}`}
                      onBlur={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0)
                        if (v !== selected.current_value) update(selected.id, { current_value: v })
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    />
                    <button
                      className="btn-ghost !py-1 !px-2 text-xs text-muted hover:!text-danger"
                      title="重置为 0"
                      onClick={() => update(selected.id, { current_value: 0 })}
                    >
                      重置
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-between">
                  <span className="text-xs text-muted">未设置目标数量,进度固定为 0%</span>
                  <button
                    className="btn-outline !py-1 !px-2.5 text-xs"
                    onClick={() => update(selected.id, { target_value: 100, current_value: 0 })}
                  >
                    设置数量
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 大目标:子小目标卡片 */}
          {isBig && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <Target size={15} className="text-muted" />
                <h3 className="text-sm font-semibold">小目标</h3>
                <span className="text-xs text-muted">({childGoals.length})</span>
                <div className="flex-1" />
                <button
                  className="btn-outline !py-1 !px-2.5 text-xs"
                  onClick={() => { setEditingGoal(null); setDialogParentId(selected.id); setGoalDialogOpen(true) }}
                >
                  <Plus size={13} /> 新建小目标
                </button>
              </div>
              <div className="space-y-1">
                {childGoals.length === 0 && (
                  <p className="text-xs text-muted py-2">还没拆解小目标。把大目标拆成小目标,从小目标开始行动。</p>
                )}
                {childGoals.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/goals/${c.id}`)}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg hover:bg-surface-2/50 transition-colors text-left"
                  >
                    <ProgressRing value={c.progress ?? 0} size={30} stroke={3} color={c.color}>
                      <span className="text-[9px] font-bold">{c.progress ?? 0}</span>
                    </ProgressRing>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{c.title}</div>
                      <div className="text-[11px] text-muted">
                        {c.end_date.slice(5)}
                        {c.target_value != null && c.target_value > 0 && (
                          <> · {c.current_value}/{c.target_value}</>
                        )}
                      </div>
                    </div>
                    <CornerDownRight size={12} className="text-muted shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 里程碑卡片 (大/小都有) */}
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">
              <Flag size={15} className="text-muted" />
              <h3 className="text-sm font-semibold">里程碑</h3>
            </div>
            <div className="space-y-1">
              {selectedMilestones.length === 0 && (
                <p className="text-xs text-muted py-2">暂无里程碑,添加一个把目标拆解</p>
              )}
              {selectedMilestones.map((m) => (
                <div key={m.id} className="group flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-surface-2/50">
                  <button
                    className={cn(
                      'w-4 h-4 rounded-full border flex items-center justify-center transition-colors',
                      m.completed ? 'bg-accent border-accent text-accent-fg' : 'border-border'
                    )}
                    onClick={() => toggleMilestone(m)}
                  >
                    {m.completed && <Check size={9} strokeWidth={3} />}
                  </button>
                  <span className={cn('text-sm flex-1', m.completed && 'line-through text-muted')}>{m.title}</span>
                  {m.due_date && <span className="text-[11px] text-muted">{m.due_date.slice(5)}</span>}
                  <button
                    className="btn-ghost !p-1 opacity-0 group-hover:opacity-100 text-muted hover:!text-danger"
                    onClick={() => removeMilestone(m.id)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 mt-3">
              <input
                className="input !py-1.5 text-sm"
                placeholder="添加里程碑..."
                value={newMilestone}
                onChange={(e) => setNewMilestone(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onAddMilestone()}
              />
              <button className="btn-outline !px-3" onClick={onAddMilestone}>
                <Plus size={14} />
              </button>
            </div>
          </div>

          {/* 小目标:关联任务卡片 */}
          {!isBig && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <ListChecks size={15} className="text-muted" />
                <h3 className="text-sm font-semibold">关联任务</h3>
                <span className="text-xs text-muted">({selectedTasks.length})</span>
                <div className="flex-1" />
                <button
                  className="btn-outline !py-1 !px-2.5 text-xs"
                  onClick={() => setTaskDialogOpen(true)}
                >
                  <Plus size={13} /> 新建任务
                </button>
              </div>
              <div className="space-y-1">
                {selectedTasks.length === 0 && (
                  <p className="text-xs text-muted py-2">点击右上角新建任务,完成后可自动给此小目标 +N</p>
                )}
                {selectedTasks.map((t) => (
                  <div key={t.id} className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <TaskItem task={t} />
                    </div>
                    {t.parent_increment > 0 && (
                      <span className="chip bg-accent/10 text-accent text-[10px] tabular-nums shrink-0">
                        +{t.parent_increment}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <GoalDialog
        open={goalDialogOpen}
        onClose={() => setGoalDialogOpen(false)}
        goal={editingGoal}
        defaultParentId={dialogParentId}
      />
      <TaskDialog
        open={taskDialogOpen}
        onClose={() => setTaskDialogOpen(false)}
        goals={goals}
        defaultGoalId={selected.id}
      />
    </div>
  )
}
