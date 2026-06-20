import { AppRoutes } from './router'
import { Sidebar } from './components/layout/Sidebar'
import { PomodoroDock } from './components/pomodoro/PomodoroDock'
import { ToastViewport } from './components/ui/Toast'

export default function App() {
  return (
    <div className="h-screen flex">
      <Sidebar />
      <main className="flex-1 overflow-y-auto">
        <AppRoutes />
      </main>
      <PomodoroDock />
      <ToastViewport />
    </div>
  )
}
