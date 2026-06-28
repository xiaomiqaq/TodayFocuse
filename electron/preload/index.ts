import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import type { Api } from '../../src/shared/types'

const api: Api = {
  goals: {
    list: () => ipcRenderer.invoke('goals:list'),
    create: (input) => ipcRenderer.invoke('goals:create', input),
    update: (id, patch) => ipcRenderer.invoke('goals:update', id, patch),
    remove: (id) => ipcRenderer.invoke('goals:remove', id)
  },
  milestones: {
    list: (goalId) => ipcRenderer.invoke('milestones:list', goalId),
    create: (input) => ipcRenderer.invoke('milestones:create', input),
    update: (id, patch) => ipcRenderer.invoke('milestones:update', id, patch),
    remove: (id) => ipcRenderer.invoke('milestones:remove', id)
  },
  tasks: {
    list: (filter) => ipcRenderer.invoke('tasks:list', filter ?? null),
    create: (input) => ipcRenderer.invoke('tasks:create', input),
    update: (id, patch) => ipcRenderer.invoke('tasks:update', id, patch),
    remove: (id) => ipcRenderer.invoke('tasks:remove', id),
    reorder: (ids) => ipcRenderer.invoke('tasks:reorder', ids),
    toggleCompletion: (taskId, dateKey) => ipcRenderer.invoke('tasks:toggleCompletion', taskId, dateKey),
    ensureDailyFocus: (date) => ipcRenderer.invoke('tasks:ensureDailyFocus', date),
    setDailyFocus: (input) => ipcRenderer.invoke('tasks:setDailyFocus', input)
  },
  pomodoro: {
    list: (filter) => ipcRenderer.invoke('pomodoro:list', filter ?? null),
    save: (input) => ipcRenderer.invoke('pomodoro:save', input)
  },
  reviews: {
    get: (date) => ipcRenderer.invoke('reviews:get', date),
    upsert: (input) => ipcRenderer.invoke('reviews:upsert', input)
  },
  stats: {
    range: (from, to) => ipcRenderer.invoke('stats:range', from, to)
  },
  system: {
    notify: (title, body) => ipcRenderer.invoke('system:notify', title, body),
    pomodoroComplete: (payload) => ipcRenderer.invoke('system:pomodoroComplete', payload),
    onPomodoroComplete: (cb) => {
      const handler = (_e: IpcRendererEvent, payload: { taskId: number | null; type: string }) =>
        cb(payload as { taskId: number | null; type: any })
      ipcRenderer.on('pomodoro:complete', handler)
      return () => ipcRenderer.removeListener('pomodoro:complete', handler)
    }
  },
  ideas: {
    list: () => ipcRenderer.invoke('ideas:list'),
    create: (input) => ipcRenderer.invoke('ideas:create', input),
    update: (id, patch) => ipcRenderer.invoke('ideas:update', id, patch),
    remove: (id) => ipcRenderer.invoke('ideas:remove', id)
  }
}

contextBridge.exposeInMainWorld('api', api)
