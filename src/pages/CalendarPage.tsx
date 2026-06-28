import { useEffect, useMemo, useState, useCallback } from 'react'
import { ChevronLeft, ChevronRight, CalendarDays, Plus } from 'lucide-react'
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  addDays, addMonths, isSameMonth, isSameDay, isToday, parseISO
} from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { useTaskStore } from '@/stores/taskStore'
import { TaskItem } from '@/components/tasks/TaskItem'
import { TaskDialog } from '@/components/tasks/TaskDialog'
import { useGoalStore } from '@/stores/goalStore'
import { api } from '@/api'
import { dtoToLegacyTask } from '@/api/adapter'
import { Empty } from '@/components/ui/Empty'
import { cn, toDateKey } from '@/lib/utils'
import type { Task, RepeatType } from '@/lib/types'

// 重复任务是否在 dateKey 当天适用(镜像后端 tasks:list 的逻辑)
function repeatApplies(task: Task, dateKey: string): boolean {
  if (task.repeat_type === 'none') return false
  const start = task.scheduled_date ?? task.created_at.slice(0, 10)
  if (dateKey < start) return false
  const dow = new Date(dateKey + 'T00:00:00').getDay() // 0=Sun, 6=Sat
  if (task.repeat_type === 'daily') return true
  if (task.repeat_type === 'weekdays') return dow !== 0 && dow !== 6
  if (task.repeat_type === 'weekly') {
    const startDow = new Date(start + 'T00:00:00').getDay()
    return dow === startDow
  }
  return false
}

export function CalendarPage() {
  const [cursor, setCursor] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const [allTasks, setAllTasks] = useState<Task[]>([])
  const [dialogOpen, setDialogOpen] = useState(false)
  const goals = useGoalStore((s) => s.goals)
  const loadGoals = useGoalStore((s) => s.load)
  const addTask = useTaskStore((s) => s.addTask)
  const refreshKey = useTaskStore((s) => s.today.length)

  const monthStart = startOfMonth(cursor)
  const monthEnd = endOfMonth(cursor)
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 })
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 })

  const loadMonth = useCallback(async () => {
    // 简化: 取所有任务再做前端过滤
    const dtos = await api.tasks.list({})
    setAllTasks(dtos.map(dtoToLegacyTask))
  }, [])

  useEffect(() => {
    loadMonth()
    loadGoals()
  }, [cursor, loadMonth, loadGoals])

  // 当今日任务变化时重新加载
  useEffect(() => {
    loadMonth()
  }, [refreshKey, loadMonth])

  const days = useMemo(() => {
    const ds: Date[] = []
    for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) ds.push(d)
    return ds
  }, [gridStart, gridEnd])

  const tasksByDate = useMemo(() => {
    const m = new Map<string, Task[]>()
    const dayKeys = days.map(toDateKey)
    for (const t of allTasks) {
      if (t.repeat_type !== 'none') {
        // 重复任务:在日历视图的每个适用日展开显示
        for (const key of dayKeys) {
          if (repeatApplies(t, key)) {
            if (!m.has(key)) m.set(key, [])
            m.get(key)!.push(t)
          }
        }
        continue
      }
      if (!t.scheduled_date && !t.due_date) continue
      const key = t.scheduled_date ?? t.due_date!
      if (!m.has(key)) m.set(key, [])
      m.get(key)!.push(t)
    }
    return m
  }, [allTasks, days])

  const selectedKey = toDateKey(selectedDate)
  const selectedTasks = tasksByDate.get(selectedKey) ?? []

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">日历</div>
          <h1 className="text-3xl font-bold tracking-tight">
            {format(cursor, 'yyyy年 M月', { locale: zhCN })}
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <button
            className="btn-ghost"
            onClick={() => { setCursor(new Date()); setSelectedDate(new Date()) }}
          >
            今天
          </button>
          <button className="btn-ghost !p-2" onClick={() => setCursor(addMonths(cursor, -1))}>
            <ChevronLeft size={16} />
          </button>
          <button className="btn-ghost !p-2" onClick={() => setCursor(addMonths(cursor, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-[1fr_320px] gap-4 px-8 pb-8 overflow-hidden">
        <div className="card p-4 flex flex-col overflow-hidden">
          <div className="grid grid-cols-7 mb-2">
            {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((d) => (
              <div key={d} className="text-center text-[11px] text-muted py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 flex-1 overflow-y-auto">
            {days.map((d) => {
              const key = toDateKey(d)
              const items = tasksByDate.get(key) ?? []
              const inMonth = isSameMonth(d, cursor)
              const selected = isSameDay(d, selectedDate)
              const today = isToday(d)
              return (
                <button
                  key={key}
                  className={cn(
                    'min-h-[72px] p-1.5 rounded-lg text-left transition-colors flex flex-col gap-1',
                    selected ? 'bg-accent/10 ring-1 ring-accent/40' : 'hover:bg-surface-2/60',
                    !inMonth && 'opacity-35'
                  )}
                  onClick={() => setSelectedDate(d)}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn(
                      'text-xs w-5 h-5 rounded-full flex items-center justify-center',
                      today ? 'bg-accent text-accent-fg font-semibold' : 'text-muted'
                    )}>
                      {d.getDate()}
                    </span>
                    {items.length > 0 && (
                      <span className="text-[10px] text-muted">{items.length}</span>
                    )}
                  </div>
                  <div className="space-y-0.5 overflow-hidden">
                    {items.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className={cn(
                          'text-[10px] truncate px-1 py-0.5 rounded',
                          t.status === 'completed' ? 'line-through opacity-50' : ''
                        )}
                        style={{
                          backgroundColor: (t.goal_color ?? '#6366f1') + '22',
                          color: t.goal_color ?? '#6366f1'
                        }}
                      >
                        {t.title}
                      </div>
                    ))}
                    {items.length > 3 && (
                      <div className="text-[10px] text-muted px-1">+{items.length - 3} 更多</div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="card p-5 overflow-y-auto">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-xs text-muted">{format(selectedDate, 'EEEE', { locale: zhCN })}</div>
              <div className="text-lg font-semibold">{format(selectedDate, 'M月d日')}</div>
            </div>
            <button
              className="btn-outline !px-2.5"
              title="在此日添加任务"
              onClick={() => setDialogOpen(true)}
            >
              <Plus size={14} />
            </button>
          </div>
          <div className="space-y-1">
            {selectedTasks.length === 0 && (
              <Empty icon={<CalendarDays size={20} />} title="此日无任务" hint="点击右上角加号安排任务" />
            )}
            {selectedTasks.map((t) => (
              <TaskItem key={t.id} task={t} />
            ))}
          </div>
        </div>
      </div>

      <TaskDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        goals={goals}
        defaultScheduled={selectedKey}
      />
    </div>
  )
}
