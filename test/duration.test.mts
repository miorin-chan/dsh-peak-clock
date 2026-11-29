import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatCompactRemain, formatDuration, formatDurationTemplate } from '../src/client/duration.ts'
import { LABELS, type Label } from '../src/client/labels.ts'

function translator(lang: keyof typeof LABELS) {
  return (key: Label, values?: Record<string, string | number>) => {
    let text = LABELS[lang][key]
    if (values !== undefined) {
      for (const [name, replacement] of Object.entries(values)) {
        text = text.replaceAll(`{${name}}`, String(replacement))
      }
    }
    return text
  }
}

test('the localized timeline duration format uses minute, hour and day labels', () => {
  const zh = translator('zh')
  assert.equal(formatDuration(0, zh), '0分')
  assert.equal(formatDuration(112, zh), '1小时 52分')
  assert.equal(formatDuration(12945, zh), '8天 23小时 45分')
  assert.equal(formatDuration(147, translator('en')), '2h 27m')
})

test('custom formatting pads units and preserves the whole countdown across days', () => {
  const cases = [
    [7, 'HH:mm', '00:07'],
    [147, 'HH:mm', '02:27'],
    [147, 'H小时 m分', '2小时 27分'],
    [147, 'm分', '147分'],
    [1567, 'hh:MM', '26:07'],
    [1567, 'DD天 HH:mm', '01天 02:07'],
    [1567, 'D天 m分', '1天 127分'],
    [12945, 'D[d] H[h] mm[m]', '8d 23h 45m'],
  ] as const
  for (const [minutes, template, expected] of cases) {
    assert.equal(formatDurationTemplate(minutes, template), expected)
  }
})

test('custom formatting rejects unknown, malformed and literal-only templates', () => {
  for (const template of ['', 'iso', 'localized', 'HH:mm:ss', 'HHH:mm', 'HH:[text', 'HH:]m', '[HH]', '2:27']) {
    assert.equal(formatDurationTemplate(147, template), undefined)
  }
})

test('compact text countdown formats days, hours, minutes, and seconds per locale', () => {
  const zh = translator('zh')
  const en = translator('en')
  const fr = translator('fr')
  assert.equal(formatCompactRemain(0, zh), '0秒')
  assert.equal(formatCompactRemain(-5000, zh), '0秒')
  assert.equal(formatCompactRemain(45_000, zh), '45秒')
  assert.equal(formatCompactRemain(3 * 60_000 + 12_000, zh), '3分12秒')
  assert.equal(formatCompactRemain(2 * 3_600_000 + 55 * 60_000, zh), '2小时55分')
  assert.equal(formatCompactRemain(2 * 86_400_000 + 9 * 3_600_000, zh), '2天9小时')
  assert.equal(formatCompactRemain(2 * 3_600_000, en), '2h 0m')
  assert.equal(formatCompactRemain(2 * 3_600_000, fr), '2 h 0 min')
})
