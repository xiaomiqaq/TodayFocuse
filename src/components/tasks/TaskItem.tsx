import { Check, Flag, Play, Trash2, Clock, Repeat, Pin } from 'lucide-react'
import type { Task } from '@/lib/types'
import { cn, PRIORITY_LABELS, REPEAT_LABELS } from '@/lib/utils'
import { useTaskStore } from '@/stores/taskStore'
import { usePomodoroStore } from '@/stores/pomodoroStore'

interface Props {
  task: Task
  onEdit?: (task: Task) => void
  onPin?: () => void
  isFocus?: boolean
}

export function TaskItem({ task, onEdit, onPin, isFocus }: Props) {
  const toggle = useTaskStore((s) => s.toggleComplete)
  const remove = useTaskStore((s) => s.removeTask)
  const start = usePomodoroStore((s) => s.start)
  const isRepeating = task.repeat_type !== 'none'
  const completed = isRepeating ? !!task.completed_today : task.status === 'completed'

  return (
    <div
      className={cn(
        'group flex items-start gap-3 px-3.5 py-2.5 hover:bg-surface-2/50 rounded-lg transition-colors',
        isFocus && 'bg-accent/5 hover:bg-accent/10'
      )}
    >
      <button
        onClick={() => toggle(task)}
        className={cn(
          'mt-0.5 w-5 h-5 rounded-full border flex items-center justify-center transition-colors shrink-0',
          completed
            ? 'bg-accent border-accent text-accent-fg'
            : 'border-border hover:border-accent'
        )}
      >
        {completed && <Check size={12} strokeWidth={3} />}
      </button>

      <div className="flex-1 min-w-0" onClick={() => onEdit?.(task)}>
        <div className="flex items-center gap-2">
          {isFocus && <Pin size={11} className="text-accent shrink-0 fill-accent" />}
          <span className={cn('text-sm', completed && 'line-through text-muted')}>
            {task.title}
          </span>
          {task.priority === 2 && (
            <span className="chip bg-danger/10 text-danger"><Flag size={10} /> {PRIORITY_LABELS[task.priority]}</span>
          )}
          {task.priority === 1 && (
            <span className="chip bg-warning/10 text-warning"><Flag size={10} /> {PRIORITY_LABELS[task.priority]}</span>
          )}
          {isRepeating && (
            <span className="chip bg-accent/10 text-accent"><Repeat size={10} /> {REPEAT_LABELS[task.repeat_type]}</span>
          )}
        </div>
        {task.notes && !completed && (
          <p className="text-xs text-muted mt-1 line-clamp-2">{task.notes}</p>
        )}
        <div className="flex items-center gap-3 mt-1.5 flex-wrap">
          {task.goal_title && (
            <span
              className="chip text-white"
              style={{ backgroundColor: task.goal_color ?? '#6366f1' }}
            >
              {task.goal_title}
            </span>
          )}
          {task.parent_increment > 0 && task.goal_id && !completed && (
            <span className="chip bg-accent/10 text-accent text-[10px] tabular-nums">
              +{task.parent_increment}
            </span>
          )}
          {task.estimated_pomodoros > 0 && (
            <span className="chip bg-surface-2 text-muted">
              <Clock size={10} /> {task.actual_pomodoros}/{task.estimated_pomodoros}
            </span>
          )}
          {task.due_date && (
            <span className="text-[11px] text-muted">截止 {task.due_date.slice(5)}</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {!completed && onPin && !isFocus && (
          <button
            className="btn-ghost !p-1.5 text-muted hover:!text-accent"
            title="设为今日聚焦"
            onClick={() => onPin()}
          >
            <Pin size={13} />
          </button>
        )}
        {!completed && (
          <button
            className="btn-ghost !p-1.5"
            title="开始番茄钟"
            onClick={() => start(task.id, task.goal_id)}
          >
            <Play size={13} />
          </button>
        )}
        <button
          className="btn-ghost !p-1.5 text-muted hover:!text-danger"
          title="删除"
          onClick={() => remove(task.id)}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}
