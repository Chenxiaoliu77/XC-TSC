# AGENTS.md — 提示词工坊（Prompt Workshop）

> AI 协作入口文档。本仓库为 EvoMap 完整套件模式交付：文档（docs/00…09）与代码（src/）一体。

## 项目是什么

纯客户端 AI 提示词优化工具（Vue 3 + TypeScript + Vite + Pinia），学习自 linshenkx/prompt-optimizer v2.18.1（43,307★，AGPL-3.0）。核心功能：一键优化 / 多轮迭代 / 对比测试 / 多模型管理 / 加密历史。无后端、无统计、无追踪。

## 文档阅读顺序（新会话/新协作者按此顺序读）

1. [docs/00参考项目分析.md](docs/00参考项目分析.md) — 参考项目档案、核心数据流与模板纪律、保留/移除/新增决策（一切取舍的事实来源）
2. [docs/01需求规格.md](docs/01需求规格.md) — F-01…F-12 功能需求、NFR 非功能需求、非目标清单
3. [docs/02架构设计.md](docs/02架构设计.md) — 四层架构、与参考项目逐项对照表、模块边界纪律
4. [docs/03数据模型与存储.md](docs/03数据模型与存储.md) — 类型定义、加密 Vault 存储设计
5. [docs/04核心流程设计.md](docs/04核心流程设计.md) — 优化/迭代/对比流程、错误分级、状态机
6. [docs/05界面设计.md](docs/05界面设计.md) — 布局、4 页签结构、视觉规范
7. [docs/06安全与隐私.md](docs/06安全与隐私.md) — AES-GCM+PBKDF2 方案、威胁模型与对策
8. [docs/07项目结构.md](docs/07项目结构.md) — 依赖最小集、文件树职责、命名规范
9. [docs/08使用指南.md](docs/08使用指南.md) — 用户视角指南（应用内「使用指南」页文案来源）
10. [docs/09迭代路线图.md](docs/09迭代路线图.md) — v1.x 方向与长期不做清单
11. [docs/10部署运维.md](docs/10部署运维.md) — 构建/静态部署/HTTPS/备份恢复/故障排查
12. [CHANGELOG.md](CHANGELOG.md) — 版本变更记录
13. [LICENSE](LICENSE) — GNU AGPL-3.0 许可证全文（协议口径见 README「许可证」段）

## F-xx 标识对照表

| ID | 需求 | 实现位置 |
| --- | --- | --- |
| F-01 | 一键优化 | src/stores/app.ts（startOptimize）+ src/components/OptimizeView.vue |
| F-02 | 多轮迭代 | src/stores/app.ts（iterate）+ OptimizeView.vue 迭代区 |
| F-03 | 对比测试 | src/stores/app.ts（runCompare）+ src/components/CompareModal.vue |
| F-04 | 模型管理 | src/components/SettingsModal.vue + src/constants/providers.ts |
| F-05 | 模板库 | src/components/TemplatesView.vue + src/constants/templates.ts |
| F-06 | 历史记录 | src/components/HistoryView.vue + store（上限 200 条） |
| F-07 | 安全架构 | src/services/crypto.ts + src/services/storage.ts（方案见 docs/06） |
| F-08 | 使用指南 | src/components/GuideView.vue（文案源 = docs/08） |
| F-09 | 输入辅助 | OptimizeView.vue（字数/复制/清空/示例载入） |
| F-10 | 流式输出 | src/services/llm.ts（SSE 解析 + AbortController 中断） |
| F-11 | 规则进化 | src/components/RuleModal.vue + src/stores/domains/rules.ts:51（evolveRule 定义，app.ts 混入调用）+ src/constants/templates.ts（权威框架规则） |
| F-12 | 自动进化闭环 | src/services/evolution.ts（纯逻辑）+ src/stores/domains/rules.ts:98（evolveRuleAutomatically 定义，app.ts 混入调用并捕获证据）+ src/types.ts（EvolutionEvidence/Audit） |

## 常用命令

- `pnpm install` — 安装依赖
- `pnpm run dev` — 本地开发（`scripts/dev-all.mjs` 同时起智谱代理 + Vite；代理读 `server/.env`）
- `pnpm run typecheck` — vue-tsc --noEmit 类型检查（**改动后必跑**，NFR-5 门禁）

