# 峰谷时钟项目文档

- [产品设计](../DESIGN.md)：问题定位、目标体验、边界与成功标准。
- [使用说明](../README.zh.md) · [English](../README.md) · [开发约定](../AGENTS.md)
- 插件详情页短文档：[中文详情](DETAIL.zh.md) · [English detail](DETAIL.md)

## 时段规则与单一事实来源

两种显示样式共用 [schedule.ts](../src/client/schedule.ts) 中的北京时间时段模型（`PricingPeriod = 'peak' | 'valley' | 'holiday'`）：

- 按北京时间，周一至周五的 09:00–12:00 与 14:00–18:00 为**峰时**（含起点，终点进入谷时）。
- 其余时段、普通周末及调休上班的周末全天为**谷时**。
- 中国法定节假日全天标记为**节假日**（绿色语义 `#239668`），与周末重合时优先显示节假日，实际计价仍归谷时。
- [DeepSeek API 定价参考](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)

年份不在 `COVERED_YEARS` 内时，`periodAt` 与 `nextChangeAt` 返回 `undefined`，不会把法定节假日静默算作谷时或峰时；
若 12 小时视野跨入未覆盖年份（例如 2027-12-31 晚间跨至 2028-01-01），未覆盖区段以中性灰线呈现，
也不臆测跨年后的切换时刻。

## 两种显示样式与设置

插件在 `sidebar.footer.action` 注册单个入口（`id: 'dsh-peak-clock'`、`order: 200`），
在 `plugins.bundle.config` 注册包级设置面板（`key: '@miorin/dsh-peak-clock'`，仅 `view === 'page'` 渲染）。
设置与侧栏共用 `dsh-peak-clock` 的 Cordis 表单，
由 [`@miorin/dsh-client-preferences/profile`](https://github.com/miorin-chan/dsh-client-preferences) 同步。
迁移时，`dsh.peak-clock.` 下的旧键 `display-style`、`show-countdown`、
`countdown-format` 分别对应 `style`、`showCountdown`、`template`。
空模板表示使用本地化格式。

两种显示样式都独占侧栏底栏的一整行，上下各保留 8 px 空白；展开侧栏与收起窄栏共用同一规则。

### 时间线样式（默认）

- 仅在侧栏展开（`wide !== false`）时渲染，收起时返回 `null` 并卸载分钟定时器与 `visibilitychange` 监听。
- 2 px 细线覆盖当前时刻前后各 6 小时（共 12 小时），相邻时段在交接处两侧各 3 px 内以 `oklab` 渐变过渡。
- 线色通过相对颜色语法 `oklch(from <时段色> 0.64 min(c, 0.15) h)` 统一明度与色度上限，
  使橙、蓝、绿三色在细线上视觉分量均衡。
- 默认显示 14 px 高的镂空胶囊（**显示峰谷切换倒计时** 开关默认开启）；在详情页关闭后恢复 7 px 中心圆点，
  外圈与两侧细线通过 `100cqi` 容器查询对齐同一时间渐变，遮罩挖空内部不依赖底色。
- **倒计时格式**支持 `D`（天）、`H`（小时）、`m`（分钟），双写补零，`[文字]` 原样输出；留空或点重置恢复本地化。
  开启倒计时时，悬停与读屏均使用本地化时长。
- 悬停与读屏按时间顺序列出视野内各段的起止时刻和时段，跨北京时间午夜时附上日期，关闭倒计时后仍可查看。
  原生提示用箭头标记指针所在段。各段与渐变共用横向比例，覆盖中央胶囊或圆点，不含两侧内边距。
- 未覆盖年份时整条时间线转为中性灰线，中央镂空胶囊淡化显示 `节假日表未覆盖 {year}`。

### 文字样式（可选）

- 展示 7 px 圆点、当前时段（`峰时` / `谷时` / `节假日`，颜色与时间线一致）及精确到秒的紧凑倒计时，每秒更新。
- 切换为文字样式时，详情页自动隐藏仅适用于时间线的倒计时开关与格式输入行。
- 主视图当前会话正在执行 Turn 且无叠加面板遮挡时，整行淡化为空心灰圈（`.dsh-pkc-muted`），避免干扰进行中的对话。
- 侧栏收起（`wide === false`）时保留居中圆点（`.dsh-pkc-rail`）及完整的 `title` 与 `aria-label`。
- 未覆盖年份时淡化为空心灰圈并显示 `节假日表未覆盖 {year}`。

## 节假日表维护

已收录国务院办公厅 2026 年（国办发明电〔2025〕7 号）与 2027 年（国办发明电〔2026〕10 号）的放假安排，
不试图按农历推算实际放假日期。
后续年度放假安排公布后，在 [schedule.ts](../src/client/schedule.ts) 同步更新 `HOLIDAYS` 与 `COVERED_YEARS`，
并在 [schedule.test.mts](../test/schedule.test.mts) 和 [client.test.mts](../test/client.test.mts) 补充边界与渲染测试。

## 旧插件并入说明

2026-11-29 起，原独立插件「峰谷时间」（`@miorin/dsh-peak-pricing-sidebar`）的时间线渲染、
倒计时胶囊、自定义格式与详情页设置面板已并入本插件并作为默认样式；
原仓库保留完整 Git 历史并归档至工作区 `archive/plugins/dsh-peak-pricing-sidebar/`，
外观 Atlas（`@miorin/dsh-atlas-visual`）中仅保留单一「峰谷时钟」成员并默认启用。

## 开发与验证

```sh
pnpm install --frozen-lockfile
npm test
npm run check
npm pack --dry-run --json
```

在 DSH shell 之外运行 `npm run check` 时，设置 `DSH_INSTALL_DIR` 指向 `@deepseek-ai/dsh` 包目录；
若使用桌面版 ASAR，同时设置 `DSH_NODE_EXECUTABLE` 指向桌面应用可执行文件。
在工作区根目录运行 `node tools/new-dsh-plugin/cli.mts --check plugins/dsh-peak-clock` 核对骨架与八语言元数据。
在一次性 profile 中实机检查深浅主题、账号栏位置、侧栏展开与收起、时间线/文字实时切换、主对话运行淡出与停用清理。
