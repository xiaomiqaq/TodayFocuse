import { create } from 'zustand'
import type { PomodoroType } from '@/lib/types'
import { api } from '@/api'

type Phase = 'idle' | 'running' | 'paused'

interface Settings {
  focus: number
  shortBreak: number
  longBreak: number
  longEvery: number
  autoStartBreak: boolean
}

interface PomodoroStore {
  phase: Phase
  mode: PomodoroType
  secondsLeft: number
  taskId: number | null
  goalId: number | null
  completedFocusCount: number
  settings: Settings
  dockOpen: boolean
  start: (taskId?: number | null, goalId?: number | null) => void
  pause: () => void
  resume: () => void
  reset: () => void
  skip: () => void
  setMode: (m: PomodoroType) => void
  setTask: (taskId: number | null, goalId?: number | null) => void
  setSettings: (patch: Partial<Settings>) => void
  setDockOpen: (v: boolean) => void
  tick: (forceComplete?: boolean) => void
}

const DEFAULT_SETTINGS: Settings = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  longEvery: 4,
  autoStartBreak: true
}

const SETTINGS_KEY = 'todayfocuse.pomodoro.settings'

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
  } catch {}
  return DEFAULT_SETTINGS
}

function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)) } catch {}
}

export const usePomodoroStore = create<PomodoroStore>((set, get) => {
  const settings = loadSettings()
  return {
    phase: 'idle',
    mode: 'focus',
    secondsLeft: settings.focus * 60,
    taskId: null,
    goalId: null,
    completedFocusCount: 0,
    settings,
    dockOpen: false,

    start: (taskId = null, goalId = null) => {
      const s = get().settings
      set({
        phase: 'running',
        mode: 'focus',
        secondsLeft: s.focus * 60,
        taskId,
        goalId,
        dockOpen: true
      })
    },

    pause: () => set({ phase: 'paused' }),
    resume: () => set({ phase: 'running' }),

    reset: () => {
      const { mode, settings } = get()
      const mins = mode === 'focus' ? settings.focus : mode === 'short_break' ? settings.shortBreak : settings.longBreak
      set({ phase: 'idle', secondsLeft: mins * 60 })
    },

    skip: () => get().tick(true),

    setMode: (m) => {
      const s = get().settings
      const mins = m === 'focus' ? s.focus : m === 'short_break' ? s.shortBreak : s.longBreak
      set({ mode: m, phase: 'idle', secondsLeft: mins * 60 })
    },

    setTask: (taskId, goalId) => set({ taskId, goalId }),

    setSettings: (patch) => {
      const next = { ...get().settings, ...patch }
      saveSettings(next)
      const { mode } = get()
      const mins = mode === 'focus' ? next.focus : mode === 'short_break' ? next.shortBreak : next.longBreak
      set({ settings: next, secondsLeft: get().phase === 'idle' ? mins * 60 : get().secondsLeft })
    },

    setDockOpen: (v) => set({ dockOpen: v }),

    tick: (forceComplete = false) => {
      const { phase, mode, secondsLeft, taskId, goalId, settings, completedFocusCount } = get()
      if (phase !== 'running' && !forceComplete) return

      if (!forceComplete && secondsLeft > 1) {
        set({ secondsLeft: secondsLeft - 1 })
        return
      }

      // 完成
      const completedAt = new Date().toISOString()
      const mins = mode === 'focus' ? settings.focus : mode === 'short_break' ? settings.shortBreak : settings.longBreak
      api.pomodoro.save({
        taskId,
        goalId,
        durationMinutes: mins,
        type: mode,
        completedAt: completedAt,
        cancelled: false
      }).catch((e) => console.error('pomodoro save failed:', e))

      const nextMode: PomodoroType = mode === 'focus'
        ? (completedFocusCount + 1) % settings.longEvery === 0 ? 'long_break' : 'short_break'
        : 'focus'

      const nextMins = nextMode === 'focus' ? settings.focus : nextMode === 'short_break' ? settings.shortBreak : settings.longBreak
      const nextCount = mode === 'focus' ? completedFocusCount + 1 : completedFocusCount
      const title = mode === 'focus' ? '专注完成 🍅' : '休息结束'
      const body = mode === 'focus' ? '该休息一下了,喝杯水吧' : '开始新一轮专注吧'
      window.api.system.notify(title, body)

      set({
        mode: nextMode,
        phase: settings.autoStartBreak || nextMode === 'focus' ? 'running' : 'idle',
        secondsLeft: nextMins * 60,
        completedFocusCount: nextCount
      })
    }
  }
})

// 全局定时器,只在渲染进程一处维护
let timer: ReturnType<typeof setInterval> | null = null
if (typeof window !== 'undefined') {
  ;(window as any).__pomoStart = () => {
    if (timer) return
    timer = setInterval(() => usePomodoroStore.getState().tick(), 1000)
  }
  ;(window as any).__pomoStart()
}
