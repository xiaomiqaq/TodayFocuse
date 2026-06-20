import { create } from 'zustand'
import { useEffect } from 'react'
import { CheckCircle2, Info, AlertCircle } from 'lucide-react'

type ToastType = 'success' | 'info' | 'error'
interface ToastItem { id: number; type: ToastType; text: string }

interface ToastStore {
  items: ToastItem[]
  show: (type: ToastType, text: string) => void
  remove: (id: number) => void
}

let nextId = 1
export const useToast = create<ToastStore>((set) => ({
  items: [],
  show: (type, text) => {
    const id = nextId++
    set((s) => ({ items: [...s.items, { id, type, text }] }))
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), 2400)
  },
  remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) }))
}))

const ICONS = {
  success: <CheckCircle2 size={16} className="text-success" />,
  info: <Info size={16} className="text-accent" />,
  error: <AlertCircle size={16} className="text-danger" />
}

export function ToastViewport() {
  const items = useToast((s) => s.items)
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 items-center pointer-events-none">
      {items.map((t) => (
        <div key={t.id} className="card !rounded-xl px-3.5 py-2 flex items-center gap-2 text-sm shadow-soft-lg animate-fade-in">
          {ICONS[t.type]}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  )
}

export function useToastAuto() {
  const show = useToast((s) => s.show)
  useEffect(() => {
    // 占位,便于未来挂全局快捷键提示等
  }, [])
  return show
}
