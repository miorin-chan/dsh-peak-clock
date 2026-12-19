import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import type { PeakClockPreference } from '../src/client/display-settings.ts'

const id = 'dsh-peak-clock'
const bundleName = '@miorin/dsh-peak-clock'
const footer = 'sidebar.footer.action'
const config = 'plugins.bundle.config'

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
type Entry = (props: FooterRenderProps & { view?: string }) => React.ReactElement<{
  preference: PeakClockPreference
  [key: string]: unknown
}> | null

const fakePrimitives = {
  Button: () => null,
  Input: () => null,
  SegmentedControl: () => null,
  Switch: () => null,
  IconClockOutlineMedium: () => null,
  IconEyeOutlineMedium: () => null,
  IconRefreshOutlineRegular: () => null,
  IconSlidersTwoOutlineMedium: () => null,
}

function makeBrowser(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial))
  const listeners = new Map<string, Set<(event: unknown) => void>>()
  const timeouts = new Set<number>()
  let nextTimeout = 1
  return {
    data,
    timeouts,
    browser: {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, value) },
      },
      addEventListener: (type: string, listener: (event: unknown) => void) => {
        let bucket = listeners.get(type)
        if (!bucket) {
          bucket = new Set()
          listeners.set(type, bucket)
        }
        bucket.add(listener)
      },
      removeEventListener: (type: string, listener: (event: unknown) => void) => {
        listeners.get(type)?.delete(listener)
      },
      setTimeout: (_cb: () => void, _delay: number) => {
        const handle = nextTimeout++
        timeouts.add(handle)
        return handle
      },
      clearTimeout: (handle: number) => {
        timeouts.delete(handle)
      },
    },
    emitStorage(key: string | null) {
      for (const listener of listeners.get('storage') ?? []) listener({ key })
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0
    },
  }
}

