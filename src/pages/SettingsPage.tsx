import { useState } from 'react'
import { Settings as SettingsIcon, Check, AlertCircle } from 'lucide-react'
import { getApiBase, setApiBase, getApiToken, setApiToken } from '@/api/config'
import { http } from '@/api/client'

export function SettingsPage() {
  const [base, setBase] = useState(getApiBase())
  const [token, setToken] = useState(getApiToken())
  const [status, setStatus] = useState<'idle' | 'ok' | 'fail' | 'testing'>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  const save = async () => {
    setApiBase(base)
    setApiToken(token)
    setStatus('testing')
    try {
      await http<{ status: string }>('GET', '/api/v1/health')
      setStatus('ok')
    } catch (e) {
      setStatus('fail')
      setErrorMsg(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4">
        <div className="text-xs text-muted mb-1">设置</div>
        <h1 className="text-3xl font-bold tracking-tight">服务端连接</h1>
      </div>
      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="card p-5 max-w-xl space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-muted">API 地址</span>
            <input
              className="input"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              placeholder="http://localhost:3000"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted">API Token</span>
            <input
              className="input"
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="32 位随机字符串"
            />
          </label>
          <div className="flex items-center gap-3">
            <button className="btn-primary" onClick={save}>保存并测试</button>
            {status === 'ok' && (
              <span className="text-xs text-success flex items-center gap-1">
                <Check size={12} /> 连接成功
              </span>
            )}
            {status === 'fail' && (
              <span className="text-xs text-danger flex items-center gap-1">
                <AlertCircle size={12} /> {errorMsg || '连接失败'}
              </span>
            )}
            {status === 'testing' && (
              <span className="text-xs text-muted flex items-center gap-1">
                <SettingsIcon size={12} className="animate-spin" /> 测试中...
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted">
            Phase 1 阶段:Goals 走远程 API,其它领域仍走本地 SQLite。Phase 2 会全部切换。
          </p>
        </div>
      </div>
    </div>
  )
}
