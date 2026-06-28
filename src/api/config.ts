const API_BASE_KEY = 'tf_api_base'
const API_TOKEN_KEY = 'tf_api_token'

export function getApiBase(): string {
  const envBase = (import.meta.env as unknown as Record<string, string | undefined>).VITE_API_BASE
  return localStorage.getItem(API_BASE_KEY) ?? envBase ?? 'http://localhost:3000'
}

export function setApiBase(base: string): void {
  localStorage.setItem(API_BASE_KEY, base.replace(/\/$/, ''))
}

export function getApiToken(): string {
  return localStorage.getItem(API_TOKEN_KEY) ?? ''
}

export function setApiToken(token: string): void {
  localStorage.setItem(API_TOKEN_KEY, token)
}
