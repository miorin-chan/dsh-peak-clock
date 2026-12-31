/**
 * Client half of dsh-peak-clock.
 *
 * One full-width row above the sidebar account row (`sidebar.footer.action`)
 * showing DeepSeek direct API peak, off-peak, and holiday hours.
 *
 * Default display style (`timeline`): a 12-hour color strip centered on now
 * with an optional hollow countdown capsule, configured on the bundle details page.
 * Optional display style (`text`): a dot + current period + compact countdown
 * row that dims while the visible main conversation is running, and collapses
 * to an accessible dot in the rail sidebar.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { createElement, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { DisplaySettings, peakClockPreference, type DisplayPreferences, type PeakClockPreference } from './display-settings.js'
import { formatCompactRemain, formatDuration, formatDurationTemplate } from './duration.js'
import { LABELS, NS, tr, type Label } from './labels.js'
import { LAST_COVERED_YEAR, beijingYear, nextChangeAt, periodAt, timelineAt, type PricingPeriod } from './schedule.js'

const FOOTER_SLOT = 'sidebar.footer.action'
const CONFIG_SLOT = 'plugins.bundle.config'
const BUNDLE = '@miorin/dsh-peak-clock'
const MINUTE = 60_000
/** Half the width of the blend at each color change. */
const BLEND = '3px'
const COLORS = { peak: '#D97757', valley: '#4D6BFE', holiday: '#239668' } satisfies Record<PricingPeriod, string>
const UNCOVERED_LINE = 'color-mix(in srgb, var(--dsw-alias-label-tertiary) 45%, transparent)'
/** Line marks keep each period's hue at one OKLCH lightness and a chroma cap, so no color reads heavier on the thin line. */
const lineColor = (period: PricingPeriod | undefined) =>
  period === undefined ? UNCOVERED_LINE : `oklch(from ${COLORS[period]} 0.64 min(c, 0.15) h)`
