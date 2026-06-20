import { useEffect, useMemo, useState } from 'react'
import { Plus, CheckCircle2, ListTodo, Flame, ChevronDown } from 'lucide-react'
import { useTaskStore } from '@/stores/taskStore'
import { useGoalStore } from '@/stores/goalStore'
import { usePomodoroStore } from '@/stores/pomodoroStore'
import { TaskItem } from '@/components/tasks/TaskItem'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { Empty } from '@/components/ui/Empty'
import { todayKey, prettyDate } from '@/lib/utils'
import type { Task } from '@/lib/types'

export function TodayPage() {
  const { today, loadToday } = useTaskStore()
  const goals = useGoalStore((s) => s.goals)
  const loadGoals = useGoalStore((s) => s.load)
  const completedFocusCount = usePomodoroStore((s) => s.completedFocusCount)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [quickTitle, setQuickTitle] = useState('')
  const [showCompleted, setShowCompleted] = useState(false)
  const addTask = useTaskStore((s) => s.addTask)

  useEffect(() => {
    loadToday()
    loadGoals()
  }, [])

  const pending = useMemo(() => today.filter((t) => t.status === 'pending'), [today])
  const completed = useMemo(() => today.filter((t) => t.status === 'completed'), [today])

  const onQuickAdd = async () => {
    if (!quickTitle.trim()) return
    await addTask({ title: quickTitle.trim(), scheduled_date: todayKey(), priority: 1, estimated_pomodoros: 1 })
    setQuickTitle('')
  }

  return (
    <div className="max-w-3xl mx-auto px-8 py-8">
      <header className="mb-6">
        <div className="text-xs text-muted mb-1">今日</div>
        <h1 className="text-3xl font-bold tracking-tight">{prettyDate(new Date())}</h1>
      </header>

      <div className="grid grid-cols-3 gap-3 mb-6">
        <StatCard icon={<ListTodo size={16} />} label="待办" value={pending.length} color="text-accent" />
        <StatCard icon={<CheckCircle2 size={16} />} label="已完成" value={completed.length} color="text-success" />
        <StatCard icon={<Flame size={16} />} label="专注(本轮)" value={completedFocusCount} color="text-warning" />
      </div>

      <div className="card mb-4">
        <div className="flex items-center gap-2 p-2">
          <div className="w-7 h-7 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <Plus size={15} />
          </div>
          <input
            className="flex-1 bg-transparent outline-none text-sm"
            placeholder="添加今日任务,回车创建..."
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onQuickAdd()}
          />
          <button
            className="btn-ghost text-xs"
            onClick={() => { setEditing(null); setDialogOpen(true) }}
          >
            详细
          </button>
        </div>
      </div>

      <section className="space-y-1">
        {pending.length === 0 && completed.length === 0 && (
          <Empty
            icon={<CheckCircle2 size={20} />}
            title="今天还没有计划"
            hint="写下你想完成的事,让今天变得有意义"
            action={<button className="btn-primary" onClick={() => { setEditing(null); setDialogOpen(true) }}>
              <Plus size={15} /> 添加任务
            </button>}
          />
        )}

        {pending.map((t) => (
          <TaskItem key={t.id} task={t} onEdit={(task) => { setEditing(task); setDialogOpen(true) }} />
        ))}

        {completed.length > 0 && (
          <div className="pt-3">
            <button
              className="flex items-center gap-1 text-xs text-muted hover:text-fg px-2 py-1"
              onClick={() => setShowCompleted((v) => !v)}
            >
              <ChevronDown size={14} className={showCompleted ? '' : '-rotate-90'} />
              已完成 {completed.length}
            </button>
            {showCompleted && (
              <div className="opacity-70 mt-1 space-y-1">
                {completed.map((t) => (
                  <TaskItem key={t.id} task={t} />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <TaskDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        task={editing}
        goals={goals}
        defaultScheduled={todayKey()}
      />
    </div>
  )
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return (
    <div className="card p-3.5 flex items-center gap-3">
      <div className={`w-9 h-9 rounded-xl bg-surface-2 flex items-center justify-center ${color}`}>
        {icon}
      </div>
      <div>
        <div className="text-xl font-bold tabular-nums">{value}</div>
        <div className="text-[11px] text-muted">{label}</div>
      </div>
    </div>
  )
}
