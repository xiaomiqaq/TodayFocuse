import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Lightbulb, Plus } from 'lucide-react'
import { useIdeaStore, randomIdeaColor } from '@/stores/ideaStore'
import { Empty } from '@/components/ui/Empty'

// 根据内容长度决定气泡跨多少列,模拟瀑布流/砖块感
function sizeForContent(content: string): { colSpan: number; rowSpan: number; minH: number } {
  const len = content.length
  if (len < 12) return { colSpan: 1, rowSpan: 1, minH: 80 }
  if (len < 40) return { colSpan: 1, rowSpan: 1, minH: 110 }
  if (len < 100) return { colSpan: 2, rowSpan: 1, minH: 110 }
  return { colSpan: 2, rowSpan: 2, minH: 180 }
}

export function IdeasPage() {
  const navigate = useNavigate()
  const { ideas, load, add } = useIdeaStore()
  const [quickText, setQuickText] = useState('')

  useEffect(() => {
    load()
  }, [])

  const sorted = useMemo(
    () => [...ideas].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [ideas]
  )

  const onQuickAdd = async () => {
    const text = quickText.trim()
    if (!text) return
    const idea = await add({ content: text, color: randomIdeaColor() })
    setQuickText('')
    navigate(`/ideas/${idea.id}`)
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4 flex items-end justify-between">
        <div>
          <div className="text-xs text-muted mb-1">想法</div>
          <h1 className="text-3xl font-bold tracking-tight">灵感墙</h1>
        </div>
      </div>

      <div className="px-8 pb-4">
        <div className="card p-2 flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <Lightbulb size={15} />
          </div>
          <input
            className="flex-1 bg-transparent outline-none text-sm"
            placeholder="随手记一个想法,回车保存..."
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && onQuickAdd()}
          />
          <button
            className="btn-primary text-xs"
            onClick={onQuickAdd}
            disabled={!quickText.trim()}
          >
            <Plus size={14} /> 添加
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pb-8">
        {sorted.length === 0 ? (
          <Empty
            icon={<Lightbulb size={20} />}
            title="还没有想法"
            hint="任何闪过的念头都可以记下来 —— 不必完整,不必正确"
          />
        ) : (
          <div
            className="grid gap-3"
            style={{
              gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
              gridAutoRows: '8px',
              gridAutoFlow: 'dense'
            }}
          >
            {sorted.map((idea) => {
              const { colSpan, minH } = sizeForContent(idea.content)
              return (
                <button
                  key={idea.id}
                  onClick={() => navigate(`/ideas/${idea.id}`)}
                  className="group relative rounded-2xl p-4 text-left transition-all hover:-translate-y-1 hover:shadow-soft-lg overflow-hidden"
                  style={{
                    gridColumn: `span ${colSpan}`,
                    minHeight: minH,
                    backgroundColor: idea.color + '1a',
                    border: `1px solid ${idea.color}33`
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1"
                    style={{ backgroundColor: idea.color }}
                  />
                  <div
                    className="absolute -top-8 -right-8 w-24 h-24 rounded-full blur-2xl opacity-30 pointer-events-none"
                    style={{ backgroundColor: idea.color }}
                  />
                  <p className="text-sm whitespace-pre-wrap break-words relative" style={{ color: '#e2e8f0' }}>
                    {idea.content}
                  </p>
                  <div className="absolute bottom-2 right-3 text-[10px] text-muted opacity-0 group-hover:opacity-100 transition-opacity">
                    {idea.created_at.slice(0, 10)}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
