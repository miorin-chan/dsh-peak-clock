import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  COVERED_YEARS,
  LAST_COVERED_YEAR,
  beijingYear,
  isCoveredAt,
  isCoveredYear,
  nextChangeAt,
  periodAt,
  timelineAt,
} from '../src/client/schedule.ts'

const beijing = (dateAndTime: string) => Date.parse(`${dateAndTime}+08:00`)
const hours = (count: number) => count * 3_600_000

test('weekday peak windows include the start and exclude the end', () => {
  for (const [hour, before, after] of [
    ['09:00', 'valley', 'peak'], ['12:00', 'peak', 'valley'],
    ['14:00', 'valley', 'peak'], ['18:00', 'peak', 'valley'],
  ]) {
    const edge = beijing(`2026-11-24T${hour}:00`)
    assert.equal(periodAt(edge - 1), before)
    assert.equal(periodAt(edge), after)
  }
})

test('full 2026 and 2027 holiday tables take precedence over weekday peaks and weekends', () => {
  assert.deepEqual(COVERED_YEARS, [2026, 2027])
  assert.equal(LAST_COVERED_YEAR, 2027)
  // Early 2026 statutory holidays carried over from dsh-peak-clock
  assert.equal(periodAt(beijing('2026-01-01T10:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-02-18T15:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-04-06T10:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-05-04T10:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-06-19T10:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-09-25T10:00:00')), 'holiday')
  assert.equal(periodAt(beijing('2026-10-05T10:00:00')), 'holiday')
  // 2027 statutory holidays and boundaries
  const holidayStart = beijing('2027-01-01T00:00:00')
  const holidayEnd = beijing('2027-01-04T00:00:00')
  assert.equal(periodAt(holidayStart - 1), 'valley')
  assert.equal(periodAt(holidayStart), 'holiday')
  assert.equal(periodAt(beijing('2027-01-01T09:00:00')), 'holiday')
  assert.equal(periodAt(holidayEnd - 1), 'holiday')
  assert.equal(periodAt(holidayEnd), 'valley')
  assert.equal(periodAt(beijing('2027-01-04T09:00:00')), 'peak')
  assert.equal(periodAt(beijing('2027-01-31T14:00:00')), 'valley') // Sunday adjusted to a working day
  assert.equal(periodAt(beijing('2027-06-09T14:00:00')), 'holiday') // single-day Dragon Boat holiday
  assert.equal(periodAt(beijing('2027-09-15T10:00:00')), 'holiday') // single-day Mid-Autumn holiday
})

test('the midpoint is now and the line shows the surrounding 12 hours', () => {
  const detroit = Date.parse('2026-11-23T21:30:00-05:00')
  const now = beijing('2026-11-24T10:30:00')
  const schedule = timelineAt(now)
  assert.deepEqual(timelineAt(detroit), schedule)
  assert.deepEqual(schedule, {
    covered: true, year: 2026, period: 'peak', start: now - hours(6), end: now + hours(6),
    segments: [
      { period: 'valley', start: now - hours(6), end: now - hours(1.5) },
      { period: 'peak', start: now - hours(1.5), end: now + hours(1.5) },
      { period: 'valley', start: now + hours(1.5), end: now + hours(3.5) },
      { period: 'peak', start: now + hours(3.5), end: now + hours(6) },
    ],
  })
})

test('holiday midnight changes the color even when the price stays at the off-peak rate', () => {
  const now = beijing('2026-09-25T01:30:00')
  const midnight = beijing('2026-09-25T00:00:00')
  assert.deepEqual(timelineAt(now), {
    covered: true, year: 2026, period: 'holiday', start: now - hours(6), end: now + hours(6),
    segments: [
      { period: 'valley', start: now - hours(6), end: midnight },
      { period: 'holiday', start: midnight, end: now + hours(6) },
    ],
  })
  const midday = beijing('2026-10-03T12:00:00')
  assert.deepEqual(timelineAt(midday).segments, [
    { period: 'holiday', start: midday - hours(6), end: midday + hours(6) },
  ])
})