> **Node 基线**：测试与全部门禁须在 Node 24（`.github/workflows/ci.yml` 固定 node-version:24）下运行；本地 Node 26 会因 jsdom 31 的 localStorage/sessionStorage 差异产生假阳性（20/283 误报）。
- `pnpm run test` — Vitest 4 单测（crypto/optimizer/storage/evolution/llm/store + 8 组件挂载 + store action 编排 + 加密往返/测试连接 + 规则域/无障碍/存储失败路径/历史导出链路/设置交互/主界面交互/规则进化交互/app分支与弹窗无障碍边界/入口壳逻辑/演示文案路由/本地模型探测与边界/进化三层评价契约断言/七环完整功能闭环集成/文心代理客户端 SSE 解析/logo 资产一致性/主题对比度 WCAG 独立断言 + 主题预览圆点一致性 + NFR-1 产物层出网取证，283 用例）
- `pnpm run test:coverage` — 覆盖率报告（输出 coverage/，@vitest/coverage-v8）
- `pnpm run build` — 构建纯静态产物到 dist/
- `pnpm run verify:logo` — 零依赖 logo 资产一致性校验（CI 第六道门禁，防主题坐标系假闭环回归）
- `pnpm run verify:theme` — 零依赖主题对比度与坐标系校验（CI 第七道门禁，WCAG AA 断言 + 深色主题锚点 + 单一 data-theme 防线）
- `pnpm run verify:docs` — 零依赖跨文档口径一致性校验（CI 第八道门禁，用例数/F 标识/README 链接/版本连续性）
- `pnpm run verify:client-only` — 零依赖 NFR-1 产物层出网校验（CI 第九道门禁，dist URL 白名单/CSP/遥测特征）
- `pnpm run test:count` — 跑全量测试并输出 JSON 报告到 `.test-report.json`（供真值门禁读取）
- `pnpm run verify:test-count` — 零依赖真值门禁（CI 第十道，用真实 vitest 结果核对文档声明用例数与测试文件数）

## 硬性约束（改代码前必读）

1. **NFR-1 纯客户端红线**：禁止引入后端/代理依赖；禁止新增任何出网地址（统计、字体、CDN 一律不加）；出网仅限用户自行配置的服务商 baseURL
   - **例外（用户解禁）**：可选代理 server/proxy.mjs 为独立进程（仅 Node 内置模块），不进 dist 产物；默认态「智谱 GLM（免费主力）」经同源 /api/wenxin 走代理调用智谱 glm-4-flash（凭据在 gitignored 的 `server/.env`），未启动/未配凭据时自动回退内置演示。静态部署不依赖代理，verify:client-only 产物层红线不变。
2. **模块边界**：services/ 不 import components/、stores/；constants/ 不 import services/（docs/02 第 4 节）
3. **加密纪律**：明文密钥与历史只存在于内存（Pinia state）；落库必经 AES-GCM 加密（docs/03 第 2 节）
4. **渲染安全**：模板/历史渲染用文本插值，禁止 v-html（docs/06 第 5 节）
5. **依赖最小集**（docs/07 第 1 节）：运行时仅 vue/pinia；新增依赖必须先同步该文档
6. **文档先行**：行为变更须同步对应 docs/0x；文档非空时不得覆盖，除非明确要求重新生成

## 代码规范

docs/07 第 3 节：组件 PascalCase 文件名 + `<script setup lang="ts">`；常量 UPPER_SNAKE_CASE；store 动作动词开头；文案内联中文；源码字符串统一使用双引号。

## 交付口径

改动后必须运行 `pnpm run typecheck`、`pnpm run test`、`pnpm run build`、`pnpm run verify:logo`、`pnpm run verify:theme`、`pnpm run verify:docs`、`pnpm run verify:client-only` 与 `pnpm run verify:test-count` 并贴出结果作为证据；涉及界面的改动用浏览器冒烟验证后再宣告完成。

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in this repo (Chenxiaoliu77/XC-TSC), managed with the `gh` CLI; file only into this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles use their default label strings: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

This repo uses the single-context layout: one root-level GLOSSARY.md (created lazily on the first real term) plus docs/adr/ for architecture decisions; no GLOSSARY-MAP.md and no per-context glossaries. See `docs/agents/domain.md`.

### Review-to-fix SOP

执行「全部建议 + 五原则审查」类任务时按 docs/agents/review-to-fix-sop.md 的「核实基线→建 todo→逐条落地→负向自测→全门禁复跑→精确提交」流程闭环。
