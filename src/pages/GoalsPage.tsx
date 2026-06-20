import { useEffect, useMemo, useState } from 'react'
import { Plus, Flag, Trash2, Calendar, Check, Target, ListChecks, CornerDownRight } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { useTaskStore } from '@/stores/taskStore'
import { GoalDialog } from '@/components/goals/GoalDialog'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { TaskItem } from '@/components/tasks/TaskItem'
import { cn } from '@/lib/utils'
import type { Goal } from '@/lib/types'

interface TreeNode {
  goal: Goal
  depth: number
}

function buildTree(goals: Goal[]): TreeNode[] {
  const childrenMap = new Map<number, Goal[]>()
  const roots: Goal[] = []
  const seen = new Set<number>()
  for (const g of goals) {
    seen.add(g.id)
    if (g.parent_id == null || !goals.some((x) => x.id === g.parent_id)) {
      roots.push(g)
    } else {
      if (!childrenMap.has(g.parent_id)) childrenMap.set(g.parent_id, [])
      childrenMap.get(g.parent_id)!.push(g)
    }
  }
  const result: TreeNode[] = []
  const walk = (g: Goal, depth: number) => {
    result.push({ goal: g, depth })
    for (const c of childrenMap.get(g.id) ?? []) walk(c, depth + 1)
  }
  for (const r of roots) walk(r, 0)
  return result
}