test('a transition on the midpoint selects the new color and one on an endpoint creates no empty segment', () => {
  const before = beijing('2026-11-24T03:00:00')
  assert.deepEqual(timelineAt(before).segments, [
    { period: 'valley', start: before - hours(6), end: before + hours(6) },
  ])
  const at = beijing('2026-11-24T09:00:00')
  const atPeak = timelineAt(at)
  assert.equal(atPeak.period, 'peak')
  assert.deepEqual(atPeak.segments.slice(0, 2), [
    { period: 'valley', start: at - hours(6), end: at },
    { period: 'peak', start: at, end: at + hours(3) },
  ])
})

test('the countdown changes target at the same instant as the current color', () => {
  const noon = beijing('2026-11-24T12:00:00')
  assert.equal(nextChangeAt(noon - 1), noon)
  assert.equal(nextChangeAt(noon), beijing('2026-11-24T14:00:00'))
})

test('the countdown skips a full weekend, crosses 2026/2027, and spans continuous holidays', () => {
  assert.equal(nextChangeAt(beijing('2026-11-27T19:00:00')), beijing('2026-11-30T09:00:00'))
  assert.equal(nextChangeAt(beijing('2026-12-31T20:00:00')), beijing('2027-01-01T00:00:00'))
  const start = beijing('2027-02-05T00:00:00')
  const end = beijing('2027-02-14T00:00:00')
  assert.equal(nextChangeAt(start - 1), start)
  assert.equal(nextChangeAt(start), end)
  assert.equal(nextChangeAt(end), beijing('2027-02-15T09:00:00'))
})

test('uncovered years return undefined instead of silently guessing holidays', () => {
  assert.equal(isCoveredYear(2025), false)
  assert.equal(isCoveredYear(2026), true)
  assert.equal(isCoveredYear(2027), true)
  assert.equal(isCoveredYear(2028), false)
  assert.equal(isCoveredAt(Number.NaN), false)
  assert.equal(isCoveredAt(Number.POSITIVE_INFINITY), false)

  const in2028 = beijing('2028-01-03T10:00:00')
  assert.equal(beijingYear(in2028), 2028)
  assert.equal(isCoveredAt(in2028), false)
  assert.equal(periodAt(in2028), undefined)
  assert.equal(nextChangeAt(in2028), undefined)
  assert.deepEqual(timelineAt(in2028), {
    covered: false, year: 2028, period: undefined, start: in2028 - hours(6), end: in2028 + hours(6),
    segments: [{ period: undefined, start: in2028 - hours(6), end: in2028 + hours(6) }],
  })

  const in2025 = beijing('2025-12-31T23:00:00')
  assert.equal(periodAt(in2025), undefined)
  assert.equal(nextChangeAt(in2025), undefined)
})

test('boundaries adjacent to uncovered years mark the uncovered tail and do not fabricate a transition', () => {
  const late2027 = beijing('2027-12-31T20:00:00')
  assert.equal(periodAt(late2027), 'valley')
  assert.equal(nextChangeAt(late2027), undefined)
  const lateTimeline = timelineAt(late2027)
  assert.equal(lateTimeline.covered, true)
  assert.equal(lateTimeline.period, 'valley')
  assert.deepEqual(lateTimeline.segments, [
    { period: 'peak', start: beijing('2027-12-31T14:00:00'), end: beijing('2027-12-31T18:00:00') },
    { period: 'valley', start: beijing('2027-12-31T18:00:00'), end: beijing('2028-01-01T00:00:00') },
    { period: undefined, start: beijing('2028-01-01T00:00:00'), end: beijing('2028-01-01T02:00:00') },
  ])

  const early2026 = beijing('2026-01-01T01:00:00')
  const earlyTimeline = timelineAt(early2026)
  assert.equal(earlyTimeline.covered, true)
  assert.equal(earlyTimeline.period, 'holiday')
  assert.deepEqual(earlyTimeline.segments, [
    { period: undefined, start: beijing('2025-12-31T19:00:00'), end: beijing('2026-01-01T00:00:00') },
    { period: 'holiday', start: beijing('2026-01-01T00:00:00'), end: beijing('2026-01-01T07:00:00') },
  ])
})
