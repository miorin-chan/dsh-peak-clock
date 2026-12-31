import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
// Bundled from @deepseek-ai/schemastery 3.21.1-alpha.1, src/index.ts.
import z from '@deepseek-ai/schemastery'

export const Config = z.object({
  style: z.union([z.const('timeline'), z.const('text')]).default('timeline').volatile(),
  showCountdown: z.boolean().default(true).volatile(),
  template: z.string().default('').volatile(),
})

export function apply(ctx: Pick<Context, 'fiber' | 'inject'>): void {
  ctx.inject(['settings'], scope => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
  })
}