function makeHarness(options: {
  initialStorage?: Record<string, string>
  now?: number
} = {}) {
  let currentNow = options.now ?? Date.parse('2026-11-24T10:30:00+08:00')
  const env = makeBrowser(options.initialStorage)
  const intervals = new Set<number>()
  const docListeners = new Map<string, Set<() => void>>()
  const effects: Array<() => void> = []
  let nextId = 0

  class Clock extends Date {
    static now() { return currentNow }
  }

  const stubReact = {
    ...React,
    useId: () => `:pkc-${nextId++}:`,
    useState: <T,>(initial: T | (() => T)) => [typeof initial === 'function' ? (initial as () => T)() : initial, () => {}] as const,
    useEffect: (setup: () => (() => void) | void) => {
      const cleanup = setup()
      if (typeof cleanup === 'function') effects.push(cleanup)
    },
    useSyncExternalStore: (subscribe: (cb: () => void) => () => void, getSnapshot: () => unknown) => {
      void subscribe
      return getSnapshot()
    },
  }

  let plugin: { inject: string[]; apply: (ctx: unknown) => void } | undefined
  runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), {
    Date: Clock,
    setInterval: (_cb: () => void, delay: number) => {
      assert.equal(delay, 1000)
      const handle = intervals.size + 1
      intervals.add(handle)
      return handle
    },
    clearInterval: (handle: number) => { intervals.delete(handle) },
    document: {
      visibilityState: 'visible',
      addEventListener: (type: string, listener: () => void) => {
        let bucket = docListeners.get(type)
        if (!bucket) {
          bucket = new Set()
          docListeners.set(type, bucket)
        }
        bucket.add(listener)
      },
      removeEventListener: (type: string, listener: () => void) => {
        docListeners.get(type)?.delete(listener)
      },
    },
    window: {
      ...env.browser,
      __ModuleLoader__: {
        load: ({ id: loadedId, factory }: { id: string; factory: (req: (name: string) => unknown) => typeof plugin }) => {
          assert.equal(loadedId, bundleName)
          plugin = factory((name: string) => {
            if (name === 'react') return stubReact
            if (name === 'react/jsx-runtime') return jsxRuntime
            if (name === '@deepseek-ai/dsh-client-ui-primitives') return fakePrimitives
            throw new Error(`Unexpected module request: ${name}`)
          })
        },
      },
    },
  })
  assert.ok(plugin)
  assert.deepEqual(Array.from(plugin.inject), ['slots', 'locale'])

  const disposers: Array<() => void> = []
  const dictionaries = new Map<string, Record<string, string>>()
  const entries = new Map<string, Entry>()

  plugin.apply({
    effect: (activate: () => () => void) => disposers.push(activate()),
    locale: {
      register: (namespace: string, labels: Record<string, Record<string, string>>) => {
        assert.equal(namespace, id)
        for (const [locale, dictionary] of Object.entries(labels)) dictionaries.set(locale, dictionary)
        return () => dictionaries.clear()
      },
    },
    slots: {
      inject: (name: string, activate: () => () => void) => {
        assert.ok(name === footer || name === config)
        disposers.push(activate())
      },
      register: (meta: { name: string; id?: string; key?: string; order?: number; locale: string }, render: Entry) => {
        assert.equal(meta.locale, id)
        if (meta.name === footer) {
          assert.equal(meta.id, id)
          assert.equal(meta.order, 200)
        } else {
          assert.equal(meta.name, config)
          assert.equal(meta.key, bundleName)
        }
        entries.set(meta.name, render)
        return () => { entries.delete(meta.name) }
      },
    },
  })

  const tFor = (lang = 'zh'): Translate => (key, values) => {
    let text = dictionaries.get(lang)?.[key] ?? key
    if (values !== undefined) {
      for (const [name, replacement] of Object.entries(values)) {
        text = text.replaceAll(`{${name}}`, String(replacement))
      }
    }
    return text
  }

  const idle: FooterRenderProps = {
    usePanelInfo: select => select({ activePanelId: null }),
    useSessions: select => select({ byId: { s1: { id: 's1', retainedBy: { mainView: 1 } } } }),
    useSessionStatus: select => select(new Map([['s1', { running: false }]])),
  }

  function expand(element: React.ReactElement | null): React.ReactElement | null {
    let current = element
    while (current !== null && typeof current.type === 'function') {
      current = (current.type as (props: unknown) => React.ReactElement | null)(current.props)
    }
    return current
  }

  return {
    env,
    entries,
    dictionaries,
    tFor,
    setNow(instant: string) { currentNow = Date.parse(instant) },
    preference(): PeakClockPreference {
      const el = entries.get(footer)?.({ wide: true, t: tFor('zh') })
      assert.ok(el)
      return el.props.preference
    },
    renderFooter(instant: string, overrides: FooterRenderProps = {}, lang = 'zh') {
      currentNow = Date.parse(instant)
      const root = entries.get(footer)?.({ wide: true, t: tFor(lang), ...idle, ...overrides }) ?? null
      return expand(root)
    },
    renderConfig(view = 'page', lang = 'zh') {
      const root = entries.get(config)?.({ view, t: tFor(lang) }) ?? null
      return expand(root)
    },
    cleanupEffects() {
      for (const cleanup of effects.splice(0).reverse()) cleanup()
    },
    resources: () => ({
      timeouts: env.timeouts.size,
      intervals: intervals.size,
      visibilityListeners: docListeners.get('visibilitychange')?.size ?? 0,
      localized: dictionaries.size > 0,
    }),
    dispose() {
      for (const cleanup of effects.splice(0).reverse()) cleanup()
      for (const dispose of disposers.splice(0).reverse()) dispose()
    },
  }
}

function stylesOf(element: React.ReactElement): string {
  const children = React.Children.toArray((element.props as { children: React.ReactNode }).children)
  const style = children.find(child => React.isValidElement(child) && child.type === 'style')
  assert.ok(React.isValidElement<{ children: string }>(style))
  return style.props.children
}

function visibleTextOf(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(visibleTextOf).join('')
  if (React.isValidElement(node)) {
    if (node.type === 'style') return ''
    return visibleTextOf((node.props as { children?: React.ReactNode }).children)
  }
  return ''
}

