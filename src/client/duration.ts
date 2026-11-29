import type { Label } from './labels.js'

const MINUTES_PER_DAY = 24 * 60
const HOUR = 3_600_000
const DAY = 24 * HOUR

export type Lookup = (key: Label, values?: Record<string, string | number>) => string

/** Use the active locale's whole-minute duration labels (timeline capsule & tooltip). */
export function formatDuration(totalMinutes: number, lookup: Lookup): string {
  const days = Math.floor(totalMinutes / MINUTES_PER_DAY)
  const hours = Math.floor(totalMinutes / 60) % 24
  const minutes = totalMinutes % 60
  const units = [['days', days], ['hours', hours], ['minutes', minutes]] as const
  return units.filter(([, value]) => value > 0).map(([unit, value]) => lookup(unit, { value })).join(' ')
    || lookup('minutes', { value: 0 })
}

/** Compact countdown text for the text display style, matching whole days/hours/minutes/seconds. */
export function formatCompactRemain(ms: number, lookup: Lookup): string {
  const total = Math.max(0, ms)
  const days = Math.floor(total / DAY)
  const hours = Math.floor((total % DAY) / HOUR)
  const minutes = Math.floor((total % HOUR) / 60_000)
  const seconds = Math.floor((total % 60_000) / 1000)
  if (days > 0) return `${days}${lookup('dur.day')}${hours}${lookup('dur.hour')}`.trim()
  if (hours > 0) return `${hours}${lookup('dur.hour')}${minutes}${lookup('dur.min')}`.trim()
  if (minutes > 0) return `${minutes}${lookup('dur.min')}${seconds}${lookup('dur.sec')}`.trim()
  return `${seconds}${lookup('dur.sec')}`.trim()
}

/** Fill D, H and m tokens. Brackets quote literal text. */
export function formatDurationTemplate(totalMinutes: number, template: string): string | undefined {
  const parts = Array.from(template.matchAll(/\[([^\[\]]*)\]|(d+|h+|m+)|[^a-z\[\]]+/gi))
  const tokens = parts.flatMap(([, , token]) => token === undefined ? [] : [token])
  if (parts.map(([text]) => text).join('') !== template || tokens.length === 0 || tokens.some(token => token.length > 2)) {
    return undefined
  }

  const units = new Set(tokens.map(token => token[0].toLowerCase()))
  const hours = Math.floor(totalMinutes / 60)
  const minuteBase = units.has('h') ? 60 : units.has('d') ? MINUTES_PER_DAY : undefined
  const values = {
    d: Math.floor(totalMinutes / MINUTES_PER_DAY),
    h: units.has('d') ? hours % 24 : hours,
    m: minuteBase === undefined ? totalMinutes : totalMinutes % minuteBase,
  }
  return parts.map(([text, literal, token]) => {
    if (token === undefined) return literal ?? text
    const unit = token[0].toLowerCase() as keyof typeof values
    return String(values[unit]).padStart(token.length, '0')
  }).join('')
}
