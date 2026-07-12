import { useState } from 'react'
import { Check } from 'lucide-react'

const API_BASE_KEY = 'tf_api_base'
const API_TOKEN_KEY = 'tf_api_token'

export function SettingsPage() {
  const [base, setBase] = useState(() =>
    localStorage.getItem(API_BASE_KEY) ?? 'http://localhost:3000')
  const [token, setToken] = useState(() => localStorage.getItem(API_TOKEN_KEY) ?? '')
  const [saved, setSaved] = useState(false)

  const save = () => {
    localStorage.setItem(API_BASE_KEY, base.replace(/\/$/, ''))
    localStorage.setItem(API_TOKEN_KEY, token)
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  return (
    <div className="h-full flex flex-col">
      <div className="px-8 pt-8 pb-4">
        <div className="text-xs text-muted mb-1">设置</div>
        <h1 className="text-3xl font-bold tracking-tight">同步配置</h1>
      </div>
      <div className="flex-1 overflow-y-auto px-8 pb-8">
        <div className="card p-5 max-w-xl space-y-4">
          <label className="block space-y-1">
            <span className="text-xs text-muted">同步服务端地址</span>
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
            <button className="btn-primary" onClick={save}>保存</button>
            {saved && (
              <span className="text-xs text-success flex items-center gap-1">
                <Check size={12} /> 已保存
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted">
            Phase A:数据已全部走本地 IPC。这两项配置将在 Phase C 的同步 worker 中读取并发起 HTTP 请求。
          </p>
        </div>
      </div>
    </div>
  )
}
