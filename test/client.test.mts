import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import {
  assertEightLocaleParity,
  createTestContext,
  installDomEnvironment,
  loadClientBundle,
} from '@miorin/dsh-plugin-test-kit'
import type { PeakClockPreference } from '../src/client/display-settings.ts'

const id = 'dsh-peak-clock'
const bundleName = '@miorin/dsh-peak-clock'
const footer = 'sidebar.footer.action'
const config = 'plugins.bundle.config'

const dom = installDomEnvironment({ fromUrl: import.meta.url })
after(() => { dom.restore() })

const bundle = loadClientBundle<{ inject: string[]; apply: (ctx: unknown) => void }>(
  new URL('../client.js', import.meta.url),
  { expectedId: bundleName },
)

type Translate = (key: string, values?: Record<string, string | number>) => string
type Session = { id: string; retainedBy: { mainView: number }; running?: boolean }
type Status = { running: boolean }
type Hook<T> = <R>(select: (snapshot: T) => R) => R
type FooterRenderProps = {
  wide?: boolean
  t?: Translate
  usePanelInfo?: Hook<{ activePanelId: string | null }>
  useSessions?: Hook<{ byId: Record<string, Session> }>
  useSessionStatus?: Hook<Map<string, Status> | Record<string, Status>>
}

function swapGlobal(target: Record<string, any>, name: string, value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(target, name)
  Object.defineProperty(target, name, {
    value,
    configurable: true,
    writable: true,
  })
  return () => {
    if (previous !== undefined) Object.defineProperty(target, name, previous)
    else Reflect.deleteProperty(target, name)
  }
}

