import { NavLink, useLocation } from 'react-router-dom'
import { CalendarDays, CheckCircle2, Flag, BarChart3, Sun, Moon, Lightbulb, Settings } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn, prettyDate } from '@/lib/utils'

const NAV = [
  { to: '/', label: '今日', icon: CheckCircle2, end: true },
  { to: '/goals', label: '目标', icon: Flag },
  { to: '/ideas', label: '想法', icon: Lightbulb },
  { to: '/calendar', label: '日历', icon: CalendarDays },
  { to: '/stats', label: '统计', icon: BarChart3 },
  { to: '/settings', label: '设置', icon: Settings }
]

export function Sidebar() {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const location = useLocation()

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => setDark(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return (
    <aside className="w-[220px] shrink-0 h-full bg-surface border-r border-border flex flex-col">
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-accent text-accent-fg flex items-center justify-center font-bold">
            T
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">TodayFocuse</div>
            <div className="text-[11px] text-muted">专注每一天</div>
          </div>
        </div>
      </div>

      <nav className="px-3 flex-1 space-y-0.5">
        {NAV.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors',
                  isActive ? 'bg-surface-2 text-fg font-medium' : 'text-muted hover:text-fg hover:bg-surface-2/60'
                )
              }
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="p-3">
        <div className="card !rounded-xl p-3 mb-2">
          <div className="text-[11px] text-muted mb-0.5">今天</div>
          <div className="text-sm font-medium">{prettyDate(new Date())}</div>
        </div>
        <button
          className="btn-ghost w-full justify-start !px-3 text-muted"
          onClick={() => setDark((v) => !v)}
        >
          {dark ? <Sun size={16} /> : <Moon size={16} />}
          <span>{dark ? '浅色模式' : '深色模式'}</span>
        </button>
      </div>
    </aside>
  )
}
