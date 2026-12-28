import {
  Button,
  IconClockOutlineMedium,
  IconEyeOutlineMedium,
  IconRefreshOutlineRegular,
  IconSlidersTwoOutlineMedium,
  Input,
  SegmentedControl,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  createPreferenceField,
  enumPreferenceCodec,
  notifyPreferenceListeners,
  resolveLocalStorage,
  watchStorageKeys,
  type PreferenceCodec,
} from '@miorin/dsh-client-preferences/storage'
import {
  KNOBS_INPUT_GROUP_CLASS,
  KNOBS_PREVIEW_CLASS,
  KNOBS_RESET_BUTTON_CLASS,
  KnobRow,
  KnobsPanel,
} from '@miorin/dsh-plugin-knobs-ui'
import { createElement, useId, useState, useSyncExternalStore, type ChangeEvent, type KeyboardEvent } from 'react'
import { formatDurationTemplate } from './duration.js'
import { tr, type NS } from './labels.js'

export type DisplayStyle = 'timeline' | 'text'

const SCOPE = '@miorin/dsh-peak-clock'
export const STYLE_KEY = 'dsh.peak-clock.display-style'
export const ENABLED_KEY = 'dsh.peak-clock.show-countdown'
export const FORMAT_KEY = 'dsh.peak-clock.countdown-format'
const EXAMPLE_TEMPLATE = 'HH:mm'

type PreferenceBrowser = Pick<Window, 'localStorage' | 'addEventListener' | 'removeEventListener'>

export function isDisplayStyle(value: unknown): value is DisplayStyle {
  return value === 'timeline' || value === 'text'
}

const styleCodec = enumPreferenceCodec<DisplayStyle>(['timeline', 'text'], 'timeline')

// The switch countdown is on by default; only an explicit opt-out disables it.
const countdownCodec: PreferenceCodec<boolean> = {
  parse: raw => raw !== 'false',
  format: value => String(value),
  validate: value => typeof value === 'boolean',
  equals: Object.is,
}

const formatCodec: PreferenceCodec<string> = {
  parse(raw) {
    const normalized = raw?.trim() ?? ''
    return formatDurationTemplate(0, normalized) === undefined ? '' : normalized
  },
  format: value => value.trim(),
  validate(value) {
    const normalized = value.trim()
    return normalized === '' || formatDurationTemplate(0, normalized) !== undefined
  },
  equals: Object.is,
}

/** Display preferences shared by the details page and sidebar within this browser. */
export function peakClockPreference(browser: PreferenceBrowser) {
  const storage = () => resolveLocalStorage(() => browser.localStorage)
  const style = createPreferenceField<DisplayStyle>({
    key: STYLE_KEY,
    codec: styleCodec,
    storage,
    onWriteFailure: 'keep',
    listenStorage: false,
  })
  const showCountdown = createPreferenceField<boolean>({
    key: ENABLED_KEY,
    codec: countdownCodec,
    storage,
    onWriteFailure: 'keep',
    listenStorage: false,
  })
  const template = createPreferenceField<string>({
    key: FORMAT_KEY,
    codec: formatCodec,
    storage,
    onWriteFailure: 'keep',
    listenStorage: false,
  })
  const fields = [style, showCountdown, template] as const
  const listeners = new Set<() => void>()
  let syncing = false
  let unwatchStorage: (() => void) | undefined
  const notify = () => {
    if (!syncing) notifyPreferenceListeners(listeners)
  }
  const syncFields = () => {
    syncing = true
    try {
      for (const field of fields) field.sync()
    } finally {
      syncing = false
    }
  }
  for (const field of fields) field.subscribe(notify)

  return {
    getStyle: style.getSnapshot,
    setStyle: (next: DisplayStyle) => style.set(next),
    getShowCountdown: showCountdown.getSnapshot,
    setShowCountdown: (enabled: boolean) => showCountdown.set(enabled),
    getTemplate: template.getSnapshot,
    setTemplate: (value: string) => template.set(value),
    subscribe(listener: () => void) {
      listeners.add(listener)
      if (unwatchStorage === undefined) {
        unwatchStorage = watchStorageKeys([STYLE_KEY, ENABLED_KEY, FORMAT_KEY], () => {
          syncFields()
          notifyPreferenceListeners(listeners)
        }, browser)
        syncFields()
      }
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0 && unwatchStorage !== undefined) {
          unwatchStorage()
          unwatchStorage = undefined
        }
      }
    },
  }
}

export type PeakClockPreference = ReturnType<typeof peakClockPreference>

const EXTRA_STYLES = `
[data-knobs-scope="${SCOPE}"] .dsh-pkc-input {
  width: 11rem;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
[data-knobs-scope="${SCOPE}"] .dsh-pkc-input input {
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 13px;
}
@media (pointer: coarse) {
  [data-knobs-scope="${SCOPE}"] .dsh-pkc-input input {
    font-size: 16px;
  }
}
`

