import { getApiBase, getApiToken } from './config'

export interface ApiError {
  code: string
  message: string
  details?: unknown
}

export async function http<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = getApiBase().replace(/\/$/, '')
  const token = getApiToken()
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })

  if (!res.ok) {
    let err: ApiError = { code: 'HTTP_ERROR', message: res.statusText }
    try {
      const payload = await res.json()
      if (payload?.error) err = payload.error as ApiError
    } catch {
      // response not JSON, use default
    }
    throw new Error(err.message)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}
