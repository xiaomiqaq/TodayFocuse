import { useEffect, useMemo, useState } from 'react'
import { Dialog } from '@/components/ui/Dialog'
import type { Goal, GoalInput, GoalLevel } from '@/lib/types'
import { GOAL_LEVEL_LABELS, GOAL_LEVEL_HINTS, GOAL_LEVEL_ORDER, GOAL_COLORS } from '@/lib/utils'
import { useGoalStore } from '@/stores/goalStore'

interface Props {
  open: boolean
  onClose: () => void
  goal?: Goal | null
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
  if (level === 'short') end.setMonth(end.getMonth() + 3)
  else end.setFullYear(end.getFullYear() + 1)
  return { start: fmt(start), end: fmt(end) }
}

const blank: GoalInput = {
  title: '',
  description: '',
  level: 'long',
  parent_id: null,
  parent_weight: 0,
  start_date: defaultsFor('long').start,
  end_date: defaultsFor('long').end,
  color: GOAL_COLORS[0]
}

export function GoalDialog({ open, onClose, goal }: Props) {
  const add = useGoalStore((s) => s.add)
  const update = useGoalStore((s) => s.update)
  const goals = useGoalStore((s) => s.goals)
  const [form, setForm] = useState<GoalInput>(blank)

  // 父目标候选:排除自身与所有后代(防环)
  const parentCandidates = useMemo(() => {
    if (!goal) return goals
    const forbidden = getDescendants(goal.id, goals)
    forbidden.add(goal.id)
    return goals.filter((g) => !forbidden.has(g.id))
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
          start_date: goal.start_date,
          end_date: goal.end_date,
          color: goal.color
        })
      } else {
        setForm(blank)
      }
    }
  }, [open, goal])

  const onChangeLevel = (level: GoalLevel) => {
    // 仅在用户没有改过日期(或新建)时自动套用默认区间
    const { start, end } = defaultsFor(level)
    setForm((f) => ({ ...f, level, start_date: start, end_date: end }))
  }

  const onSubmit = async () => {
    if (!form.title.trim()) return
    if (goal) {
      await update(goal.id, { ...form, title: form.title.trim() })
    } else {
      await add({ ...form, title: form.title.trim() })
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
          <div className="text-xs text-muted mb-1.5">等级</div>
          <div className="grid grid-cols-2 gap-1.5">
            {GOAL_LEVEL_ORDER.map((lv) => (
              <button
                key={lv}
                type="button"
                className={`p-2 rounded-lg border text-left transition-colors ${
                  form.level === lv
                    ? 'border-accent bg-accent/10'
                    : 'border-border hover:bg-surface-2'
                }`}
                onClick={() => onChangeLevel(lv as GoalLevel)}
              >
                <div className="text-sm font-medium">{GOAL_LEVEL_LABELS[lv]}</div>
                <div className="text-[11px] text-muted mt-0.5">{GOAL_LEVEL_HINTS[lv]}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[1fr_100px] gap-3">
          <label className="space-y-1 block">
            <span className="text-xs text-muted">父目标(可选)</span>
            <select
              className="input"
              value={form.parent_id ?? ''}
              onChange={(e) => setForm({ ...form, parent_id: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">无(顶级目标)</option>
              {parentCandidates.map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
            </select>
          </label>
          {form.parent_id && (
            <label className="space-y-1 block">
              <span className="text-xs text-muted">权重 %</span>
              <input
                type="number"
                min={0}
                max={100}
                className="input"
                value={form.parent_weight ?? 0}
                onChange={(e) => setForm({ ...form, parent_weight: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
              />
              <span className="text-[10px] text-muted">0 = 等权</span>
            </label>
          )}
        </div>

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
