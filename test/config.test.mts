import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config } from '../index.js'

test('the host exposes three live display fields with the sidebar defaults', () => {
  const validate = (input: unknown) => Config['~standard'].validate(input)
  const defaults = validate({}).value
  assert.equal(defaults.style.get(), 'timeline')
  assert.equal(defaults.showCountdown.get(), true)
  assert.equal(defaults.template.get(), '')
  const custom = validate({ style: 'text', showCountdown: false, template: 'HH:mm' }).value
  assert.equal(custom.style.get(), 'text')
  assert.equal(custom.showCountdown.get(), false)
  assert.equal(custom.template.get(), 'HH:mm')
  for (const [key, value] of Object.entries({ style: 'other', showCountdown: 'false', template: 1 })) {
    const rejected = validate({ [key]: value })
    assert.equal(rejected.value, undefined)
    assert.ok(rejected.issues.some(issue => issue.path.includes(key)))
  }
})
