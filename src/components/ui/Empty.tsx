import { cn } from '@/lib/utils'

interface EmptyProps {
  icon: React.ReactNode
  title: string
  hint?: string
  action?: React.ReactNode
  className?: string
}

export function Empty({ icon, title, hint, action, className }: EmptyProps) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center py-12 px-4', className)}>
      <div className="w-12 h-12 rounded-2xl bg-surface-2 flex items-center justify-center text-muted mb-3">
        {icon}
      </div>
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="text-xs text-muted mt-1 max-w-xs">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
