import { useEffect, useMemo, useState } from 'react'
import { Plus, CheckCircle2, ListTodo, Flame, ChevronDown, Play, X, Target } from 'lucide-react'
import { useTaskStore } from '@/stores/taskStore'
import { useGoalStore } from '@/stores/goalStore'
import { usePomodoroStore } from '@/stores/pomodoroStore'
import { TaskItem } from '@/components/tasks/TaskItem'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { Empty } from '@/components/ui/Empty'
import { todayKey, prettyDate } from '@/lib/utils'
import type { Task } from '@/lib/types'

export function TodayPage() {
  const {
    today, loadToday,
    focusTaskId, focusIsManual,
    setFocusTask, toggleComplete
  } = useTaskStore()
  const goals = useGoalStore((s) => s.goals)
  const loadGoals = useGoalStore((s) => s.load)
  const completedFocusCount = usePomodoroStore((s) => s.completedFocusCount)
  const pomodoroStart = usePomodoroStore((s) => s.start)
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

  const focusTask = useMemo(
    () => today.find((t) => t.id === focusTaskId && t.status === 'pending') ?? null,
    [today, focusTaskId]
  )

  // 非聚焦的待办(聚焦任务已在顶部卡片显示,列表里不重复)
  const otherPending = useMemo(
    () => pending.filter((t) => t.id !== focusTask?.id),
    [pending, focusTask?.id]
  )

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

      {focusTask && (
        <FocusCard
          task={focusTask}
          isManual={focusIsManual}
          onPlay={() => pomodoroStart(focusTask.id, focusTask.goal_id)}
          onUnpin={() => setFocusTask(null)}
          onComplete={() => toggleComplete(focusTask)}
        />
      )}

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

        {otherPending.map((t) => (
          <TaskItem
            key={t.id}
            task={t}
            onPin={() => setFocusTask(t.id)}
            onEdit={(task) => { setEditing(task); setDialogOpen(true) }}
          />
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

function FocusCard({
  task, isManual, onPlay, onUnpin, onComplete
}: {
  task: Task
  isManual: boolean
  onPlay: () => void
  onUnpin: () => void
  onComplete: () => void
}) {
  return (
    <div className="card p-4 mb-4 ring-2 ring-accent/30 bg-gradient-to-br from-accent/5 to-transparent">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-[10px] uppercase tracking-wider text-accent font-bold">今日聚焦</span>
        {!isManual && (
          <span className="text-[10px] text-muted">· 自动推荐</span>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button
          onClick={onComplete}
          className="w-6 h-6 rounded-full border-2 border-accent/40 hover:border-accent flex items-center justify-center shrink-0"
          title="标记完成"
        />
        <div className="flex-1 min-w-0">
          <div className="text-base font-semibold truncate">{task.title}</div>
          {task.goal_title && (
            <div className="flex items-center gap-2 mt-1">
              <span
                className="chip text-white text-[10px]"
                style={{ backgroundColor: task.goal_color ?? '#6366f1' }}
              >
                <Target size={10} /> {task.goal_title}
              </span>
              {task.parent_increment > 0 && (
                <span className="chip bg-accent/10 text-accent text-[10px] tabular-nums">
                  完成后 +{task.parent_increment}
                </span>
              )}
            </div>
          )}
        </div>
        <button
          className="btn-primary !py-2 !px-3"
          onClick={onPlay}
          title="开始番茄钟"
        >
          <Play size={14} />
        </button>
        <button
          className="btn-ghost !p-1.5 text-muted hover:!text-danger"
          onClick={onUnpin}
          title="取消置顶"
        >
          <X size={14} />
        </button>
      </div>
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
