import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ChevronLeft, Trash2, Lightbulb, Check } from 'lucide-react'
import { useIdeaStore } from '@/stores/ideaStore'
import { Empty } from '@/components/ui/Empty'

const COLOR_OPTIONS = [
  '#6366f1', '#ec4899', '#f59e0b', '#10b981',
  '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'
]

export function IdeaEditPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const ideaId = Number(id)

  const { ideas, load, update, remove, getById } = useIdeaStore()

  const [content, setContent] = useState('')
  const [color, setColor] = useState<string>('#6366f1')
  const [savedTick, setSavedTick] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (ideas.length === 0) load()
  }, [])

  const idea = getById(ideaId)

  useEffect(() => {
    if (idea) {
      setContent(idea.content)
      setColor(idea.color)
    }
  }, [idea?.id])

  useEffect(() => {
    if (!idea) return
    if (content === idea.content && color === idea.color) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      update(idea.id, { content, color }).then(() => setSavedTick((t) => t + 1))
    }, 500)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [content, color])

  if (!idea) {
    return (
      <div className="h-full flex items-center justify-center">
        <Empty
          icon={<Lightbulb size={20} />}
          title="想法不存在"
          hint="可能已被删除"
          action={<button className="btn-primary" onClick={() => navigate('/ideas')}>返回灵感墙</button>}
        />
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-6 pb-2 flex items-center justify-between">
        <button
          onClick={() => navigate('/ideas')}
          className="flex items-center gap-1.5 text-xs text-muted hover:text-fg transition-colors"
        >
          <ChevronLeft size={14} />
          灵感墙
        </button>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-muted flex items-center gap-1">
            <Check size={11} className="text-success" />
            {savedTick > 0 ? '已保存' : '自动保存'}
          </span>
          <button
            className="btn-ghost !p-1.5 text-muted hover:!text-danger"
            onClick={() => {
              if (confirm('确定删除此想法?')) {
                remove(idea.id).then(() => navigate('/ideas'))
              }
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="max-w-2xl mx-auto space-y-4">
          <div
            className="rounded-2xl overflow-hidden relative"
            style={{
              backgroundColor: color + '14',
              border: `1px solid ${color}33`
            }}
          >
            <div className="h-1" style={{ backgroundColor: color }} />
            <div
              className="absolute -top-10 -right-10 w-32 h-32 rounded-full blur-3xl opacity-25 pointer-events-none"
              style={{ backgroundColor: color }}
            />
            <textarea
              className="relative w-full bg-transparent outline-none resize-none p-6 text-base leading-relaxed whitespace-pre-wrap"
              style={{ color: '#e2e8f0', minHeight: '50vh' }}
              placeholder="把这个想法写完整..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              autoFocus
            />
          </div>

          <div className="card p-4">
            <div className="text-[11px] text-muted mb-2.5">颜色</div>
            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className="w-7 h-7 rounded-full transition-transform hover:scale-110 relative"
                  style={{ backgroundColor: c }}
                >
                  {color === c && (
                    <Check size={13} className="absolute inset-0 m-auto text-white" strokeWidth={3} />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-muted text-center">
            创建于 {idea.created_at.slice(0, 10)} · 更新于 {idea.updated_at.slice(0, 10)}
          </div>
        </div>
      </div>
    </div>
  )
}
