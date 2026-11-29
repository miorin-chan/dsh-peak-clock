const HOUR = 3_600_000
const DAY = 24 * HOUR
const BEIJING_OFFSET = 8 * HOUR
const HALF_WINDOW = 6 * HOUR
const PEAK_WINDOWS = [[9, 12], [14, 18]] as const
const TRANSITION_HOURS = [0, ...PEAK_WINDOWS.flat()]

/**
 * Statutory holidays billed as off-peak all day (inclusive Beijing calendar dates).
 * 2026: 国办发明电〔2025〕7 号.
 * 2027: 国办发明电〔2026〕10 号 (published 2026-11-05).
 */
const HOLIDAYS = [
  // 2026
  ['2026-01-01', '2026-01-03'],
  ['2026-02-15', '2026-02-23'],
  ['2026-04-04', '2026-04-06'],
  ['2026-05-01', '2026-05-05'],
  ['2026-06-19', '2026-06-21'],
  ['2026-09-25', '2026-09-27'],
  ['2026-10-01', '2026-10-07'],
  // 2027
  ['2027-01-01', '2027-01-03'],
  ['2027-02-05', '2027-02-13'],
  ['2027-04-03', '2027-04-05'],
  ['2027-05-01', '2027-05-05'],
  ['2027-06-09', '2027-06-09'],
  ['2027-09-15', '2027-09-15'],
  ['2027-10-01', '2027-10-07'],
].map(([first, last]) => ({
  start: Date.parse(`${first}T00:00:00+08:00`),
  end: Date.parse(`${last}T00:00:00+08:00`) + DAY,
}))

/** Years with a verified statutory holiday table; outside them we refuse to guess. */
export const COVERED_YEARS: readonly number[] = [2026, 2027]
export const LAST_COVERED_YEAR = COVERED_YEARS[COVERED_YEARS.length - 1]

export type PricingPeriod = 'peak' | 'valley' | 'holiday'

export interface TimelineSegment {
  period: PricingPeriod | undefined
  start: number
  end: number
}

/** Beijing calendar year for an epoch millisecond. */
export function beijingYear(time: number): number {
  return new Date(time + BEIJING_OFFSET).getUTCFullYear()
}

/** Whether `year` has a verified statutory holiday table. */
export function isCoveredYear(year: number): boolean {
  return COVERED_YEARS.includes(year)
}

/** Whether `time` falls in a Beijing calendar year covered by the holiday table. */
export function isCoveredAt(time: number): boolean {
  return Number.isFinite(time) && isCoveredYear(beijingYear(time))
}

/**
 * Classify an instant using the DeepSeek direct API's Beijing calendar.
 * Returns `undefined` outside {@link COVERED_YEARS} so statutory holidays are
 * never silently misclassified as regular weekdays or off-peak days.
 */
export function periodAt(time: number): PricingPeriod | undefined {
  if (!isCoveredAt(time)) return undefined
  if (HOLIDAYS.some(({ start, end }) => start <= time && time < end)) return 'holiday'
  const beijing = new Date(time + BEIJING_OFFSET)
  const weekday = beijing.getUTCDay()
  if (weekday === 0 || weekday === 6) return 'valley'
  const hour = beijing.getUTCHours()
  return PEAK_WINDOWS.some(([start, end]) => start <= hour && hour < end) ? 'peak' : 'valley'
}

function* boundariesBetween(start: number, end: number): Generator<number> {
  const firstDay = Math.floor((start + BEIJING_OFFSET) / DAY) * DAY - BEIJING_OFFSET
  for (let day = firstDay; day < end; day += DAY) {
    for (const hour of TRANSITION_HOURS) {
      const at = day + hour * HOUR
      if (start < at && at < end) yield at
    }
  }
}

/**
 * Find the next period change, including one beyond the 12-hour timeline window.
 * Returns `undefined` when `now` is outside {@link COVERED_YEARS} or when the
 * next transition would require guessing in an uncovered year.
 */
export function nextChangeAt(now: number): number | undefined {
  const current = periodAt(now)
  if (current === undefined) return undefined
  // Outside the published holidays, even a full weekend ends within three days.
  const horizon = Math.max(now, HOLIDAYS.at(-1)?.end ?? now) + 3 * DAY
  for (const at of boundariesBetween(now, horizon)) {
    const next = periodAt(at)
    if (next === undefined) return undefined
    if (next !== current) return at
  }
  return undefined
}

/** Clip adjacent pricing periods to the 12-hour window. Boundaries are epoch milliseconds. */
export function timelineAt(now: number) {
  const year = beijingYear(now)
  const period = periodAt(now)
  const start = now - HALF_WINDOW
  const end = now + HALF_WINDOW
  const boundaries = [start, ...boundariesBetween(start, end), end]
  const segments: TimelineSegment[] = []
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const from = boundaries[index]
    const to = boundaries[index + 1]
    const segmentPeriod = periodAt(from)
    const previous = segments.at(-1)
    if (previous !== undefined && previous.period === segmentPeriod) previous.end = to
    else segments.push({ period: segmentPeriod, start: from, end: to })
  }
  return { covered: period !== undefined, year, period, start, end, segments }
}
