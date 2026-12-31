# 峰谷时钟

[English](README.md)

峰谷时钟在左侧边栏账号上方显示 DeepSeek 直连 API 的峰时、谷时与中国法定节假日。
本插件已合并原「峰谷时间」（`@miorin/dsh-peak-pricing-sidebar`）与「峰谷时钟」，
在插件详情页提供两种可实时切换的显示样式：

- **时间线（默认）**：展开左侧边栏后，用一条 12 小时细线标示当前时间前后各 6 小时；
  橙色代表峰时，蓝色代表谷时，绿色代表中国法定节假日。
  中央默认显示镂空倒计时胶囊，可在详情页关闭后恢复圆点，也可自定义格式（`D`、`H`、`m` 与 `[原样文字]`）。
  悬停在色带上可查看各段的起止时间（北京时间），箭头标出指针所在的时段。
  关闭倒计时后仍可查看。
- **文字**：用圆点、当前时段（峰时 / 谷时 / 节假日）与紧凑倒计时单行显示；主对话运行时淡化为空心灰圈，
  收起侧栏后保留圆点及无障碍提示。

同一 DSH 运行配置下的客户端共享显示样式、倒计时开关和格式。
升级时，已有配置优先，未设置的项目沿用浏览器中有效的旧偏好。
节假日表当前覆盖 2026–2027 年；超出范围的年份在两种样式下都会淡化并明确提示未覆盖，不会静默猜测。

## 从源码安装

需要 Node.js 22.18 或更新版本与 pnpm。
当前源码链接到 `../../packages/dsh-client-preferences`，请先构建该共享包。
在本目录运行 `pnpm install --frozen-lockfile`，再从 **插件** > **添加插件** 选择本目录。
打开 **插件** > **峰谷时钟** 详情页即可切换显示样式或调整时间线倒计时。

## 实拍截图

两张图都在固定演示时刻截取，上方是默认时间线样式及其倒计时胶囊，下方是文字样式。

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img
width="221" alt="带有下一次峰谷切换倒计时的侧栏时间线" src="docs/assets/screenshots/main-light.png"> </picture>

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/text-dark.png"> <img
width="221" alt="文字样式的圆点、当前时段与切换倒计时" src="docs/assets/screenshots/text-light.png"> </picture>

## 开发与验证

```sh
pnpm install --frozen-lockfile
npm test
npm run check
npm pack --dry-run --json
```

产品目标见[产品设计](DESIGN.md)，时段规则、节假日表维护与完整校验命令见[项目文档](docs/README.md)。