test('registers footer (order 200), bundle config slot, and all 8 locales, then cleans up on dispose', () => {
  const h = makeHarness()
  const renderFooter = h.entries.get(footer)
  const renderConfig = h.entries.get(config)
  assert.ok(renderFooter && renderConfig)
  assert.equal(renderConfig({ view: 'summary', t: h.tFor('zh') }), null)
  const footerEl = renderFooter({ wide: true, t: h.tFor('zh') })
  const settingsEl = renderConfig({ view: 'page', t: h.tFor('zh') })
  assert.ok(React.isValidElement(footerEl) && React.isValidElement(settingsEl))
  assert.equal(footerEl.props.preference, settingsEl.props.preference)
  assert.deepEqual([...h.dictionaries.keys()].sort(), ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh'])
  for (const labels of h.dictionaries.values()) {
    assert.ok(labels.displayStyle && labels.styleTimeline && labels.styleText)
    assert.ok(labels.showCountdown && labels.countdownFormat && labels.localizedFormat && labels.resetFormat)
    assert.ok(labels['state.peak'] && labels['state.valley'] && labels['state.holiday'])
    assert.ok(labels['to.peak'] && labels['to.valley'] && labels['to.holiday'])
    assert.ok(labels.uncovered && labels.coverage && labels['coverage.tail'])
  }
  h.dispose()
  assert.equal(h.entries.size, 0)
  assert.equal(h.dictionaries.size, 0)
})

test('timeline style defaults to the countdown capsule and can fall back to the dot', () => {
  const h = makeHarness()
  // Collapsed sidebar returns null and mounts no timer
  assert.equal(h.renderFooter('2026-11-24T10:30:00+08:00', { wide: false }), null)
  assert.equal(h.resources().timeouts, 0)

  // Expanded sidebar defaults to the hollow capsule with the localized duration
  const defaultCapsule = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(defaultCapsule)
  assert.equal((defaultCapsule.props as { className?: string }).className, 'dsh-peak-clock-timeline')
  const capsuleChildren = React.Children.toArray((defaultCapsule.props as { children?: React.ReactNode }).children) as React.ReactElement[]
  assert.ok(capsuleChildren.some(child => String((child.props as { className?: string }).className).includes('dsh-peak-clock-countdown')))
  assert.equal(visibleTextOf(defaultCapsule), '1小时 30分')
  const styleProp = (defaultCapsule.props as { style?: Record<string, string> }).style ?? {}
  assert.match(styleProp['--dsh-peak-line'] ?? '', /linear-gradient\(in oklab to right/)
  assert.match(String((defaultCapsule.props as { title?: string }).title), /峰时 · DeepSeek · 北京时间 10:30/)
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
  const dotChildren = React.Children.toArray((dotTree.props as { children?: React.ReactNode }).children) as React.ReactElement[]
  const centerDot = dotChildren.find(child => String((child.props as { className?: string }).className).includes('dsh-peak-clock-dot'))
  assert.ok(centerDot)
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
  const children = React.Children.toArray((timeline.props as { children: React.ReactNode }).children)
  const center = children.find(child => visibleTextOf(child) === '1天 23小时 49分')
  assert.ok(React.isValidElement<{ children: React.ReactNode }>(center))
  assert.ok(React.isValidElement(center.props.children) && center.props.children.type === 'span')
  h.dispose()
})

test('timeline style degrades explicitly for uncovered years', () => {
  const h = makeHarness()
  const zh = h.renderFooter('2028-01-03T10:00:00+08:00', {}, 'zh')
  assert.ok(zh)
  assert.match(String((zh.props as { className?: string }).className), /dsh-peak-clock-timeline dsh-peak-clock-muted/)
  assert.equal(visibleTextOf(zh), '节假日表未覆盖 2028')
  assert.match(String((zh.props as { title?: string }).title), /只覆盖到 2027/)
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
  assert.match(String((rail.props as { className?: string }).className), /dsh-pkc-rail/)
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
    assert.match(String((rendered.props as { className?: string }).className), new RegExp(`dsh-pkc-${tone}`))
    assert.equal(visibleTextOf(rendered).trim(), expected)
    h.cleanupEffects()
  }

  // Localization in en and fr (including holiday)
  const peak = '2027-03-02T10:00:00+08:00'
  assert.equal(visibleTextOf(h.renderFooter(peak, {}, 'en')).trim(), 'peak · 2h 0m to off-peak')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter(peak, {}, 'fr')).trim(), 'heures pleines · 2 h 0 min avant les heures creuses')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter('2027-01-01T10:00:00+08:00', {}, 'en')).trim(), 'holiday · 2d 14h to off-peak')
  h.cleanupEffects()
  assert.equal(visibleTextOf(h.renderFooter('2028-01-03T10:00:00+08:00', {}, 'en')).trim(), 'no holiday table for 2028')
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
  assert.match(String((running.props as { className?: string }).className), /dsh-pkc-muted/)
  assert.equal(h.resources().intervals, 1)
  h.cleanupEffects()
  assert.equal(h.resources().intervals, 0)

  const idle = h.renderFooter(holiday)
  assert.ok(idle)
  assert.match(String((idle.props as { className?: string }).className), /dsh-pkc-holiday/)
  assert.equal(visibleTextOf(running), visibleTextOf(idle))
  h.cleanupEffects()

  const panelOpen = h.renderFooter(holiday, { ...busy, usePanelInfo: select => select({ activePanelId: 'settings' }) })
  assert.ok(panelOpen)
  assert.match(String((panelOpen.props as { className?: string }).className), /dsh-pkc-holiday/)
  h.cleanupEffects()

  const rail = h.renderFooter('2027-03-02T10:00:00+08:00', { wide: false })
  assert.ok(rail)
  assert.match(String((rail.props as { className?: string }).className), /dsh-pkc-rail/)
  assert.equal(visibleTextOf(rail).trim(), '')
  assert.equal((rail.props as { title?: string }).title, (rail.props as { 'aria-label'?: string })['aria-label'])
  assert.match(String((rail.props as { title?: string }).title), /峰时.*北京时间/)
  h.dispose()
})