export function DisplaySettings({ preference, t }: PropsLocale<typeof NS> & { preference: PeakClockPreference }) {
  const style = useSyncExternalStore(preference.subscribe, preference.getStyle)
  const showCountdown = useSyncExternalStore(preference.subscribe, preference.getShowCountdown)
  const template = useSyncExternalStore(preference.subscribe, preference.getTemplate)
  const [draft, setDraft] = useState<string>()
  const [failed, setFailed] = useState(false)
  const styleId = useId()
  const inputId = useId()
  const resetLabel = tr(t, 'resetFormat')
  const text = draft ?? template
  const candidate = text.trim()
  const preview = formatDurationTemplate(147, candidate || EXAMPLE_TEMPLATE)

  function saveTemplate(value: string) {
    const saved = value === preference.getTemplate() || preference.setTemplate(value)
    setFailed(!saved)
    if (saved) setDraft(undefined)
  }

  function commitTemplate() {
    if (draft !== undefined && preview !== undefined) saveTemplate(candidate)
  }

  return createElement(KnobsPanel, {
    scope: SCOPE,
    heading: tr(t, 'sectionTitle'),
    note: tr(t, 'localOnly'),
    className: 'dsh-peak-clock-settings',
    'data-dsh-peak-clock-settings': '',
    styles: EXTRA_STYLES,
    feedback: failed ? { text: tr(t, 'saveFailed'), tone: 'alert' } : undefined,
  },
    createElement(KnobRow, {
      wrap: 'wide',
      icon: createElement(IconEyeOutlineMedium, { size: 16 }),
      title: tr(t, 'displayStyle'),
      description: tr(t, 'displayStyleHint'),
      control: createElement(SegmentedControl<DisplayStyle>, {
        id: styleId,
        value: style,
        label: tr(t, 'displayStyle'),
        options: [
          { value: 'timeline', label: tr(t, 'styleTimeline'), title: tr(t, 'styleTimelineHint') },
          { value: 'text', label: tr(t, 'styleText'), title: tr(t, 'styleTextHint') },
        ],
        onChange: (next: DisplayStyle) => setFailed(!preference.setStyle(next)),
      }),
    }),
    style === 'timeline' ? createElement(KnobRow, {
      wrap: 'wide',
      icon: createElement(IconClockOutlineMedium, { size: 16 }),
      title: tr(t, 'showCountdown'),
      onTitleClick: () => setFailed(!preference.setShowCountdown(!preference.getShowCountdown())),
      description: tr(t, 'showCountdownHint'),
      control: createElement(Switch, {
        checked: showCountdown,
        onChange: (next: boolean) => setFailed(!preference.setShowCountdown(next)),
        label: tr(t, 'showCountdown'),
      }),
    }) : null,
    style === 'timeline' ? createElement(KnobRow, {
      wrap: 'wide',
      align: 'start',
      icon: createElement(IconSlidersTwoOutlineMedium, { size: 16 }),
      title: tr(t, 'countdownFormat'),
      titleFor: inputId,
      description: tr(t, 'formatHelp'),
      descriptionId: `${inputId}-help`,
      extraCopy: createElement('p', {
        id: `${inputId}-preview`,
        className: KNOBS_PREVIEW_CLASS,
        role: preview === undefined ? 'alert' : undefined,
      }, preview === undefined ? tr(t, 'invalidFormat') : tr(t, 'formatPreview', {
        duration: candidate === '' ? `${EXAMPLE_TEMPLATE} → ${preview}` : preview,
      })),
      control: createElement('div', { className: KNOBS_INPUT_GROUP_CLASS },
        createElement(Input, {
          type: 'text',
          id: inputId,
          className: 'dsh-pkc-input',
          value: text,
          placeholder: tr(t, 'localizedFormat'),
          spellCheck: false,
          autoComplete: 'off',
          autoCapitalize: 'off',
          'aria-describedby': `${inputId}-help ${inputId}-preview`,
          'aria-invalid': preview === undefined || undefined,
          onChange: ({ currentTarget }: ChangeEvent<HTMLInputElement>) => setDraft(currentTarget.value),
          onBlur: commitTemplate,
          onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              commitTemplate()
            }
          },
        }),
        createElement(Button, {
          variant: 'outline',
          size: 'sm',
          className: KNOBS_RESET_BUTTON_CLASS,
          icon: createElement(IconRefreshOutlineRegular, { size: 13 }),
          title: resetLabel,
          'aria-label': resetLabel,
          disabled: text === '' && template === '',
          onClick: () => saveTemplate(''),
        }),
      ),
    }) : null,
  )
}
