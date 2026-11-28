# Peak clock

[简体中文](README.zh.md)

Peak clock shows the current DeepSeek direct API billing window and the countdown
to the next switch above the sidebar account row.
The dot is orange in peak hours and blue in off-peak hours.
It becomes a hollow ring while the main conversation is running.
The collapsed sidebar keeps the dot and its accessible caption.

## Install from source

Use Node.js 22.18 or later, pnpm, and DeepSeek Harness 0.2.2-rc.5 or later.
In this directory, run `pnpm install --frozen-lockfile`, then add this directory in the DSH plugin manager.

## Develop

```sh
pnpm install --frozen-lockfile
npm test
npm run check
npm pack --dry-run --json
```

Edit the Host and Client TypeScript in `src/`.
The build generates the Git-ignored `index.js` and `client.js` files that DSH loads.
The fixture tests exercise the generated Client bundle.
The full check also verifies the TypeScript types, build artifacts and DSH version pins.
When running outside a DSH shell, set `DSH_INSTALL_DIR` to the installation's `@deepseek-ai/dsh` package directory.
For Desktop ASAR, also set `DSH_NODE_EXECUTABLE` to the Desktop application executable.

The holiday table covers 2026–2027.
See the [billing rules and maintenance notes](docs/README.md).
