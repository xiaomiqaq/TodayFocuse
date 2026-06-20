import { useEffect, useState } from 'react'
import { Play, Pause, RotateCcw, SkipForward, X, Settings as SettingsIcon, Timer } from 'lucide-react'
import { usePomodoroStore } from '@/stores/pomodoroStore'
import { useTaskStore } from '@/stores/taskStore'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { Dialog } from '@/components/ui/Dialog'
import { cn } from '@/lib/utils'

function fmt(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const MODE_LABEL = {
  focus: '专注',
  short_break: '短休',
  long_break: '长休'
}

const MODE_COLOR = {
  focus: 'rgb(var(--accent))',
  short_break: 'rgb(var(--success))',
  long_break: 'rgb(var(--warning))'
}

export function PomodoroDock() {
  const { phase, mode, secondsLeft, taskId, settings, dockOpen, start, pause, resume, reset, skip, setMode, setTask, setSettings, setDockOpen } = usePomodoroStore()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const tasks = useTaskStore((s) => s.today)
  const todayCount = usePomodoroStore((s) => s.completedFocusCount)

  const currentTask = tasks.find((t) => t.id === taskId)

  useEffect(() => {
    if (phase === 'running' && !dockOpen) setDockOpen(true)
  }, [phase])

  if (!dockOpen) {
    return (
      <button
        onClick={() => setDockOpen(true)}
        className="fixed bottom-5 right-5 z-40 card !rounded-full pl-2 pr-4 py-2 flex items-center gap-2 shadow-soft-lg hover:scale-105 transition-transform"
      >
        <div className="w-8 h-8 rounded-full bg-accent/15 text-accent flex items-center justify-center">
          <Timer size={15} />
        </div>
        <span className="text-sm font-medium tabular-nums">{fmt(settings.focus * 60)}</span>
      </button>
    )
  }

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 card w-[300px] p-4 shadow-soft-lg animate-scale-in">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            {(['focus', 'short_break', 'long_break'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={cn(
                  'px-2 py-0.5 rounded-md text-xs transition-colors',
                  mode === m ? 'bg-surface-2 text-fg font-medium' : 'text-muted hover:text-fg'
                )}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button className="btn-ghost !p-1" onClick={() => setSettingsOpen(true)} title="设置">
              <SettingsIcon size={14} />
            </button>
            <button className="btn-ghost !p-1" onClick={() => setDockOpen(false)} title="收起">
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center my-3">
          <ProgressRing
            value={progressPct(phase, secondsLeft, mode, settings)}
            size={130}
            stroke={6}
            color={MODE_COLOR[mode]}
          >
            <div className="text-center">
              <div className="text-2xl font-bold tabular-nums">{fmt(secondsLeft)}</div>
              <div className="text-[10px] text-muted mt-0.5">
                {MODE_LABEL[mode]} · 今日 {todayCount} 🍅
              </div>
            </div>
          </ProgressRing>
        </div>

        {mode === 'focus' && (
          <select
            value={taskId ?? ''}
            onChange={(e) => {
              const id = e.target.value ? Number(e.target.value) : null
              const task = tasks.find((t) => t.id === id)
              setTask(id, task?.goal_id ?? null)
            }}
            className="input !py-1.5 text-xs mb-3"
          >
            <option value="">未关联任务</option>
            {tasks.map((t) => (
              <option key={t.id} value={t.id}>{t.title}</option>
            ))}
          </select>
        )}
        {currentTask && mode === 'focus' && (
          <div className="text-[11px] text-muted text-center mb-3 truncate">
            正在专注: {currentTask.title}
          </div>
        )}

        <div className="flex items-center justify-center gap-2">
          {phase === 'idle' && (
            <button className="btn-primary !px-4" onClick={() => (taskId == null ? start() : start(taskId, currentTask?.goal_id))}>
              <Play size={15} /> 开始
            </button>
          )}
          {phase === 'running' && (
            <button className="btn-outline !px-4" onClick={pause}>
              <Pause size={15} /> 暂停
            </button>
          )}
          {phase === 'paused' && (
            <button className="btn-primary !px-4" onClick={resume}>
              <Play size={15} /> 继续
            </button>
          )}
          <button className="btn-ghost !px-2.5" onClick={reset} title="重置">
            <RotateCcw size={15} />
          </button>
          {phase !== 'idle' && (
            <button className="btn-ghost !px-2.5" onClick={() => skip()} title="跳过">
              <SkipForward size={15} />
            </button>
          )}
        </div>
      </div>

      <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} title="番茄钟设置" description="调整专注与休息时长">
        <div className="space-y-3">
          {([
            ['focus', '专注时长(分钟)'],
            ['shortBreak', '短休时长(分钟)'],
            ['longBreak', '长休时长(分钟)'],
            ['longEvery', '每 N 次专注后长休']
          ] as const).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between">
              <label className="text-sm">{label}</label>
              <input
                type="number"
                min={1}
                className="input w-20 text-center !py-1.5"
                value={(settings as any)[key]}
                onChange={(e) => setSettings({ [key]: Math.max(1, Number(e.target.value) || 1) } as any)}
              />
            </div>
          ))}
          <label className="flex items-center justify-between text-sm">
            <span>自动开始休息</span>
            <input
              type="checkbox"
              checked={settings.autoStartBreak}
              onChange={(e) => setSettings({ autoStartBreak: e.target.checked })}
            />
          </label>
        </div>
      </Dialog>
    </>
  )
}

function progressPct(phase: string, secondsLeft: number, mode: 'focus' | 'short_break' | 'long_break', settings: { focus: number; shortBreak: number; longBreak: number }) {
  if (phase === 'idle') return 0
  const total = (mode === 'focus' ? settings.focus : mode === 'short_break' ? settings.shortBreak : settings.longBreak) * 60
  return total > 0 ? ((total - secondsLeft) / total) * 100 : 0
}
