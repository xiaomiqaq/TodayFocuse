import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { format, parseISO } from 'date-fns'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export function todayKey(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

export function toDateKey(d: string | Date): string {
  return format(typeof d === 'string' ? parseISO(d) : d, 'yyyy-MM-dd')
}

export function prettyDate(d: string | Date): string {
  return format(typeof d === 'string' ? parseISO(d) : d, 'M月d日 EEE')
}

export function prettyTime(d: string | Date): string {
  return format(typeof d === 'string' ? parseISO(d) : d, 'HH:mm')
}

export const PRIORITY_LABELS: Record<number, string> = {
  0: '低',
  1: '中',
  2: '高'
}

export const PRIORITY_COLORS: Record<number, string> = {
  0: 'text-muted',
  1: 'text-warning',
  2: 'text-danger'
}

export const REPEAT_LABELS: Record<string, string> = {
  none: '不重复',
  daily: '每天',
  weekdays: '工作日',
  weekly: '每周'
}

export const GOAL_LEVEL_LABELS: Record<string, string> = {
  big: '目标',
  small: '子目标'
}

export const GOAL_LEVEL_ORDER: string[] = ['big', 'small']

export const GOAL_LEVEL_HINTS: Record<string, string> = {
  big: '顶层目标,需要继续拆解为子目标',
  small: '已拆到底,可直接关联任务'
}

export const GOAL_COLORS = [
  '#6366f1', '#ec4899', '#f59e0b', '#10b981',
  '#06b6d4', '#8b5cf6', '#ef4444', '#14b8a6'
]