function makeHarness(options: {
  initialStorage?: Record<string, string>
  now?: number
} = {}) {
  let currentNow = options.now ?? Date.parse('2026-11-24T10:30:00+08:00')
  dom.localStorage.setBlocked(false)
  dom.localStorage.clear()
  for (const [k, v] of Object.entries(options.initialStorage ?? {})) {
    dom.localStorage.setItem(k, v)
  }
  const timeouts = new Set<number>()
  let nextTimeout = 1
  const intervals = new Set<number>()
  let nextInterval = 1
  const visibilityListeners = new Set<EventListenerOrEventListenerObject>()

  const origNow = Date.now
  const origDocAdd = dom.document.addEventListener.bind(dom.document)
  const origDocRemove = dom.document.removeEventListener.bind(dom.document)
  const origWinListeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
  const origWinAdd = dom.window.addEventListener.bind(dom.window)
  const origWinRemove = dom.window.removeEventListener.bind(dom.window)

  const restore = [
    swapGlobal(Date, 'now', () => currentNow),
    swapGlobal(dom.window, 'setTimeout', (_cb: () => void, _delay?: number) => {
      const handle = nextTimeout++
      timeouts.add(handle)
      return handle
    }),
    swapGlobal(dom.window, 'clearTimeout', (handle: number) => {
      timeouts.delete(handle)
    }),
    swapGlobal(globalThis, 'setInterval', (_cb: () => void, delay?: number) => {
      assert.equal(delay, 1000)
      const handle = nextInterval++
      intervals.add(handle)
      return handle
    }),
    swapGlobal(globalThis, 'clearInterval', (handle: number) => {
      intervals.delete(handle)
    }),
    swapGlobal(dom.document, 'visibilityState', 'visible'),
    swapGlobal(dom.document, 'addEventListener', (type: string, listener: EventListenerOrEventListenerObject, opts?: any) => {
      if (type === 'visibilitychange') visibilityListeners.add(listener)
      return origDocAdd(type, listener, opts)
    }),
    swapGlobal(dom.document, 'removeEventListener', (type: string, listener: EventListenerOrEventListenerObject, opts?: any) => {
      if (type === 'visibilitychange') visibilityListeners.delete(listener)
      return origDocRemove(type, listener, opts)
    }),
    swapGlobal(dom.window, 'addEventListener', (type: string, listener: EventListenerOrEventListenerObject, opts?: any) => {
      let bucket = origWinListeners.get(type)
      if (!bucket) { bucket = new Set(); origWinListeners.set(type, bucket) }
      bucket.add(listener)
      return origWinAdd(type, listener, opts)
    }),
    swapGlobal(dom.window, 'removeEventListener', (type: string, listener: EventListenerOrEventListenerObject, opts?: any) => {
      origWinListeners.get(type)?.delete(listener)
      return origWinRemove(type, listener, opts)
    }),
  ]
  void origNow

  assert.deepEqual(Array.from(bundle.plugin.inject), ['slots', 'locale'])
  const ctx = createTestContext({ activeLocale: 'zh' })
  bundle.plugin.apply(ctx)

  const footerEntry = ctx.slots.require(footer)
  const configEntry = ctx.slots.require(config)
  assert.equal(footerEntry.options.locale, id)
  assert.equal(footerEntry.options.id, id)
  assert.equal(footerEntry.options.order, 200)
  assert.equal(configEntry.options.locale, id)
  assert.equal(configEntry.options.key, bundleName)

  const roots = bundle.createRootManager()
  const tFor = (lang = 'zh'): Translate => {
    ctx.locale.setLocale(lang)
    return ctx.locale.bind(id) as Translate
  }

  const idle: FooterRenderProps = {
    usePanelInfo: select => select({ activePanelId: null }),
    useSessions: select => select({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }),
    useSessionStatus: select => select(new Map([['s1', { running: false }]])),
  }

  return {
    storage: dom.localStorage,
    emitStorage(key: string | null) {
      dom.dispatchStorageEvent({ key })
    },
    listenerCount(type: string) {
      return origWinListeners.get(type)?.size ?? 0
    },
    ctx,
    tFor,
    slotCount: () => ctx.slots.size,
    getDictionaries: () => ctx.locale.getNamespace(id),
    setNow(instant: string) { currentNow = Date.parse(instant) },
    preference(): PeakClockPreference {
      return (footerEntry.component({ wide: true, t: tFor('zh') }) as { props: { preference: PeakClockPreference } }).props.preference
    },
    configPreference(): PeakClockPreference {
      return (configEntry.component({ view: 'page', t: tFor('zh') }) as { props: { preference: PeakClockPreference } }).props.preference
    },
    renderFooter(instant: string, overrides: FooterRenderProps = {}, lang = 'zh'): HTMLElement | null {
      currentNow = Date.parse(instant)
      roots.unmountAll()
      const mounted = roots.mountSlot(footerEntry, {
        ownerProps: { wide: true, t: tFor(lang), ...idle, ...overrides },
      })
      return mounted.container.firstElementChild as HTMLElement | null
    },
    renderConfig(view = 'page', lang = 'zh'): HTMLElement | null {
      roots.unmountAll()
      const mounted = roots.mountSlot(configEntry, {
        ownerProps: { view, t: tFor(lang) },
      })
      return mounted.container.firstElementChild as HTMLElement | null
    },
    cleanupEffects() {
      roots.unmountAll()
    },
    resources: () => ({
      timeouts: timeouts.size,
      intervals: intervals.size,
      visibilityListeners: visibilityListeners.size,
      localized: ctx.locale.namespaceCount > 0,
    }),
    dispose() {
      roots.unmountAll()
      ctx.disposeSync()
      ctx.assertClean()
      dom.localStorage.setBlocked(false)
      for (const fn of restore.reverse()) fn()
    },
  }
}

function stylesOf(element: HTMLElement): string {
  return element.querySelector('style')?.textContent ?? ''
}

function visibleTextOf(element: HTMLElement): string {
  const clone = element.cloneNode(true) as HTMLElement
  for (const style of clone.querySelectorAll('style')) style.remove()
  return clone.textContent ?? ''
}

