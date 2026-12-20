import { bySel, byText, click, openPluginDetail, pointerAway, returnToConversation, type Pilot } from '@miorin/dsh-plugin-shots'

const timeline = bySel('[data-slot="sidebar.footer.action"] .dsh-peak-clock-timeline[role="img"]')
const text = bySel('[data-slot="sidebar.footer.action"] .dsh-pkc[role="img"]')
const settings = '[data-dsh-peak-clock-settings]'
const footer = 'div:has(> div > [data-slot="sidebar.footer.action"]):has(> div > [data-slot="sidebar.settings"])'
const accountFor = (row: string) => `(${row})?.closest(${JSON.stringify(footer)})?.querySelector('button[aria-label="账号菜单"]') ?? null`
const instant = Date.parse('2026-11-27T10:45:30+08:00')

async function fixClock(page: Parameters<Pilot['scenes'][number]['capture']>[0]) {
  // Fix the browser clock, not the timeline. Reload so the installed plugin mounts at that instant.
  await page.session.send('Page.addScriptToEvaluateOnNewDocument', { source: `Date.now = () => ${instant}` })
  const origin = await page.eval('performance.timeOrigin')
  await page.reload()
  await page.waitFor(`performance.timeOrigin !== ${origin} && Date.now() === ${instant}`)
  const welcome = byText('继续', '[role="dialog"] button')
  if (await page.eval(`Boolean(${welcome})`)) {
    await click(page, welcome, 'Preview notice')
    await page.waitFor(`!(${welcome})`)
  }
}

export default {
  scenes: [{
    id: 'main',
    async capture(page) {
      await fixClock(page)
      await page.waitFor(`Boolean(${timeline})`)
      await openPluginDetail(page, 'peak-clock')
      const toggle = bySel(`${settings} [role="switch"]`)
      await page.waitFor(`Boolean(${toggle})`)
      if (await page.eval(`(${toggle})?.getAttribute('aria-checked') === 'false'`)) {
        await click(page, toggle, 'Show the next-period countdown')
        await page.waitFor(`(${toggle})?.getAttribute('aria-checked') === 'true'`)
      }
      const input = `${settings} input[type="text"]`
      await click(page, bySel(input), 'Countdown format')
      await page.session.send('Input.insertText', { text: 'HH:mm' })
      await page.key('Enter')
      await page.waitFor(`(${bySel(input)})?.value === 'HH:mm'`)
      await returnToConversation(page)
      await pointerAway(page)
      const witness = await page.waitFor(`(() => {
        const el = ${timeline}
        const countdown = el?.querySelector('.dsh-peak-clock-countdown')?.innerText.trim()
        const caption = el?.title
        const segments = el?.getAttribute('aria-label')?.slice(caption.length + 3).split(' · ')
        const menu = ${accountFor(timeline)}
        const aboveAccount = menu?.checkVisibility() && el.getBoundingClientRect().bottom <= menu.getBoundingClientRect().top
        if (countdown !== '01:15' || !caption?.startsWith('峰时 · DeepSeek · 北京时间 10:45') || !aboveAccount
          || !segments?.includes('09:00–12:00 峰时') || !segments.includes('12:00–14:00 谷时')) return false
        return { countdown, caption, segments, aboveAccount }
      })()`)
      const finder = `(${timeline})?.closest(${JSON.stringify(footer)})`
      return { finder, frame: [timeline, accountFor(timeline)], padding: 6, witness }
    },
  }, {
    id: 'text',
    async capture(page) {
      await fixClock(page)
      await page.waitFor(`Boolean(${timeline})`)
      await openPluginDetail(page, 'peak-clock')
      await click(page, byText('文字', `${settings} [role="tab"]`), 'Text display style')
      await page.waitFor(`!document.querySelector('[data-dsh-peak-clock-settings] input[type="text"]')`)
      await returnToConversation(page)
      await pointerAway(page)
      const witness = await page.waitFor(`(() => {
        const el = ${text}
        const label = el?.innerText.trim()
        const caption = el?.title
        const menu = el?.closest(${JSON.stringify(footer)})?.querySelector('button[aria-label="账号菜单"]')
        const aboveAccount = menu?.checkVisibility() && el.getBoundingClientRect().bottom <= menu.getBoundingClientRect().top
        if (!el || document.querySelector('.dsh-peak-clock-timeline') !== null
          || !label?.includes('峰时') || !label.includes('后转谷')
          || !caption?.startsWith('峰时 · DeepSeek · 北京时间 10:45') || !aboveAccount) return false
        return { label, caption, aboveAccount }
      })()`)
      const finder = `(${text})?.closest(${JSON.stringify(footer)})`
      return { finder, frame: [text, accountFor(text)], padding: 6, witness }
    },
  }],
} satisfies Pilot
