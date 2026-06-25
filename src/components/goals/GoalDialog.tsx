import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import type { Goal, GoalInput, GoalLevel } from '@/lib/types'
import { GOAL_COLORS } from '@/lib/utils'
import { useGoalStore } from '@/stores/goalStore'

interface Props {
  open: boolean
  onClose: () => void
  goal?: Goal | null
  defaultParentId?: number | null
}

function getDescendants(goalId: number, goals: Goal[]): Set<number> {
  const result = new Set<number>()
  const queue = [goalId]
  while (queue.length) {
    const id = queue.shift()!
    for (const g of goals) {
      if (g.parent_id === id && !result.has(g.id)) {
        result.add(g.id)
        queue.push(g.id)
      }
    }
  }
  return result
}

function defaultsFor(level: GoalLevel): { start: string; end: string } {
  const now = new Date()
  const fmt = (d: Date) => d.toISOString().slice(0, 10)
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  if (level === 'small') end.setMonth(end.getMonth() + 3)
  else end.setFullYear(end.getFullYear() + 1)
  return { start: fmt(start), end: fmt(end) }
}

const levelFromParent = (pid: number | null): GoalLevel => (pid == null ? 'big' : 'small')

const blank: GoalInput = {
  title: '',
  description: '',
  level: 'big',
  parent_id: null,
  parent_weight: 0,
  target_value: null,
  current_value: 0,
  start_date: defaultsFor('big').start,
  end_date: defaultsFor('big').end,
  color: GOAL_COLORS[0]
}

export function GoalDialog({ open, onClose, goal, defaultParentId }: Props) {
  const add = useGoalStore((s) => s.add)
  const update = useGoalStore((s) => s.update)
  const goals = useGoalStore((s) => s.goals)
  const [form, setForm] = useState<GoalInput>(blank)

  // 父目标候选:仅 big goal,排除自身与所有后代(防环)
  const parentCandidates = useMemo(() => {
    const forbidden = goal ? getDescendants(goal.id, goals) : new Set<number>()
    if (goal) forbidden.add(goal.id)
    return goals.filter((g) => g.level === 'big' && !forbidden.has(g.id))
  }, [goals, goal])

  useEffect(() => {
    if (open) {
      if (goal) {
        setForm({
          title: goal.title,
          description: goal.description ?? '',
          level: goal.level,
          parent_id: goal.parent_id,
          parent_weight: goal.parent_weight,
          target_value: goal.target_value,
          current_value: goal.current_value,
          start_date: goal.start_date,
          end_date: goal.end_date,
          color: goal.color
        })
      } else {
        const pid = defaultParentId ?? null
        setForm({ ...blank, parent_id: pid, level: levelFromParent(pid) })
      }
    }
  }, [open, goal, defaultParentId])

  const onSubmit = async () => {
    if (!form.title.trim()) return
    const payload = { ...form, level: levelFromParent(form.parent_id ?? null) }
    if (goal) {
      await update(goal.id, { ...payload, title: form.title.trim() })
    } else {
      await add({ ...payload, title: form.title.trim() })
    }
    onClose()
  }

  return (
    <Dialog open={open} onClose={onClose} title={goal ? '编辑目标' : '新建目标'} description="明确你想在一段时间内达成的事">
      <div className="space-y-3">
        <input
          autoFocus
          className="input text-base"
          placeholder="目标名称"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />

        <div>
          <div className="text-xs text-muted mb-1.5 flex items-center justify-between">
            <span>目标数量(可选)</span>
            {form.target_value != null && (
              <button
                type="button"
                className="text-[10px] text-muted hover:text-fg underline"
                onClick={() => setForm({ ...form, target_value: null, current_value: 0 })}
              >
                清除
              </button>
            )}
          </div>
          {form.target_value == null ? (
            <button
              type="button"
              className="w-full p-2 rounded-lg border border-dashed border-border text-left text-[11px] text-muted hover:bg-surface-2"
              onClick={() => setForm({ ...form, target_value: 100, current_value: 0 })}
            >
              点击设置数量(如:刷 1000 道题、读 12 本书)。留空则无进度显示。
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-xs text-muted">目标数量</span>
                <input
                  type="number"
                  min={1}
                  className="input"
                  value={form.target_value}
                  onChange={(e) => setForm({ ...form, target_value: Math.max(1, Number(e.target.value) || 0) })}
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-xs text-muted">当前数量</span>
                <input
                  type="number"
                  min={0}
                  className="input"
                  value={form.current_value}
                  onChange={(e) => setForm({ ...form, current_value: Math.max(0, Number(e.target.value) || 0) })}
                />
              </label>
            </div>
          )}
        </div>

        <label className="space-y-1 block">
          <span className="text-xs text-muted">父目标(可选)</span>
          <select
            className="input"
            value={form.parent_id ?? ''}
            onChange={(e) => {
              const pid = e.target.value ? Number(e.target.value) : null
              setForm({ ...form, parent_id: pid, level: levelFromParent(pid) })
            }}
          >
            <option value="">无(大目标)</option>
            {parentCandidates.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </select>
          <span className="text-[10px] text-muted">
            {form.parent_id == null ? '当前为大目标(顶层)' : '当前为小目标,挂在所选大目标下'}
          </span>
        </label>

        <textarea
          className="input min-h-[64px] resize-none"
          placeholder="为什么这个目标对你重要?"
          value={form.description ?? ''}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-xs text-muted">起始日期</span>
            <input
              type="date"
              className="input"
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-xs text-muted">结束日期</span>
            <input
              type="date"
              className="input"
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
            />
          </label>
        </div>

        <div>
          <div className="text-xs text-muted mb-1.5">颜色</div>
          <div className="flex items-center gap-2">
            {GOAL_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`w-7 h-7 rounded-full transition-transform ${form.color === c ? 'ring-2 ring-offset-2 ring-offset-surface ring-fg/40 scale-110' : ''}`}
                style={{ backgroundColor: c }}
                onClick={() => setForm({ ...form, color: c })}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-5">
        <button className="btn-ghost" onClick={onClose}>取消</button>
        <button className="btn-primary" onClick={onSubmit} disabled={!form.title.trim()}>
          {goal ? '保存' : '创建'}
        </button>
      </div>
    </Dialog>
  )
}