test('registers footer (order 200), bundle config slot, and all 8 locales, then cleans up on dispose', () => {
  const h = makeHarness()
  assert.ok(!h.renderConfig('summary', 'zh'))
  const footerEl = h.renderFooter('2026-11-24T10:30:00+08:00')
  const settingsEl = h.renderConfig('page', 'zh')
  assert.ok(footerEl && settingsEl)
  assert.equal(h.preference(), h.configPreference())
  const dictionaries = h.getDictionaries()
  assertEightLocaleParity(dictionaries)
  for (const labels of Object.values(dictionaries)) {
    assert.ok(labels.displayStyle && labels.styleTimeline && labels.styleText)
    assert.ok(labels.showCountdown && labels.countdownFormat && labels.localizedFormat && labels.resetFormat)
    assert.ok(labels['state.peak'] && labels['state.valley'] && labels['state.holiday'])
    assert.ok(labels['to.peak'] && labels['to.valley'] && labels['to.holiday'])
    assert.ok(labels.uncovered && labels.coverage && labels['coverage.tail'])
  }
  h.dispose()
  assert.equal(h.slotCount(), 0)
  assert.equal(h.getDictionaries(), undefined)
})

test('timeline style defaults to the countdown capsule and can fall back to the dot', () => {
  const h = makeHarness()
  // Collapsed sidebar returns null and mounts no timer
  assert.ok(!h.renderFooter('2026-11-24T10:30:00+08:00', { wide: false }))
  assert.equal(h.resources().timeouts, 0)

  // Expanded sidebar defaults to the hollow capsule with the localized duration
  const defaultCapsule = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(defaultCapsule)
  assert.equal(defaultCapsule.className, 'dsh-peak-clock-timeline')
  assert.ok(defaultCapsule.querySelector('.dsh-peak-clock-countdown'))
  assert.equal(visibleTextOf(defaultCapsule), '1小时 30分')
  assert.match(defaultCapsule.style.getPropertyValue('--dsh-peak-line'), /linear-gradient\(in oklab to right/)
  assert.match(defaultCapsule.getAttribute('title') ?? '', /峰时 · DeepSeek · 北京时间 10:30/)
  assert.equal(h.resources().timeouts, 1)
  assert.equal(h.resources().visibilityListeners, 1)
  h.cleanupEffects()
  assert.equal(h.resources().timeouts, 0)
  assert.equal(h.resources().visibilityListeners, 0)

  // Turning the switch off restores the center dot
  const pref = h.preference()
  assert.equal(pref.setShowCountdown(false), true)
  const dotTree = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(dotTree)
  assert.ok(dotTree.querySelector('.dsh-peak-clock-dot'))
  assert.equal(visibleTextOf(dotTree), '')
  h.cleanupEffects()

  // Re-enabling the switch with a custom template renders the capsule
  assert.equal(pref.setShowCountdown(true), true)
  assert.equal(pref.setTemplate('HH:mm'), true)
  const customCapsule = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(customCapsule)
  assert.equal(visibleTextOf(customCapsule), '01:30')
  h.dispose()
})

test('each timeline segment highlights its Beijing interval on hover even with the countdown off', t => {
  const h = makeHarness()
  t.after(() => h.dispose())
  const now = '2026-11-24T02:30:00Z'
  const timeline = h.renderFooter(now)
  assert.ok(timeline)
  const intervals = ['04:30–09:00 谷时', '09:00–12:00 峰时', '12:00–14:00 谷时', '14:00–16:30 峰时']
  const summary = '峰时 · DeepSeek · 北京时间 10:30'
  for (const countdown of [true, false]) {
    if (!countdown) bundle.react.act!(() => { h.preference().setShowCountdown(false) })
    const caption = countdown ? `${summary} · 距下次换色还有 1小时 30分` : summary
    assert.equal(timeline.title, [caption, ...intervals].join('\n'))
    assert.equal(timeline.getAttribute('aria-label'), [caption, ...intervals].join(' · '))
    const segments = [...timeline.querySelectorAll<HTMLElement>('.dsh-peak-clock-segment')]
    assert.equal(segments.length, intervals.length)
    for (const [index, segment] of segments.entries()) {
      assert.equal(segment.getAttribute('aria-hidden'), 'true')
      const highlighted = [...intervals]
      highlighted[index] = `▸ ${intervals[index]}`
      assert.deepEqual(segment.title.split('\n'), [caption, ...highlighted])
    }
    // The center lies inside the second period, regardless of capsule width.
    assert.equal(segments[1].style.left, '37.5%')
    assert.equal(segments[1].style.right, '37.5%')
  }
})

test('timeline hover distinguishes both Beijing dates and flags an uncovered new year', t => {
  const h = makeHarness()
  t.after(() => h.dispose())
  const day = new Intl.DateTimeFormat(undefined, { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' })
  const dec = day.format(Date.parse('2026-12-31T15:00:00Z'))
  const jan = day.format(Date.parse('2026-12-31T16:00:00Z'))
  const holiday = h.renderFooter('2026-12-31T15:00:00Z', {}, 'en')
  assert.ok(holiday)
  assert.deepEqual(holiday.title.split('\n').slice(1), [
    `${dec} 17:00–${dec} 18:00 Peak hours`,
    `${dec} 18:00–${jan} 00:00 Off-peak hours`,
    `${jan} 00:00–${jan} 05:00 Public holiday`,
  ])
  const unknown = h.renderFooter('2027-12-31T15:00:00Z')
  assert.ok(unknown)
  assert.ok(unknown.title.endsWith(`${jan} 00:00–${jan} 05:00 节假日表未覆盖 2028`))
})

test('weekend countdown has room for the final Chinese unit before clipping', () => {
  const h = makeHarness()
  const timeline = h.renderFooter('2026-12-19T09:11:00+08:00')
  assert.ok(timeline)
  assert.equal(visibleTextOf(timeline), '1天 23小时 49分')
  const css = stylesOf(timeline)
  const capsule = css.match(/\.dsh-peak-clock-countdown\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(capsule, /\sinline-size: max-content;/)
  assert.match(capsule, /max-inline-size: 100cqi;/)
  assert.match(capsule, /padding-inline: 10px;/)
  assert.doesNotMatch(capsule, /text-overflow: ellipsis/)
  const label = css.match(/\.dsh-peak-clock-countdown > span\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(label, /white-space: pre;/)
  assert.match(label, /text-autospace: no-autospace;/)
  assert.match(label, /inline-size: calc\(100% \+ 8px\);/)
  assert.match(label, /justify-self: center;/)
  assert.match(label, /text-overflow: ellipsis;/)
  const center = timeline.querySelector('.dsh-peak-clock-countdown')
  assert.ok(center?.querySelector('span'))
  assert.equal(center.querySelector('span')?.textContent, '1天 23小时 49分')
  h.dispose()
})

test('timeline style degrades explicitly for uncovered years', () => {
  const h = makeHarness()
  const zh = h.renderFooter('2028-01-03T10:00:00+08:00', {}, 'zh')
  assert.ok(zh)
  assert.match(zh.className, /dsh-peak-clock-timeline dsh-peak-clock-muted/)
  assert.equal(visibleTextOf(zh), '节假日表未覆盖 2028')
  assert.match(zh.getAttribute('title') ?? '', /只覆盖到 2027/)
  assert.match(stylesOf(zh), /\.dsh-peak-clock-muted \.dsh-peak-clock-countdown\s*\{[^}]*white-space: pre-wrap;/)

  const en = h.renderFooter('2028-01-03T10:00:00+08:00', {}, 'en')
  assert.ok(en)
  assert.equal(visibleTextOf(en), 'no holiday table for 2028')
  h.dispose()
})

test('both display styles share balanced footer spacing in wide and rail layouts', () => {
  const h = makeHarness()
  const sharedRule = /:is\(\.dsh-peak-clock-timeline, \.dsh-pkc\)\s*\{[^}]*flex: 0 0 100%;[^}]*margin-block-start: 8px;[^}]*margin-block-end: 4px;/
  const railRule = /\.dsh-pkc-rail\s*\{[^}]*margin-block-end: 0;/
  const wrapRule = /div:has\(> \[data-slot="sidebar\.footer\.action"\] > \[data-slot-item\] > :is\(\.dsh-peak-clock-timeline, \.dsh-pkc\)\)\s*\{[^}]*flex-wrap: wrap;/

  const timeline = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(timeline)
  assert.match(stylesOf(timeline), wrapRule)
  assert.match(stylesOf(timeline), sharedRule)
  h.cleanupEffects()

  assert.equal(h.preference().setStyle('text'), true)
  const text = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(text)
  assert.match(stylesOf(text), wrapRule)
  assert.match(stylesOf(text), sharedRule)
  h.cleanupEffects()

  const rail = h.renderFooter('2026-11-24T10:30:00+08:00', { wide: false })
  assert.ok(rail)
  assert.match(rail.className, /dsh-pkc-rail/)
  assert.match(stylesOf(rail), sharedRule)
  assert.match(stylesOf(rail), railRule)
  h.dispose()
})

test('text style renders peak, valley, holiday, and uncovered states from the unified schedule', () => {
  const h = makeHarness({ initialStorage: { 'dsh.peak-clock.display-style': 'text' } })
  const cases = [
    ['2026-11-27T23:10:00+08:00', 'valley', '谷时 · 2天9小时后转峰'],
    ['2026-11-30T09:05:00+08:00', 'peak', '峰时 · 2小时55分后转谷'],
    ['2026-12-31T20:00:00+08:00', 'valley', '谷时 · 4小时0分后转节假日'],
    ['2027-01-01T10:00:00+08:00', 'holiday', '节假日 · 2天14小时后转谷'],
    ['2027-02-05T10:00:00+08:00', 'holiday', '节假日 · 8天14小时后转谷'],
    ['2027-02-14T10:00:00+08:00', 'valley', '谷时 · 23小时0分后转峰'],
    ['2027-02-15T09:30:00+08:00', 'peak', '峰时 · 2小时30分后转谷'],
    ['2027-09-15T10:00:00+08:00', 'holiday', '节假日 · 14小时0分后转谷'],
    ['2027-10-01T10:00:00+08:00', 'holiday', '节假日 · 6天14小时后转谷'],
    ['2028-01-03T10:00:00+08:00', 'muted', '节假日表未覆盖 2028'],
  ] as const

  for (const [instant, tone, expected] of cases) {
    const rendered = h.renderFooter(instant)
    assert.ok(rendered)
    assert.match(rendered.className, new RegExp(`dsh-pkc-${tone}`))
    assert.equal(visibleTextOf(rendered).trim(), expected)
    h.cleanupEffects()
  }

  // Localization in en and fr (including holiday)
  const peak = '2027-03-02T10:00:00+08:00'
  assert.equal(visibleTextOf(h.renderFooter(peak, {}, 'en')!).trim(), 'peak · 2h 0m to off-peak')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter(peak, {}, 'fr')!).trim(), 'heures pleines · 2 h 0 min avant les heures creuses')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter('2027-01-01T10:00:00+08:00', {}, 'en')!).trim(), 'holiday · 2d 14h to off-peak')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter('2028-01-03T10:00:00+08:00', {}, 'en')!).trim(), 'no holiday table for 2028')
  h.dispose()
})

