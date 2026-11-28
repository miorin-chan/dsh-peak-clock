# 峰谷时钟

[English](README.md)

在 DeepSeek Harness 侧栏账号上方显示 DeepSeek 直连 API 当前的峰谷时段，以及离下次切换还有多久。
峰时用橙点，谷时用蓝点。主对话运行时，圆点变成空心圈。
收起侧栏后只显示圆点，仍可通过提示文字或读屏获知当前状态。

## 从源码安装

需要 Node.js 22.18 或更新版本、pnpm 和 DeepSeek Harness 0.2.2-rc.5 或更新版本。
在本目录运行 `pnpm install --frozen-lockfile`，再在 DSH 插件管理页添加这个本地目录。

## 开发与验证

```sh
pnpm install --frozen-lockfile
npm test
npm run check
npm pack --dry-run --json
```

在 `src/` 修改 TypeScript 源码。构建会生成供 DSH 加载的 `index.js` 和 `client.js`，这两个文件不提交到 Git。
测试运行生成的 Client bundle，完整检查还会核对类型、生成产物和 DSH 类型版本。
在 DSH shell 之外执行时，将 `DSH_INSTALL_DIR` 指向安装版的 `@deepseek-ai/dsh` 包目录。
使用 Desktop ASAR 时，再将 `DSH_NODE_EXECUTABLE` 指向桌面应用的可执行文件。

节假日表覆盖 2026–2027 年，详见[计费时段和维护说明](docs/README.md)。
