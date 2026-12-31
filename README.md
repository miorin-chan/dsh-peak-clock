# Peak clock

[简体中文](README.zh.md)

Peak clock shows DeepSeek direct API peak, off-peak, and Chinese statutory holiday hours above the sidebar account row.
It merges the former **Peak pricing timeline** (`@miorin/dsh-peak-pricing-sidebar`) and **Peak clock** into one plugin,
with two display styles that switch live from the plugin details page:

- **Timeline (default)**: a 12-hour thin line spanning six hours before and after now in the expanded left sidebar.
  Orange marks peak hours, blue marks off-peak hours, and green marks Chinese statutory holidays.
  A hollow countdown capsule replaces the central dot by default; turn it off in the details page to show the dot,
  and customize its format (`D`, `H`, `m`, and `[literal]`).
  Hover over the line to see each period’s start and end in Beijing time, even with the countdown off.
  An arrow marks the period under the pointer.
- **Text**: a single row with a colored dot, current period (peak, off-peak, or holiday), and compact countdown.
  It dims to a hollow ring while the visible main conversation is running, and keeps an accessible dot
  when the sidebar collapses.

The display style, countdown switch and format are shared by clients using the same DSH profile.
On upgrade, valid browser preferences fill missing choices.
Existing profile choices take priority.
When the Beijing calendar year falls outside the bundled holiday table (2026–2027),
both styles degrade to a muted notice instead of guessing.

## Install from source

Use Node.js 22.18 or later and pnpm. This checkout links to `../../packages/dsh-client-preferences`.
Build that package first.
In this directory, run `pnpm install --frozen-lockfile`, then select this directory in **Plugins** > **Add plugin**.
Configure the display style and timeline countdown in **Plugins** > **Peak clock**.

## Screenshots

Both captures use a fixed demo time: the default timeline with its countdown capsule, then the text style.

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png">
<img width="221" alt="Sidebar pricing timeline with a countdown to the next rate change"
src="docs/assets/screenshots/main-light.png"> </picture>

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/text-dark.png"> <img
width="221" alt="Text style dot, current period, and countdown" src="docs/assets/screenshots/text-light.png"> </picture>

## Develop

```sh
pnpm install --frozen-lockfile
npm test
npm run check
npm pack --dry-run --json
```

See the [product design](DESIGN.md) and [documentation index](docs/README.md) for schedule rules,
holiday calendar maintenance, and verification commands.