test('the switch countdown is on by default and only an explicit opt-out disables it', () => {
  const initial = makeHarness()
  assert.equal(initial.preference().getShowCountdown(), true)
  initial.dispose()

  const optedOut = makeHarness({ initialStorage: { 'dsh.peak-clock.show-countdown': 'false' } })
  assert.equal(optedOut.preference().getShowCountdown(), false)
  optedOut.dispose()

  const unexpected = makeHarness({ initialStorage: { 'dsh.peak-clock.show-countdown': 'unexpected' } })
  assert.equal(unexpected.preference().getShowCountdown(), true)
  unexpected.dispose()
})

test('text style dims only while the visible main conversation runs and keeps a rail dot when collapsed', () => {
  const h = makeHarness({ initialStorage: { 'dsh.peak-clock.display-style': 'text' } })
  const holiday = '2027-01-01T10:00:00+08:00'
  const busy: FooterRenderProps = { useSessionStatus: select => select({ s1: { running: true } }) }

  const running = h.renderFooter(holiday, busy)
  assert.ok(running)
  assert.match(running.className, /dsh-pkc-muted/)
  assert.equal(h.resources().intervals, 1)
  h.cleanupEffects()
  assert.equal(h.resources().intervals, 0)

  const idle = h.renderFooter(holiday)
  assert.ok(idle)
  assert.match(idle.className, /dsh-pkc-holiday/)
  assert.equal(visibleTextOf(running), visibleTextOf(idle))
  h.cleanupEffects()

  const panelOpen = h.renderFooter(holiday, { ...busy, usePanelInfo: select => select({ activePanelId: 'settings' }) })
  assert.ok(panelOpen)
  assert.match(panelOpen.className, /dsh-pkc-holiday/)
  h.cleanupEffects()

  const rail = h.renderFooter('2027-03-02T10:00:00+08:00', { wide: false })
  assert.ok(rail)
  assert.match(rail.className, /dsh-pkc-rail/)
  assert.equal(visibleTextOf(rail).trim(), '')
  assert.equal(rail.getAttribute('title'), rail.getAttribute('aria-label'))
  assert.match(rail.getAttribute('title') ?? '', /峰时.*北京时间/)
  h.dispose()
})