test('settings panel mounts only on bundle config page, shows style selector, and toggles timeline controls', () => {
  const h = makeHarness()
  assert.equal(h.entries.size, 2)

  // Default (timeline): SegmentedControl + Switch + Input + Button
  const timelinePanel = h.renderConfig('page', 'zh')
  assert.ok(timelinePanel)
  assert.equal((timelinePanel.props as { className?: string }).className, 'knobs-panel dsh-peak-clock-settings')
  const cssText = stylesOf(timelinePanel)
  assert.doesNotMatch(cssText, /plugins\.detail\.section/)
  assert.match(cssText, /@container \(max-width: 520px\)/)
  assert.match(cssText, /\[data-dsh-aggregate-member\]/)
  const timelineSerialized = JSON.stringify(timelinePanel, (_key, value) => typeof value === 'function' ? value.name : value)
  assert.match(timelineSerialized, /SegmentedControl/)
  assert.match(timelineSerialized, /Switch/)
  assert.match(timelineSerialized, /Input/)
  assert.match(timelineSerialized, /Button/)
  assert.match(timelineSerialized, /时间线/)
  assert.match(timelineSerialized, /文字/)
  assert.match(timelineSerialized, /显示峰谷切换倒计时/)
  assert.match(timelineSerialized, /"checked":true/)

  // Switching to text hides timeline-only countdown Switch & Input immediately
  assert.equal(h.preference().setStyle('text'), true)
  const textPanel = h.renderConfig('page', 'zh')
  assert.ok(textPanel)
  const textSerialized = JSON.stringify(textPanel, (_key, value) => typeof value === 'function' ? value.name : value)
  assert.match(textSerialized, /SegmentedControl/)
  assert.doesNotMatch(textSerialized, /"Switch"/)
  assert.doesNotMatch(textSerialized, /"Input"/)

  // Footer immediately reflects text style without remounting
  const footerNow = h.renderFooter('2026-11-24T10:30:00+08:00')
  assert.ok(footerNow)
  assert.match(String((footerNow.props as { className?: string }).className), /dsh-pkc-peak/)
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
  first.env.emitStorage('unrelated.key')
  assert.equal(changes, 3)
  first.env.emitStorage('dsh.peak-clock.display-style')
  assert.equal(changes, 4)
  first.env.emitStorage('dsh.peak-clock.show-countdown')
  assert.equal(changes, 5)
  first.env.emitStorage('dsh.peak-clock.countdown-format')
  assert.equal(changes, 6)
  first.env.emitStorage(null)
  assert.equal(changes, 7)

  unsubscribe()
  assert.equal(first.env.listenerCount('storage'), 0)
  const snapshot = Object.fromEntries(first.env.data.entries())
  first.dispose()

  // Second mount restores saved preferences and survives storage failure
  const second = makeHarness({ initialStorage: snapshot })
  const restored = second.preference()
  assert.equal(restored.getStyle(), 'text')
  assert.equal(restored.getShowCountdown(), false)
  assert.equal(restored.getTemplate(), 'HH:mm')

  const okSetItem = second.env.browser.localStorage.setItem
  second.env.browser.localStorage.setItem = () => { throw new Error('Storage unavailable') }
  assert.equal(restored.setStyle('timeline'), false)
  assert.equal(restored.setShowCountdown(true), false)
  assert.equal(restored.setTemplate(''), false)
  assert.equal(restored.getStyle(), 'text')
  assert.equal(restored.getShowCountdown(), false)
  assert.equal(restored.getTemplate(), 'HH:mm')
  second.env.browser.localStorage.setItem = okSetItem
  assert.equal(restored.setTemplate(''), true)
  assert.equal(restored.getTemplate(), '')
  second.dispose()
})
