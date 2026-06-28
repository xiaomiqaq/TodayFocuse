import { useEffect, useMemo, useState } from 'react'
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Legend
} from 'recharts'
import { Flame, CheckCircle2, Target, Clock, TrendingUp } from 'lucide-react'
import { useGoalStore } from '@/stores/goalStore'
import { api } from '@/api'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Empty } from '@/components/ui/Empty'
import { subDays, format, parseISO } from 'date-fns'
import { zhCN } from 'date-fns/locale'
import { cn } from '@/lib/utils'

type Range = 7 | 30 | 90

export function StatsPage() {
  const [range, setRange] = useState<Range>(7)
  const [stats, setStats] = useState<{
    focusMinutes: number
    pomodoroCount: number
    taskCompleted: number
    taskCreated: number
    byDay: Array<{ date: string; focus: number; completed: number; created: number }>
  } | null>(null)
  const goals = useGoalStore((s) => s.goals)
  const loadGoals = useGoalStore((s) => s.load)

  useEffect(() => {
    loadGoals()
  }, [])

  useEffect(() => {
    const from = subDays(new Date(), range - 1).toISOString()
    const to = new Date().toISOString()
    api.stats.range(from, to).then(setStats)
  }, [range])

  const chartData = useMemo(() => {
    if (!stats) return []
    const map = new Map(stats.byDay.map((d) => [d.date, d]))
    const out: Array<{ date: string; label: string; focus: number; completed: number; created: number }> = []
    for (let i = range - 1; i >= 0; i--) {
      const d = subDays(new Date(), i)
      const key = format(d, 'yyyy-MM-dd')
      const row = map.get(key)
      out.push({
        date: key,
        label: format(d, range <= 7 ? 'EEEEEE' : 'M/d', { locale: zhCN }),
        focus: row?.focus ?? 0,
        completed: row?.completed ?? 0,
        created: row?.created ?? 0
      })
    }
    return out
  }, [stats, range])

  const completionRate = stats && stats.taskCreated > 0
    ? Math.round((stats.taskCompleted / stats.taskCreated) * 100)
    : 0

  const activeGoals = goals.filter((g) => g.status === 'active')

  return (
    <div className="max-w-5xl mx-auto px-8 py-8">
      <div className="flex items-end justify-between mb-6">
        <div>
          <div className="text-xs text-muted mb-1">统计</div>
          <h1 className="text-3xl font-bold tracking-tight">数据复盘</h1>
        </div>
        <div className="flex items-center gap-1 bg-surface-2 p-1 rounded-lg">
          {([7, 30, 90] as Range[]).map((r) => (
            <button
              key={r}
              className={cn(
                'px-3 py-1.5 rounded-md text-xs transition-colors',
                range === r ? 'bg-surface text-fg shadow-soft' : 'text-muted'
              )}
              onClick={() => setRange(r)}
            >
              {r} 天
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3 mb-4">
        <StatCard icon={<Clock size={16} />} label="专注时长" value={`${Math.round((stats?.focusMinutes ?? 0) / 60 * 10) / 10}h`} color="text-accent" />
        <StatCard icon={<Flame size={16} />} label="番茄钟数" value={stats?.pomodoroCount ?? 0} color="text-warning" />
        <StatCard icon={<CheckCircle2 size={16} />} label="完成任务" value={stats?.taskCompleted ?? 0} color="text-success" />
        <StatCard icon={<TrendingUp size={16} />} label="完成率" value={`${completionRate}%`} color="text-danger" />
      </div>

      <div className="card p-5 mb-4">
        <h3 className="text-sm font-semibold mb-3">每日专注 (分钟)</h3>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" vertical={false} />
            <XAxis dataKey="label" stroke="rgb(var(--muted))" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="rgb(var(--muted))" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: 'rgb(var(--surface-2))' }}
              contentStyle={{
                backgroundColor: 'rgb(var(--surface))',
                border: '1px solid rgb(var(--border))',
                borderRadius: 8,
                fontSize: 12
              }}
              formatter={(v: any, n: string) => [v + (n === 'focus' ? ' 分钟' : ''), n === 'focus' ? '专注' : n]}
            />
            <Bar dataKey="focus" fill="rgb(var(--accent))" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="card p-5 mb-4">
        <h3 className="text-sm font-semibold mb-3">任务完成 vs 创建</h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" vertical={false} />
            <XAxis dataKey="label" stroke="rgb(var(--muted))" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} stroke="rgb(var(--muted))" fontSize={11} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: 'rgb(var(--surface))',
                border: '1px solid rgb(var(--border))',
                borderRadius: 8,
                fontSize: 12
              }}
            />
            <Legend formatter={(v) => (v === 'completed' ? '完成' : '创建')} wrapperStyle={{ fontSize: 11 }} />
            <Line type="monotone" dataKey="completed" stroke="rgb(var(--success))" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="created" stroke="rgb(var(--muted))" strokeWidth={2} dot={false} strokeDasharray="4 2" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-3">
          <Target size={15} className="text-muted" />
          <h3 className="text-sm font-semibold">目标进度概览</h3>
        </div>
        {activeGoals.length === 0 ? (
          <Empty icon={<Target size={20} />} title="还没有进行中的目标" />
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {activeGoals.map((g) => (
              <div key={g.id} className="bg-surface-2/50 rounded-xl p-3 flex items-center gap-3">
                <ProgressRing value={g.progress ?? 0} size={48} stroke={5} color={g.color}>
                  <span className="text-[11px] font-bold">{g.progress ?? 0}%</span>
                </ProgressRing>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{g.title}</div>
                  <div className="text-[11px] text-muted">{g.completedTaskCount ?? 0}/{g.taskCount ?? 0} 任务</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <div className="card p-4">
      <div className={`w-9 h-9 rounded-xl bg-surface-2 flex items-center justify-center mb-2 ${color}`}>
        {icon}
      </div>
      <div className="text-2xl font-bold tabular-nums">{value}</div>
      <div className="text-[11px] text-muted">{label}</div>
    </div>
  )
}