test('settings panel mounts only on bundle config page, shows style selector, and toggles timeline controls', () => {
  const h = makeHarness()
  assert.equal(h.slotCount(), 2)

  // Default (timeline): SegmentedControl + Switch + Input + Button
  const timelinePanel = h.renderConfig('page', 'zh')
  assert.ok(timelinePanel)
  assert.equal(timelinePanel.className, 'knobs-panel dsh-peak-clock-settings')
  const cssText = stylesOf(timelinePanel)
  assert.doesNotMatch(cssText, /plugins\.detail\.section/)
  assert.match(cssText, /@container \(max-width: 520px\)/)
  assert.match(cssText, /\[data-dsh-aggregate-member\]/)
  const tabs = [...timelinePanel.querySelectorAll('[role="tab"]')].map(el => el.textContent)
  assert.deepEqual(tabs, ['时间线', '文字'])
  const switchBtn = timelinePanel.querySelector<HTMLButtonElement>('[role="switch"]')
  assert.ok(switchBtn)
  assert.equal(switchBtn.getAttribute('aria-checked'), 'true')
  assert.equal(switchBtn.getAttribute('aria-label'), '显示峰谷切换倒计时')
  assert.ok(timelinePanel.querySelector('input'))
  assert.ok(timelinePanel.querySelector('button[data-variant]'))

  // Switching to text via real DOM hides timeline-only countdown Switch & Input immediately
  const textTab = [...timelinePanel.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(el => el.textContent === '文字')
  assert.ok(textTab)
  bundle.react.act!(() => { textTab.click() })
  assert.equal(h.preference().getStyle(), 'text')
  const textPanel = h.renderConfig('page', 'zh')
  assert.ok(textPanel)
  assert.equal(textPanel.querySelectorAll('[role="tab"]').length, 2)
  assert.ok(!textPanel.querySelector('[role="switch"]'))
  assert.ok(!textPanel.querySelector('input'))

  // Footer immediately reflects text style without remounting
  const footerNow = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(footerNow)
  assert.match(footerNow.className, /dsh-pkc-peak/)
  h.dispose()
})

test('preferences persist under dsh.peak-clock.*, validate inputs, sync via storage events, and survive rejected writes', () => {
  const first = makeHarness({
    initialStorage: {
      'dsh.peak-clock.display-style': 'invalid-style',
      'dsh.peak-clock.show-countdown': 'true',
      'dsh.peak-clock.countdown-format': 'iso',
    },
  })
  const pref = first.preference()
  assert.equal(pref.getStyle(), 'timeline')
  assert.equal(pref.getShowCountdown(), true)
  assert.equal(pref.getTemplate(), '')

  let changes = 0
  const unsubscribe = pref.subscribe(() => { changes += 1 })
  assert.equal(pref.setStyle('text'), true)
  assert.equal(pref.getStyle(), 'text')
  assert.equal(pref.setStyle('unknown' as 'timeline'), false)
  assert.equal(pref.setTemplate(' HH:mm '), true)
  assert.equal(pref.setTemplate('HH:mm:ss'), false)
  assert.equal(pref.setShowCountdown(false), true)
  assert.equal(changes, 3)

  // Cross-window storage event sync
  first.emitStorage('unrelated.key')
  assert.equal(changes, 3)
  first.emitStorage('dsh.peak-clock.display-style')
  assert.equal(changes, 4)
  first.emitStorage('dsh.peak-clock.show-countdown')
  assert.equal(changes, 5)
  first.emitStorage('dsh.peak-clock.countdown-format')
  assert.equal(changes, 6)
  first.emitStorage(null)
  assert.equal(changes, 7)

  unsubscribe()
  assert.equal(first.listenerCount('storage'), 0)
  const snapshot = first.storage.snapshot()
  first.dispose()

  // Second mount restores saved preferences and survives storage failure
  const second = makeHarness({ initialStorage: snapshot })
  const restored = second.preference()
  assert.equal(restored.getStyle(), 'text')
  assert.equal(restored.getShowCountdown(), false)
  assert.equal(restored.getTemplate(), 'HH:mm')

  second.storage.setBlocked({ write: true })
  assert.equal(restored.setStyle('timeline'), false)
  assert.equal(restored.setShowCountdown(true), false)
  assert.equal(restored.setTemplate(''), false)
  assert.equal(restored.getStyle(), 'text')
  assert.equal(restored.getShowCountdown(), false)
  assert.equal(restored.getTemplate(), 'HH:mm')
  second.storage.setBlocked(false)
  assert.equal(restored.setTemplate(''), true)
  assert.equal(restored.getTemplate(), '')
  second.dispose()
})

test('resubscribing syncs all three preference keys mutated while unsubscribed', () => {
  const h = makeHarness()
  const pref = h.preference()
  const unsub = pref.subscribe(() => {})
  assert.equal(pref.getStyle(), 'timeline')
  assert.equal(pref.getShowCountdown(), true)
  assert.equal(pref.getTemplate(), '')

  unsub()
  assert.equal(h.listenerCount('storage'), 0)

  // Mutate all three keys directly while no subscriber is attached (no storage event emitted).
  h.storage.setItem('dsh.peak-clock.display-style', 'text')
  h.storage.setItem('dsh.peak-clock.show-countdown', 'false')
  h.storage.setItem('dsh.peak-clock.countdown-format', 'HH:mm')

  const resub = pref.subscribe(() => {})
  assert.equal(pref.getStyle(), 'text')
  assert.equal(pref.getShowCountdown(), false)
  assert.equal(pref.getTemplate(), 'HH:mm')
  resub()
  h.dispose()
})
