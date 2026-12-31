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
import type { ConfigForm } from '@deepseek-ai/dsh-client-ui-settings/client'
import { createProfilePreferences } from '@miorin/dsh-client-preferences/profile'
import {
  KNOBS_INPUT_GROUP_CLASS,
  KNOBS_PREVIEW_CLASS,
  KnobRow,
  KnobsPanel,
  knobResetButtonProps,
  useKnobSave,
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

export interface DisplayPreferences {
  style: DisplayStyle
  showCountdown: boolean
  template: string
}

function validTemplate(value: unknown): value is string {
  return typeof value === 'string' && (value === '' || formatDurationTemplate(0, value) !== undefined)
}

function legacy<T>(key: string, decode: (raw: string) => T | undefined) {
  let original: string | null | undefined
  return {
    readLegacy() {
      const raw = window.localStorage.getItem(key)
      if (original === undefined) original = raw
      return raw === null || raw !== original ? undefined : decode(raw)
    },
    clearLegacy(value: T) {
      if (original != null && decode(original) === value && window.localStorage.getItem(key) === original) {
        window.localStorage.removeItem(key)
      }
    },
  }
}

export function peakClockPreference(form: ConfigForm<DisplayPreferences>) {
  return createProfilePreferences<DisplayPreferences>(form, {
    style: {
      defaultValue: 'timeline',
      validate: (value): value is DisplayStyle => value === 'timeline' || value === 'text',
      ...legacy(STYLE_KEY, raw => raw === 'timeline' || raw === 'text' ? raw : undefined),
    },
    showCountdown: {
      defaultValue: true,
      validate: (value): value is boolean => typeof value === 'boolean',
      ...legacy(ENABLED_KEY, raw => raw === 'false' ? false : raw === 'true' ? true : undefined),
    },
    template: {
      defaultValue: '',
      validate: validTemplate,
      ...legacy(FORMAT_KEY, raw => validTemplate(raw.trim()) ? raw.trim() : undefined),
    },
  })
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
  const { style, showCountdown, template } = useSyncExternalStore(preference.subscribe, preference.getSnapshot)
  const writable = preference.isWritable()
  const styleSave = useKnobSave<DisplayStyle>(value => preference.set('style', value))
  const countdownSave = useKnobSave<boolean>(value => preference.set('showCountdown', value))
  const [draft, setDraft] = useState<string>()
  const formatSave = useKnobSave<string>(async value => {
    const saved = await preference.set('template', value)
    if (saved) setDraft(undefined)
    return saved
  })
  const failure = { text: tr(t, 'saveFailed'), tone: 'alert' } as const
  const feedback = !preference.isReady() ? 'unavailable' : !writable ? 'readOnly' : undefined
  const canToggle = writable && countdownSave.pending === undefined
  const canFormat = writable && formatSave.pending === undefined
  const styleId = useId()
  const inputId = useId()
  const text = draft ?? template
  const candidate = text.trim()
  const preview = formatDurationTemplate(147, candidate || EXAMPLE_TEMPLATE)

  function saveTemplate(value: string) {
    if (!canFormat) return
    if (value === template) setDraft(undefined)
    else void formatSave.commit(value)
  }

  function commitTemplate() {
    if (draft !== undefined && preview !== undefined) saveTemplate(candidate)
  }

  return createElement(KnobsPanel, {
    scope: SCOPE,
    heading: tr(t, 'sectionTitle'),
    className: 'dsh-peak-clock-settings',
    'data-dsh-peak-clock-settings': '',
    styles: EXTRA_STYLES,
    feedback: feedback ? { text: tr(t, feedback) } : undefined,
  },
    createElement(KnobRow, {
      wrap: 'wide',
      icon: createElement(IconEyeOutlineMedium, { size: 16 }),
      title: tr(t, 'displayStyle'),
      feedback: styleSave.failed ? failure : undefined,
      description: tr(t, 'displayStyleHint'),
      control: createElement(SegmentedControl<DisplayStyle>, {
        id: styleId,
        value: style,
        label: tr(t, 'displayStyle'),
        options: [
          { value: 'timeline', label: tr(t, 'styleTimeline'), title: tr(t, 'styleTimelineHint') },
          { value: 'text', label: tr(t, 'styleText'), title: tr(t, 'styleTextHint') },
        ],
        disabled: !writable || styleSave.pending !== undefined,
        onChange: next => { if (writable && next !== style) void styleSave.commit(next) },
      }),
    }),
    style === 'timeline' ? createElement(KnobRow, {
      wrap: 'wide',
      icon: createElement(IconClockOutlineMedium, { size: 16 }),
      title: tr(t, 'showCountdown'),
      feedback: countdownSave.failed ? failure : undefined,
      onTitleClick: canToggle ? () => { void countdownSave.commit(!showCountdown) } : undefined,
      description: tr(t, 'showCountdownHint'),
      control: createElement(Switch, {
        checked: showCountdown,
        disabled: !canToggle,
        onChange: next => { if (canToggle) void countdownSave.commit(next) },
        label: tr(t, 'showCountdown'),
      }),
    }) : null,
    style === 'timeline' ? createElement(KnobRow, {
      wrap: 'wide',
      align: 'start',
      icon: createElement(IconSlidersTwoOutlineMedium, { size: 16 }),
      title: tr(t, 'countdownFormat'),
      feedback: formatSave.failed ? failure : undefined,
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
          disabled: !canFormat,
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
          ...knobResetButtonProps(tr(t, 'resetFormat'), tr(t, 'countdownFormat')),
          icon: createElement(IconRefreshOutlineRegular),
          disabled: !canFormat || (text === '' && template === ''),
          onPointerDown: event => event.preventDefault(),
          onClick: () => saveTemplate(''),
        }),
      ),
    }) : null,
  )
}
