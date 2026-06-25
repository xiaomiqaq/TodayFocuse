import { useEffect, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import type { Task, TaskInput, Goal, RepeatType } from '@/lib/types'
import { useTaskStore } from '@/stores/taskStore'
import { PRIORITY_LABELS, GOAL_COLORS } from '@/lib/utils'

interface Props {
  open: boolean
  onClose: () => void
  task?: Task | null
  goals: Goal[]
  defaultScheduled?: string
  defaultGoalId?: number | null
}

const blank = (scheduled?: string, goalId?: number | null): TaskInput => ({
  title: '',
  notes: '',
  goal_id: goalId ?? null,
  milestone_id: null,
  due_date: null,
  scheduled_date: scheduled ?? null,
  priority: 1,
  estimated_pomodoros: 1,
  parent_increment: 0,
  repeat_type: 'none'
})

export function TaskDialog({ open, onClose, task, goals, defaultScheduled, defaultGoalId }: Props) {
  const add = useTaskStore((s) => s.addTask)
  const update = useTaskStore((s) => s.updateTask)
  const [form, setForm] = useState<TaskInput>(blank(defaultScheduled, defaultGoalId))

  useEffect(() => {
    if (open) {
      if (task) {
        setForm({
          title: task.title,
          notes: task.notes ?? '',
          goal_id: task.goal_id,
          milestone_id: task.milestone_id,
          due_date: task.due_date,
          scheduled_date: task.scheduled_date,
          priority: task.priority,
          estimated_pomodoros: task.estimated_pomodoros,
          parent_increment: task.parent_increment ?? 0,
          repeat_type: task.repeat_type ?? 'none'
        })
      } else {
        setForm(blank(defaultScheduled, defaultGoalId))
      }
    }
  }, [open, task, defaultScheduled, defaultGoalId])

  const onSubmit = async () => {
    if (!form.title.trim()) return
    if (task) {
      await update(task.id, { ...form, title: form.title.trim() })
    } else {
      await add({ ...form, title: form.title.trim() })
    }
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={task ? '编辑任务' : '新建任务'}
      className="!max-w-lg"
    >
      <div className="space-y-3">
        <div>
          <input
            autoFocus
            className="input text-base"
            placeholder="任务名称"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && onSubmit()}
          />
        </div>

        <textarea
          className="input min-h-[64px] resize-none"
          placeholder="备注(可选)"
          value={form.notes ?? ''}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
        />

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-xs text-muted">关联目标</span>
            <select
              className="input"
              value={form.goal_id ?? ''}
              onChange={(e) => setForm({ ...form, goal_id: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">未关联</option>
              {goals.filter((g) => g.level === 'small').map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-xs text-muted">优先级</span>
            <select
              className="input"
              value={form.priority ?? 1}
              onChange={(e) => setForm({ ...form, priority: Number(e.target.value) as 0 | 1 | 2 })}
            >
              {([0, 1, 2] as const).map((p) => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 block">
            <span className="text-xs text-muted">计划日期</span>
            <input
              type="date"
              className="input"
              value={form.scheduled_date ?? ''}
              onChange={(e) => setForm({ ...form, scheduled_date: e.target.value || null })}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-xs text-muted">截止日期</span>
            <input
              type="date"
              className="input"
              value={form.due_date ?? ''}
              onChange={(e) => setForm({ ...form, due_date: e.target.value || null })}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-xs text-muted">预计番茄钟数</span>
            <input
              type="number"
              min={0}
              className="input w-24"
              value={form.estimated_pomodoros ?? 0}
              onChange={(e) => setForm({ ...form, estimated_pomodoros: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          {form.goal_id && (
            <label className="space-y-1 block">
              <span className="text-xs text-muted">完成后给目标 +N</span>
              <input
                type="number"
                min={0}
                className="input w-24"
                value={form.parent_increment ?? 0}
                onChange={(e) => setForm({ ...form, parent_increment: Math.max(0, Number(e.target.value) || 0) })}
              />
              <span className="text-[10px] text-muted">0 = 完成时不影响目标进度</span>
            </label>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 items-end">
          <label className="space-y-1 block">
            <span className="text-xs text-muted">重复</span>
            <select
              className="input"
              value={form.repeat_type === 'none' ? 'none' : form.repeat_type === 'weekly' ? 'weekly' : 'daily'}
              onChange={(e) => {
                const v = e.target.value
                if (v === 'none') setForm({ ...form, repeat_type: 'none' })
                else if (v === 'weekly') setForm({ ...form, repeat_type: 'weekly' })
                else setForm({ ...form, repeat_type: form.repeat_type === 'weekdays' ? 'weekdays' : 'daily' })
              }}
            >
              <option value="none">不重复</option>
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
            </select>
          </label>
          {form.repeat_type === 'daily' || form.repeat_type === 'weekdays' ? (
            <label className="flex items-center gap-2 text-sm pb-2">
              <input
                type="checkbox"
                checked={form.repeat_type === 'daily'}
                onChange={(e) => setForm({ ...form, repeat_type: e.target.checked ? 'daily' : 'weekdays' })}
              />
              <span>包含周末</span>
            </label>
          ) : null}
        </div>
        {form.repeat_type !== 'none' && (
          <p className="text-[11px] text-muted">
            {form.repeat_type === 'weekly'
              ? '每周在你的设定的计划日出现一次(默认取创建日的星期)'
              : form.repeat_type === 'weekdays'
                ? '工作日(周一至周五)每天出现,自动跳过周末'
                : '每天出现,包含周末'}
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2 mt-5">
        <button className="btn-ghost" onClick={onClose}>取消</button>
        <button className="btn-primary" onClick={onSubmit} disabled={!form.title.trim()}>
          {task ? '保存' : '创建'}
        </button>
      </div>
    </Dialog>
  )
}