export function GoalsPage() {
  const { goals, load, select, selectedId, milestones, loadMilestones, addMilestone, toggleMilestone, removeMilestone, remove } = useGoalStore()
  const loadByGoal = useTaskStore((s) => s.loadByGoal)
  const byGoal = useTaskStore((s) => s.byGoal)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Goal | null>(null)
  const [taskDialogOpen, setTaskDialogOpen] = useState(false)
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null)
  const [newMilestone, setNewMilestone] = useState('')

  useEffect(() => {
    load()
  }, [])

  const filtered = goals

  const selected = useMemo(
    () => goals.find((g) => g.id === selectedId) ?? filtered[0] ?? null,
    [goals, selectedId, filtered]
  )

  const tree = useMemo(() => buildTree(goals), [goals])
  const childGoals = useMemo(
    () => goals.filter((g) => g.parent_id === selected?.id),
    [goals, selected?.id]
  )

  useEffect(() => {
    if (selected) {
      loadMilestones(selected.id)
      loadByGoal(selected.id)
    }
  }, [selected?.id])

  const selectedMilestones = selected ? milestones[selected.id] ?? [] : []
  const selectedTasks = selected ? byGoal[selected.id] ?? [] : []

  const weightSum = selectedTasks
    .filter((t) => t.goal_weight > 0)
    .reduce((acc, t) => acc + t.goal_weight, 0)

  const completedSig = selectedTasks
    .map((t) => (t.status === 'completed' ? '1' : '0') + ':' + t.goal_weight)
    .join('|')

  useEffect(() => {
    if (!selected) return
    load()
  }, [selected.id, selectedTasks.length, completedSig])

  const onAddMilestone = async () => {
    if (!selected || !newMilestone.trim()) return
    await addMilestone(selected.id, newMilestone.trim())
    setNewMilestone('')
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">目标</div>
          <h1 className="text-3xl font-bold tracking-tight">长期目标</h1>
        </div>
        <button className="btn-primary" onClick={() => { setEditing(null); setDialogOpen(true) }}>
          <Plus size={15} /> 新目标
        </button>
      </div>

      <div className="flex-1 flex gap-4 px-8 pb-8 overflow-hidden">
        <div className="w-[300px] overflow-y-auto space-y-1.5 pr-1">
          {filtered.length === 0 && (
            <Empty
              icon={<Flag size={20} />}
              title="还没有目标"
              hint="把愿望变成目标,把目标拆成任务"
              action={<button className="btn-primary" onClick={() => { setEditing(null); setDialogOpen(true) }}>
                <Plus size={15} /> 创建目标
              </button>}
            />
          )}
          {tree.map(({ goal: g, depth }) => (
            <button
              key={g.id}
              onClick={() => select(g.id)}
              style={{ marginLeft: depth * 16 }}
              className={cn(
                'w-full card !rounded-xl p-3 text-left transition-all hover:shadow-soft-lg flex items-center gap-2.5',
                selected?.id === g.id && 'ring-2 ring-accent/40'
              )}
            >
              <ProgressRing value={g.progress ?? 0} size={38} stroke={4} color={g.color}>
                <span className="text-[10px] font-bold">{g.progress ?? 0}</span>
              </ProgressRing>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  {depth > 0 && <CornerDownRight size={11} className="text-muted shrink-0" />}
                  <span className="text-sm font-medium truncate">{g.title}</span>
                </div>
                <div className="text-[11px] text-muted flex items-center gap-2">
                  <span>{g.end_date.slice(5)}</span>
                  {(g.childCount ?? 0) > 0 && (
                    <span className="flex items-center gap-0.5">
                      · <Target size={9} /> {g.childCount}
                    </span>
                  )}
                </div>
              </div>
              <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: g.color }} />
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {selected ? (
            <div className="space-y-4">
              <div className="card p-5">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selected.color }} />
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      className="btn-ghost text-xs"
                      onClick={() => { setEditing(selected); setDialogOpen(true) }}
                    >
                      编辑
                    </button>
                    <button
                      className="btn-ghost !p-1.5 text-muted hover:!text-danger"
                      onClick={() => confirm('确定删除此目标?') && remove(selected.id)}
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
                  <span className="flex items-center gap-1"><ListChecks size={12} /> {selected.completedTaskCount ?? 0}/{selected.taskCount ?? 0} 任务</span>
                  {(selected.childCount ?? 0) > 0 && (
                    <span className="flex items-center gap-1"><Target size={12} /> {selected.childCount} 子目标</span>
                  )}
                  {selected.parent_title && (
                    <button
                      className="flex items-center gap-1 chip text-white hover:opacity-80"
                      style={{ backgroundColor: selected.parent_color ?? '#6366f1' }}
                      onClick={() => {
                        const p = goals.find((g) => g.id === selected.parent_id)
                        if (p) select(p.id)
                      }}
                    >
                      <CornerDownRight size={10} /> {selected.parent_title}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <ProgressRing value={selected.progress ?? 0} size={64} stroke={6} color={selected.color}>
                    <span className="text-base font-bold">{selected.progress ?? 0}%</span>
                  </ProgressRing>
                  <div className="text-xs text-muted">
                    {selected.progress === 100 ? '🎉 目标已达成' : '基于关联任务完成率自动计算'}
                  </div>
                </div>
              </div>

              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Target size={15} className="text-muted" />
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

              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <ListChecks size={15} className="text-muted" />
                  <h3 className="text-sm font-semibold">关联任务</h3>
                  <span className="text-xs text-muted">({selectedTasks.length})</span>
                  <div className="flex-1" />
                  {weightSum > 0 && (
                    <span className="text-[11px] text-muted">
                      权重合计 {weightSum}%
                    </span>
                  )}
                  <button
                    className="btn-outline !py-1 !px-2.5 text-xs"
                    onClick={() => { setEditingTaskId(null); setTaskDialogOpen(true) }}
                  >
                    <Plus size={13} /> 新建任务
                  </button>
                </div>
                <div className="space-y-1">
                  {selectedTasks.length === 0 && (
                    <p className="text-xs text-muted py-2">
                      点击右上角新建任务,或设置任务权重来决定对目标的贡献度
                    </p>
                  )}
                  {selectedTasks.map((t) => (
                    <div key={t.id} className="flex items-center gap-2">
                      <div className="flex-1 min-w-0">
                        <TaskItem task={t} />
                      </div>
                      {t.goal_weight > 0 && (
                        <span className="chip bg-accent/10 text-accent text-[10px] tabular-nums shrink-0">
                          {t.goal_weight}%
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <Empty icon={<Flag size={20} />} title="选择一个目标查看详情" />
          )}
        </div>
      </div>

      <GoalDialog open={dialogOpen} onClose={() => setDialogOpen(false)} goal={editing} />
      <TaskDialog
        open={taskDialogOpen}
        onClose={() => setTaskDialogOpen(false)}
        goals={goals}
        defaultGoalId={selected?.id ?? null}
      />
    </div>
  )
}