const beijingClock = new Intl.DateTimeFormat(undefined, {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const beijingDate = new Intl.DateTimeFormat(undefined, {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric',
})

const STATE_KEY = {
  peak: 'state.peak',
  valley: 'state.valley',
  holiday: 'state.holiday',
} as const satisfies Record<PricingPeriod, Label>

const TO_KEY = {
  peak: 'to.peak',
  valley: 'to.valley',
  holiday: 'to.holiday',
} as const satisfies Record<PricingPeriod, Label>

/** Footer-entry rules shared by both display styles and both sidebar layouts. */
const FOOTER_ENTRY_STYLES = `
  /* The sidebar footer lays out its slot entries as a flex row. */
  div:has(> [data-slot="sidebar.footer.action"] > [data-slot-item] > :is(.dsh-peak-clock-timeline, .dsh-pkc)) {
    flex-wrap: wrap;
  }
  /* Both display styles share one footer-entry box and 8 px of visible air on
     each side. The native settings row already contributes 4 px above itself in
     the wide sidebar (8 px in the rail), so the entry adds only the remainder. */
  :is(.dsh-peak-clock-timeline, .dsh-pkc) {
    flex: 0 0 100%;
    box-sizing: border-box;
    min-inline-size: 0;
    align-items: center;
    margin-block-start: 8px;
    margin-block-end: 4px;
  }
  .dsh-pkc-rail { margin-block-end: 0; }
`

const TIMELINE_STYLES = `${FOOTER_ENTRY_STYLES}
  .dsh-peak-clock-timeline {
    position: relative;
    display: grid;
    grid-template: minmax(14px, auto) / minmax(0, 1fr) auto minmax(0, 1fr);
    padding-inline: var(--dsh-sidebar-row-padding, 12px);
    container-type: inline-size;
  }
  /* Use the full gradient width across all three tracks, excluding the sidebar padding. */
  .dsh-peak-clock-segment {
    position: absolute;
    grid-area: 1 / 1 / 2 / -1;
    inset-block: 0;
    z-index: 1;
  }
  .dsh-peak-clock-timeline > span, .dsh-peak-clock-countdown::before { corner-shape: round; }
  /* The lines, the dot, and the capsule ring share one row-wide gradient, aligned at their start, end, or center. */
  .dsh-peak-clock-line, .dsh-peak-clock-dot, .dsh-peak-clock-countdown::before {
    background: var(--dsh-peak-line) left / 100cqi 100% no-repeat;
  }
  .dsh-peak-clock-line { block-size: 2px; border-radius: 2px 0 0 2px; }
  .dsh-peak-clock-line:last-child { border-radius: 0 2px 2px 0; background-position: right; }
  .dsh-peak-clock-dot, .dsh-peak-clock-countdown::before { background-position: center; }
  .dsh-peak-clock-dot {
    inline-size: 7px;
    block-size: 7px;
    border-radius: 50%;
    corner-shape: round;
  }
  .dsh-peak-clock-countdown {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: 100cqi;
    padding-inline: 10px;
    border-radius: 7px;
    color: color-mix(in srgb, var(--dsh-peak-period-color) 60%, var(--dsw-alias-label-primary));
    font-size: 11px;
    font-weight: 500;
    line-height: 14px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  /* Mobile text can paint wider than its intrinsic measurement. Let the label use
     4px of each gutter before truncating, keeping 6px clear of the ring. */
  .dsh-peak-clock-countdown > span {
    justify-self: center;
    inline-size: calc(100% + 8px);
    text-autospace: no-autospace;
    white-space: pre;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dsh-peak-clock-timeline.dsh-peak-clock-muted .dsh-peak-clock-countdown {
    color: var(--dsw-alias-label-tertiary);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .dsh-peak-clock-countdown::before {
    content: '';
    position: absolute;
    inset: 0;
    padding: 1.5px;
    border-radius: inherit;
    mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
    mask-clip: content-box, border-box;
    mask-composite: exclude;
  }
`

const TEXT_STYLES = `${FOOTER_ENTRY_STYLES}
  .dsh-pkc {
    display: flex;
    justify-content: center;
    gap: 6px;
    block-size: 22px;
    padding-inline: 8px;
    border-radius: var(--dsw-radius-sm, 6px);
    font-size: 12px;
    line-height: 22px;
    white-space: nowrap;
    overflow: hidden;
    cursor: default;
    color: var(--dsw-alias-label-secondary);
    font-variant-numeric: tabular-nums;
    transition: color 160ms ease;
    --dsh-pkc-valley-color: ${COLORS.valley};
    --dsh-pkc-peak-color: ${COLORS.peak};
    --dsh-pkc-holiday-color: ${COLORS.holiday};
  }
  .dsh-pkc-valley { color: var(--dsh-pkc-valley-color); }
  .dsh-pkc-peak { color: var(--dsh-pkc-peak-color); }
  .dsh-pkc-holiday { color: var(--dsh-pkc-holiday-color); }
  .dsh-pkc-muted { color: var(--dsw-alias-label-tertiary); }
  .dsh-pkc-dot {
    flex: none;
    inline-size: 7px;
    block-size: 7px;
    border-radius: 50%;
    corner-shape: round;
    background: currentColor;
    transition: background-color 160ms ease, box-shadow 160ms ease;
  }
  .dsh-pkc-muted .dsh-pkc-dot {
    background: transparent;
    box-shadow: inset 0 0 0 1.5px currentColor;
  }
  .dsh-pkc-text { overflow: hidden; text-overflow: ellipsis; }
  .dsh-pkc-rail { justify-content: center; padding-inline: 0; }
`

interface SessionSummary {
  id: string
  running?: boolean
  retainedBy?: { mainView?: number }
}

type SessionsSnapshot = { byId?: Record<string, SessionSummary> }
type SessionStatus = { running?: boolean }
type StatusSnapshot = ReadonlyMap<string, SessionStatus> | Record<string, SessionStatus>
type SelectorHook<T> = <S>(select: (snapshot: T) => S) => S

// DSH 0.2.2-rc.5 injects these hooks at runtime, but this consumer's published slot types omit them.
// Keep the locally observed fields narrow and recheck them when updating the DSH pin.
interface LiveSidebarProps {
  usePanelInfo?: SelectorHook<{ activePanelId: string | null }>
  useSessions?: SelectorHook<SessionsSnapshot>
  useSessionStatus?: SelectorHook<StatusSnapshot>
}

type FooterProps = PropsRuntime<typeof FOOTER_SLOT> & PropsLocale<typeof NS> & LiveSidebarProps & {
  preference: PeakClockPreference
}

function isStatusMap(snapshot: StatusSnapshot): snapshot is ReadonlyMap<string, SessionStatus> {
  return typeof snapshot.get === 'function'
}

/**
 * Whether the conversation filling the main view is executing a Turn.
 * Mirrors the sidebar's own resolution: no panel overlays the session, and the
 * session retained by the main view reports `running`.
 */
function mainSessionRunning(
  activePanelId: string | null | undefined,
  sessions: SessionsSnapshot | undefined,
  statuses: StatusSnapshot | undefined,
): boolean {
  if (activePanelId !== null && activePanelId !== undefined) return false
  if (sessions === undefined || statuses === undefined) return false
  const byId = sessions.byId ?? {}
  const main = Object.values(byId).find(
    session => session != null && (session.retainedBy?.mainView ?? 0) > 0,
  )
  if (main === undefined) return false
  const status = isStatusMap(statuses) ? statuses.get(main.id) : statuses[main.id]
  if (status !== undefined) return status.running === true
  return main.running === true
}

function PeakClockTimeline({ preference, t }: Pick<FooterProps, 'preference' | 't'>) {
  const { showCountdown, template } = useSyncExternalStore(preference.subscribe, preference.getSnapshot)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number
    const update = () => {
      const time = Date.now()
      setNow(time)
      timer = window.setTimeout(update, MINUTE - time % MINUTE)
    }
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      window.clearTimeout(timer)
      update()
    }
    update()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const { covered, year, period, start, end, segments } = timelineAt(now)
  if (!covered || period === undefined) {
    const text = `${tr(t, 'uncovered')} ${year}`
    const caption = `${text} · ${tr(t, 'coverage')} ${LAST_COVERED_YEAR}${tr(t, 'coverage.tail')}`
    return createElement('div', {
      className: 'dsh-peak-clock-timeline dsh-peak-clock-muted',
      role: 'img',
      title: caption,
      'aria-label': caption,
      style: {
        '--dsh-peak-period-color': 'var(--dsw-alias-label-tertiary)',
        '--dsh-peak-line': `linear-gradient(to right, ${UNCOVERED_LINE}, ${UNCOVERED_LINE})`,
      } as CSSProperties,
    },
      createElement('style', null, TIMELINE_STYLES),
      createElement('span', { className: 'dsh-peak-clock-line', 'aria-hidden': true }),
      createElement('span', { className: 'dsh-peak-clock-countdown', 'aria-hidden': true }, text),
      createElement('span', { className: 'dsh-peak-clock-line', 'aria-hidden': true }),
    )
  }

  const percent = (at: number) => 100 * (at - start) / (end - start)
  // Neighboring colors blend across BLEND centered on each change; the outer ends keep their color.
  const stops = segments.map(segment =>
    `${lineColor(segment.period)} calc(${percent(segment.start)}% + ${BLEND}) calc(${percent(segment.end)}% - ${BLEND})`)
  const next = showCountdown ? nextChangeAt(now) : undefined
  const minutes = next === undefined ? undefined : Math.ceil((next - now) / MINUTE)
  const lookup = (key: Label, values?: Record<string, string | number>) => tr(t, key, values)
  const duration = minutes === undefined ? undefined : formatDuration(minutes, lookup)
  const custom = minutes === undefined || template === '' ? undefined : formatDurationTemplate(minutes, template)
  const caption = [
    tr(t, period), 'DeepSeek', `${tr(t, 'beijing')} ${beijingClock.format(now)}`,
    ...(duration === undefined ? [] : [tr(t, 'remaining', { duration })]),
  ].join(' · ')
  const spansMidnight = beijingDate.format(start) !== beijingDate.format(end)
  const endpoint = (time: number) => spansMidnight
    ? `${beijingDate.format(time)} ${beijingClock.format(time)}`
    : beijingClock.format(time)
  const intervals = segments.map(segment => {
    const label = segment.period === undefined
      ? `${tr(t, 'uncovered')} ${beijingYear(segment.start)}`
      : tr(t, segment.period)
    return `${endpoint(segment.start)}–${endpoint(segment.end)} ${label}`
  })
  const tooltip = (hovered?: number) => [
    caption,
    ...intervals.map((line, index) => index === hovered ? `▸ ${line}` : line),
  ].join('\n')
  return createElement('div', {
    className: 'dsh-peak-clock-timeline',
    role: 'img',
    title: tooltip(),
    'aria-label': `${caption} · ${intervals.join(' · ')}`,
    style: {
      '--dsh-peak-period-color': COLORS[period],
      '--dsh-peak-line': `linear-gradient(in oklab to right, ${stops.join(', ')})`,
    } as CSSProperties,
  },
    createElement('style', null, TIMELINE_STYLES),
    segments.map((segment, index) => createElement('span', {
      key: segment.start,
      className: 'dsh-peak-clock-segment',
      'aria-hidden': true,
      title: tooltip(index),
      style: { left: `${percent(segment.start)}%`, right: `${100 - percent(segment.end)}%` },
    })),
    createElement('span', { className: 'dsh-peak-clock-line', 'aria-hidden': true }),
    createElement('span', {
      className: duration === undefined ? 'dsh-peak-clock-dot' : 'dsh-peak-clock-countdown',
      'aria-hidden': true,
    }, duration === undefined ? null : createElement('span', null, custom ?? duration)),
    createElement('span', { className: 'dsh-peak-clock-line', 'aria-hidden': true }),
  )
}

function PeakClockText(props: FooterProps) {
  const wide = props.wide !== false
  const { usePanelInfo, useSessions, useSessionStatus, t } = props

  const [, tick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [])

  // Standard slot props: stable identities, called on every render.
  const activePanelId = usePanelInfo ? usePanelInfo(info => info.activePanelId) : null
  const sessions = useSessions ? useSessions(snapshot => snapshot) : undefined
  const statuses = useSessionStatus ? useSessionStatus(snapshot => snapshot) : undefined
  const running = mainSessionRunning(activePanelId, sessions, statuses)

  const now = Date.now()
  const year = beijingYear(now)
  const period = periodAt(now)
  const className = wide ? 'dsh-pkc' : 'dsh-pkc dsh-pkc-rail'
  const dot = createElement('span', { className: 'dsh-pkc-dot', 'aria-hidden': true })

  // Without that year's holiday table we refuse to classify or color any period.
  if (period === undefined) {
    const text = `${tr(t, 'uncovered')} ${year}`
    const caption = `${text} · ${tr(t, 'coverage')} ${LAST_COVERED_YEAR}${tr(t, 'coverage.tail')}`
    return createElement(
      'div',
      { className: `${className} dsh-pkc-muted`, role: 'img', title: caption, 'aria-label': caption },
      createElement('style', null, TEXT_STYLES),
      dot,
      wide ? createElement('span', { className: 'dsh-pkc-text' }, text) : null,
    )
  }

  const next = nextChangeAt(now)
  const nextPeriod = next === undefined ? undefined : periodAt(next)
  const state = tr(t, STATE_KEY[period])
  const lookup = (key: Label, values?: Record<string, string | number>) => tr(t, key, values)
  const remain = next === undefined ? '' : formatCompactRemain(next - now, lookup)
  const tail = next === undefined || nextPeriod === undefined ? '' : `${remain}${tr(t, TO_KEY[nextPeriod])}`
  const caption = `${state} · DeepSeek · ${tr(t, 'beijing')} ${beijingClock.format(now)}${tail === '' ? '' : ` · ${tail}`}`
  const tone = running ? 'dsh-pkc-muted' : `dsh-pkc-${period}`

  return createElement(
    'div',
    { className: `${className} ${tone}`, role: 'img', title: caption, 'aria-label': caption },
    createElement('style', null, TEXT_STYLES),
    dot,
    wide ? createElement('span', { className: 'dsh-pkc-text' }, tail === '' ? state : `${state} · ${tail}`) : null,
  )
}

function PeakClockFooter(props: FooterProps) {
  const { style } = useSyncExternalStore(props.preference.subscribe, props.preference.getSnapshot)
  if (style === 'text') return createElement(PeakClockText, props)
  return props.wide === false ? null : createElement(PeakClockTimeline, { preference: props.preference, t: props.t })
}

export const inject = ['slots', 'locale', 'configForms'] satisfies (keyof Context)[]
type PluginContext = Pick<Context, (typeof inject)[number] | 'effect'>

export function apply(ctx: PluginContext): void {
  const preference = peakClockPreference(ctx.configForms.get<DisplayPreferences>(NS))
  ctx.effect(() => preference.dispose, `${NS}: preferences`)
  ctx.effect(() => ctx.locale.register(NS, LABELS), `${NS}: locale`)
  ctx.slots.inject(FOOTER_SLOT, () => ctx.slots.register(
    { name: FOOTER_SLOT, id: NS, order: 200, locale: NS },
    (props: PropsRuntime<typeof FOOTER_SLOT> & PropsLocale<typeof NS> & LiveSidebarProps) =>
      createElement(PeakClockFooter, { ...props, preference }),
  ))
  ctx.slots.inject(CONFIG_SLOT, () => ctx.slots.register(
    { name: CONFIG_SLOT, key: BUNDLE, locale: NS },
    ({ view, t }: PropsRuntime<typeof CONFIG_SLOT> & PropsLocale<typeof NS>) =>
      view === 'page' ? createElement(DisplaySettings, { preference, t }) : null,
  ))
}
