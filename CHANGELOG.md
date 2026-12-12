# 更新日志

本项目版本遵循语义化版本；以下记录按时间倒序，内容与 git 提交一一对应。

## [1.0.34] - 2026-12-12

### 修复（五原则审查 11 条全量闭环）
- **H1 真值门禁**：`verify-test-count` 从「只验用例数」升级为验 `success===true` / `numFailedTests===0` / `numPassedTests===numTotalTests`；假报告负向自测 EXIT=1，真报告 ALL PASS 11 checks。
- **H2 F-12 口径**：文档与契约文本统一为「本地静态双向一致性护栏」（占位符纪律/id/group/基线质量），明确非模型级双向调用；模型级双向比对列入路线图。
- **M1 白名单绕过**：`verify-client-only` 与单测白名单由前缀匹配改 hostname 精确匹配，拒绝 `api.deepseek.com.attacker.evil` 类后缀伪装；门禁 16→18 checks。
- **M2 覆盖率门禁**：`vite.config.ts` 加 `thresholds: {lines:85, statements:80}`；CI 加 `test:coverage` 步骤，`verify-docs` 校验该门禁存在。
- **M3/M4 文档口径**：docs/07 文件树修正（补 demoAnswers/theme/evolution.ts，删重复 services 段与错误 src/tests 路径）；AGENTS/README F-11/F-12 实现位置改到 `stores/domains/rules.ts`，README 补 docs/10 链接，`verify-docs` 加 docs/00..10 全覆盖校验。
- **M5/L2 使用指南**：应用内指南 8→10 节（补「优化规则说明」「常见问题」），模板数 8→12 如实，补可选代理口径；FAQ 裸 `{{变量}}` 改 `v-pre` 消除 TS2339。
- **L1 进化失败清理**：`EvolutionAuditEntry.action` 加 `skip`；自动进化重试耗尽后清残余证据并重置 retries，避免下次重复评价与审计单调增长。
- **L3 Node 基线**：package.json 加 `engines: node >=20 <25`；AGENTS/docs/07/docs/10 固化 Node24 基线（Node26 jsdom31 假阳性）。
- **L4 代理例外口径**：docs/01 NFR-1 与 docs/06 补注用户已解禁的可选独立代理 `server/proxy.mjs` 例外。

### 门禁
- 十一道门禁全绿：typecheck / test(283/41) / coverage(lines≥85,statements≥80) / build / audit(0 漏洞) / logo(31) / theme(52) / docs(51) / client-only(18) / test-count-truth(11)。

## [1.0.33] - 2026-12-11

### 新增
- **P1 访客态会话暂存**：新增 `src/services/guestSession.ts`，访客态界面草稿写入 `sessionStorage`（键 `pw_guest_session_v1`）——刷新不丢、关标签即由浏览器销毁；不进 Vault、不写 localStorage。`store.restoreGuestOnBoot()` / `syncGuestDraft()` / `exitGuest` / `createVault` 四点收口，已解锁 Vault 时恢复逻辑直接返回（加密态隔离）。
- **P2 配置示例**：新增 `server/.env.example`（键名与 `proxy.mjs` 实际读取的 `WENXIN_API_KEY` / `WENXIN_MODEL` / `WENXIN_UPSTREAM` / `PORT` / `PROXY_ALLOW_ORIGIN` / `PROXY_MAX_BODY` 对齐）。
- **P3 代理健康探针**：`server/proxy.mjs` 新增 `GET /api/health`，只返回 `{ok, upstream主机名, model, hasCredential}`；前端 `probeProxy()` 启动时静默探测，`store.proxyReady` 为 false 时访客条提示「⚠ 代理未启动」。
- **P4 用例数真值门禁**：新增 `scripts/verify-test-count.mjs`（CI 第十道门禁）+ `scripts/lib/doc-counts.mjs`（与 `verify-docs` 共用口径提取，消除双份实现漂移）；`pnpm run test:count` 产出 `.test-report.json`，门禁用真实 vitest 结果核对三文档声明用例数与测试文件数。

### 修复
- `server/proxy.mjs` 健康路由初版误用未定义标识符 `API_KEY`（会抛 ReferenceError）→ 改为 `WENXIN_KEY`；`node --check` 通过。
- **访客态刷新丢态**：`enterGuest()` 原先只在保存历史/迭代时才写草稿，用户点了「先逛逛」但没输入就刷新，会掉回解锁遮罩 → 改为 `enterGuest` 立即落一份草稿，刷新后仍停留访客态（浏览器冒烟实证）。
- **代理探测误报**：`probeProxy()` 原先对任何 `!res.ok` 都返回 false（含 404 旧版代理），导致误显「代理未启动」→ 改为 404/非 2xx 返回 null（无法判断），仅网络层异常才返回 false。
- **测试并发确定性**：曾出现一次 12 文件 suite 级失败、用例全跳过（211/282），形态为加载阶段失败而非断言失败；`vite.config.ts` 显式 `maxWorkers: 8` + `hookTimeout: 30000` + `testTimeout: 20000`，改后连跑 11 轮全绿（8.46s/轮）。
- `verify-docs.mjs` 原先只校验三文档彼此一致、不核对真实测试数（口径漂移盲区）→ 现由 `verify:test-count` 补齐，且 `verify-docs` 的 CI 门禁覆盖检查从 2 项扩到 5 项。

### 测试
- 新增 `tests/guest-session.test.ts`（11 用例）：草稿往返/未写入/结构损坏/非法 JSON/清空/不写 localStorage + store 侧同步、刷新恢复、加密态隔离、退出清空、非访客不污染。
- 新增 `tests/proxy-health.test.ts`（4 用例，真进程 + 假上游）：就绪返回 ok+hasCredential 且不泄露 Key 原文、上游只暴露主机名不暴露路径、无凭据时 hasCredential=false 而 ok=true、未知路径仍 404。
- 用例数 267 → 283（41 文件）。测试文件数门禁用 `testResults.length`（vitest JSON 的 `numTotalTestSuites` 是 describe 块数，非文件数）。

### 文档
- docs/05（先逛逛文案 + 代理未就绪提示）、docs/06（访客 sessionStorage 隐私口径与加密态隔离）、docs/07（文件树补 guestSession/proxyChat/.env.example/新脚本 + CI 十道门禁）、docs/08（先逛逛刷新不丢 + /api/health 说明）、docs/10（命令与 CI 链）、AGENTS.md（命令 + 交付口径 + 用例数）同步。

## [1.0.32] - 2026-12-11

### 变更
- 默认态「文心一言（体验版）」升级为「智谱 GLM（免费主力）」：默认演示槽位改由服务端代理调用智谱 `glm-4-flash`，用户免填 Key、免登录；代理未启动时仍回退内置演示。
- 新增 `server/.env` 零依赖加载（`server/proxy.mjs` 启动时读取，已 gitignore，不进 dist）。
- 新增 `scripts/dev-all.mjs`：`pnpm run dev` 一条命令同时起代理与 Vite，Ctrl+C 一起退出。
- 代理默认上游模型改 `glm-4-flash`；`src/services/proxyChat.ts` 请求体 model 同步。
- 界面文案同步：顶栏按钮、体验条、先逛逛按钮、设置弹窗、模型下拉、使用指南提示。

### 测试
- `tests/store-actions.test.ts` / `tests/component-app.test.ts` 断言文案同步新默认名；用例数维持 267（该版本时点）。

### 文档
- docs/05、docs/08、docs/10 同步默认态与启动方式（`pnpm run dev` 一条命令 + `server/.env`）。
## [1.0.31] - 2026-12-11

### 测试
- tests/proxy-hardening.test.ts 补 2 条断连断言（客户端断连后上游收到 close 取消生效、断连后代理仍能服务后续请求），5→7 用例。
- 慢速 SSE 假上游 + 代理侧 res close 计数轮询，规避客户端 req.destroy 同步竞态；负向实证移除断连取消后闸门 EXIT=1。

 
## [1.0.30] - 2026-12-11

### 加固
- 文心代理(server/proxy.mjs)分层审查加固：请求体 1MB 上限+超限 drain 防 reset、客户端断连 AbortController 取消上游、res.headersSent 保护、CORS 白名单、query 路径兼容、messages 非数组 400、背压 drain 等待、上游地址可配置(WENXIN_UPSTREAM)。
- 新增 tests/proxy-hardening.test.ts（5 用例，真进程+假上游），负向实证注入旧 reset 缺陷后闸门 EXIT=1。
- 假上游端到端冒烟 5/5 PASS（免真 key 免外网）；客户端断连后上游收到 close 实证取消生效。


## [1.0.29] - 2026-12-11

- 演示模式由纯内置假数据升级为「文心真实代理优先 + 内置演示回退」：用户解禁 NFR-1 后新增零依赖 Node 代理（server/proxy.mjs，仅内置 http+fetch），凭据只在服务端环境变量 WENXIN_API_KEY，前端零配置、免登录、免用户自己的 key。
- 前端新增 src/services/proxyChat.ts（同源 POST /api/wenxin + SSE 流式解析），vite.config.ts 加 /api 开发代理；代理未启用（测试环境 / VITE_WENXIN_PROXY=0）或未配凭据时自动回退内置演示，现有 demo 契约 100% 保留。
- 真启动健康检查：假凭据打真实 qianfan 端点返回结构化 401 invalid_iam_token，证明 URL/协议/鉴权头正确，填入真实 key 即可流式。新增 6 条代理 SSE 契约测试（254→260 用例）。
- docs/07 文件树补 server/proxy.mjs 与 proxyChat.ts；docs/10 部署运维补代理启动说明；AGENTS.md NFR-1 增可选代理例外（代理为可选增值进程，不进 dist 产物，纯静态部署仍成立）。
## [1.0.28] - 2026-12-11

- 接入文心一言为 OpenAI 兼容预设（千帆 qianfan.baidubce.com/v2，ERNIE 4.0/3.5），复用现有 fetch+SSE 流式链路，无后端、无新增依赖。
- NFR-1 出网白名单两处（verify-client-only.mjs / client-only.test.ts）同步纳入文心端点；docs/08 配置表补文心行；新增 3 条预设契约测试（251→254 用例）。
- 无 AI 演示模式品牌化为「文心一言（体验版）」呈现（UI 文案/下拉/toast/文档同步），本质仍为无需密钥、不触网的内置演示输出，标注「体验版/非真实 API」避免误导。
## [1.0.27] - 2026-12-11

- 学习秒哒参考 app 的「优化后提示词」规则：在通用规则注入「抽象质量词→可验证标准展开」，在代码规则注入「抽象要求→可执行检查项 + 具名规范映射（PEP 8 / Google Style Guide / Airbnb）」。
- 占位符纪律、无引导语、无代码围栏三条最高优先级约束保持不变；新增 5 条契约测试固化规则精修成果（246→251 用例）。

## [1.0.26] - 2026-12-11

自我批判闭环：把上轮误判为「无法代劳」的两项（CI 平台侧验证、NFR-1 产物层红线）用真命令闭合。

- **CI 平台侧证伪**：上轮把「CI 第八门禁平台侧确认」列为本地无法代劳的 P3；本轮发现 gh CLI 未登录但仓库公开，用 web_fetch 查 GitHub Actions 公开页，dad65fd（v1.0.25 含第八门禁 verify:docs）状态 success，最近 25 次运行全绿。第八门禁已在平台侧真跑通过，上轮「无法代劳」结论不成立。
- **NFR-1 产物层门禁（项目核心红线首次在构建产物层验证）**：新增 `scripts/verify-client-only.mjs`（零依赖，16 项断言）+ `tests/client-only.test.ts`（4 用例，测试自实现）：对 dist 静态取证——22 文件中 14 个文本文件 25 个 URL 全部落在白名单（用户自配端点/本地模型/W3C 命名空间/Vue 错误文档占位），零项目方出网；CSP 锁死 default-src self + script-src self + object-src none + base-uri self + connect-src self/http/https/ws/wss；产物 JS 无 axios/gtag/analytics/segment/sentry/mixpanel 遥测特征。
- **负向实证**：往 dist JS 注入 `https://evil-tracker.example.com/collect` → verify:client-only EXIT=1 精确报出 offender，还原后 PASS。
- 接入 verify:client-only 到 package.json + CI 第九道门禁；同步 AGENTS.md / docs/07 / docs/10 / README.md 至 246 用例与九门禁口径。
- 数据：用例 242→246（35 文件）；十门禁真实退出码全 0（TC/TST246/BLD/AUD0/FRZ/VLG/VTH/VD45/VCO16）。
## [1.0.25] - 2026-12-11

将跨文档口径校验固化为零依赖门禁（兑现上轮全量审查列出的 P3 建议），防 docs/07 漂移同类问题复发。

- 新增 `scripts/verify-docs.mjs`（零依赖 Node，45 项断言）：三核心文档「测试总用例数」口径一致 + ≥200 基线、F-01..F-12 在三文档齐全、README 相对链接全解析、CHANGELOG 版本连续无缺号、package.json 版本与顶部一致、CI 含 logo/theme/docs 门禁。局部计数（如「F-12 闭环 7 用例」）按紧邻前缀排除，避免误判。
- 新增 `tests/docs-consistency.test.ts`（5 用例，测试自实现校验逻辑不 import 被测脚本）：口径一致/F 标识/链接/版本/门禁与 CI 缩进契约。
- 接入 `verify:docs` 到 package.json + CI 第八道门禁；同步 AGENTS.md / docs/07 / docs/10 / README.md 门禁口径与 scripts 清单。
- 负向实证：把 docs/07 用例数改为 227 → EXIT=1 精确报 `case counts consistent across docs (got 237,227)`，还原后 PASS。
- 数据：用例 237→242（34 文件）；十门禁真实退出码全 0：TC / TST242 / BLD / AUD(0 漏洞) / FRZ / VLG / VTH / VD(45 项)。
- 本轮源码逐字审查 crypto/llm/storage 三 service + 全项目遗留标记扫描（0 TODO / 0 debugger / 0 空 catch / 0 硬编码密钥），确认无新代码缺陷，不为凑数硬造测试。
## [1.0.24] - 2026-12-11

全量审查收口：修复 docs/07 项目结构文档的历史同步遗漏，文档与代码口径重新对齐。

- docs/07：CI 步骤由旧的 5 步修正为七道门禁（install → typecheck → test → build → audit → logo → theme）；测试口径 227 → 33 文件 237 用例；scripts 清单补齐 preview / verify:theme；scripts/ 目录职责补齐 verify-theme.mjs；evolution.test.ts 用例数 6 → 7（取证源文件 it() 计数为 7）；章节标题「v1.3 增补」改为通用「增补能力归属」。
- 全程 only change docs/07 + 本 CHANGELOG + package 版本；九门禁复核仍全绿（代码未变，文档一致性修复）。
## [1.0.23] - 2026-12-11

兑现 v1.0.22 报告的最优选择：浏览器视觉冒烟闭合最后一块证据，并在取证中揪出并修掉一个真偏差。

- **视觉冒烟（真实证据）**：起 vite preview + headless Edge CDP，跨 tick 用 `getComputedStyle` 采样 6 主题 `.btn.primary` 真实渲染色，6/6 精确匹配主色锚点（default rgb(72,104,247)、tech-blue (28,110,245)、vibrant-orange (196,83,5)、elegant-purple (159,67,246)、nature-green (12,134,94)、classic-dark (161,161,170)）；6 张截图留档 `docs/theme-smoke-*.png`。中途遭遇同 tick 样式缓存假阴性与 CSS 过渡残余，均通过跨 tick + 禁用过渡的正当取证排除，未改断言迁就。
- **真偏差修复（owner 意识）**：取证发现 `SettingsModal.vue:211-215` 主题预览圆点仍用旧色（#4f6ef7 等），与 style.css 新 AA 主色脱节（承诺-行动不一致，verify-theme 原 42 项未覆盖）。同步 5 个圆点色值，并把「圆点色=主色」纳入 verify-theme（42→52 项）与 tests/theme-contrast.test.ts（9→10 用例）双门禁；负向实证改回旧色即 EXIT=1 精确报错，还原后 PASS。
- **数据**：用例 236→237（33 文件）；九门禁真实退出码全 0：TC / TST237(0 Unhandled) / BLD / AUD(0 漏洞) / FRZ / VLG / VTH(52 项 0 WARN)。
- **文档同步**：AGENTS.md / docs/10 / package.json 版本 1.0.23。
## [1.0.22] - 2026-12-11

兑现 v1.0.21 报告的最优选择：把 5 个浅色主题按钮白字/主色对比度修到 WCAG AA >=4.5:1，并把 verify-theme 的 WARN 升级为强制门禁。

- **主色校准（路线 A：保留白字、色相不变微调明度）**：default #4F6EF7→#4868F7（4.57:1）、tech-blue #3B82F6→#1C6EF5（4.57）、vibrant-orange #F97316→#C45305（4.58）、elegant-purple #A855F7→#9F43F6（4.56）、nature-green #10B981→#0C865E（4.58）；对应 `--primary-bg` rgba 同步。路线 B 深字方案因 default 4.14 / elegant-purple 4.48 仍不达标且蓝紫观感割裂被否决。
- **强制门禁**：`scripts/verify-theme.mjs` 删除 BTN_FLOOR/WARN 下界锁定，改为遍历全部浅色主题断言白字/主色 >= AA 4.5，低于即退出码 1；现 42 项断言 0 WARN。
- **解析器同类脆弱性一并修净**：新增「浅色主色锚点精确匹配」用例时首跑失败——block() 原按行 split，单行多声明把 `--primary-bg` 串进 `--primary` 值；两处解析器（verify-theme.mjs 与 theme-contrast.test.ts）统一改按分号切声明，并清掉 verify-theme 无用的 NL 常量。
- **测试固化**：`tests/theme-contrast.test.ts` 新增主色锚点断言，用例 235→236（33 文件）。九门禁真实退出码全 0：TC / TST236 / BLD / AUD(0 漏洞) / FRZ / VLG / VTH(42 项 0 WARN)。
- **文档同步**：docs/05界面设计.md（6 主题色值 + 主色校准）、AGENTS.md / docs/10部署运维.md（236 用例 + 强制门禁口径）。
## [1.0.21] - 2026-12-11

- **深色主题视觉回归固化**：新增 `scripts/verify-theme.mjs`（零依赖，42 项断言）——从 src/style.css 解析 6 主题色值变量，用 WCAG 公式断言全主题正文 text1/text2 对 bg >=4.5:1、classic-dark 覆盖全套 7 色且六色锚点精确匹配、按钮深字/浅底 >=4.5:1、无 prefers-color-scheme（单一 data-theme 坐标系）、logo 双入口宿主侧滤镜在位。
- **如实披露**：5 个浅色主题按钮白字/主色对比度 2.54~4.28:1 低于 AA 4.5（历史遗留，非本轮引入），脚本以 WARN 输出并锁定下界防回退，不擅自改浅色配色（避免波及 25 张基线重冒烟）。深色主题全指标达标（text1 14.98 / text2 7.42 / 按钮 6.91:1）。
- **测试固化**：新增 `tests/theme-contrast.test.ts`（8 用例，测试自实现 WCAG 公式独立验证，不 import 被测脚本），用例 227→235。
- **CI 第七道门禁**：`pnpm run verify:theme` 挂入 ci.yml 与 package.json scripts；负向测试实测篡改深色锚点后退出码 1 并精确报 2 项失败，还原后 PASS——闸门有效性有证据。
- **文档同步**：AGENTS.md / docs/10 / package.json 版本 1.0.21 全口径拉齐。
## [1.0.20] - 2026-12-11

把上一轮靠人工真机发现的 logo 主题坐标系假闭环，固化为自动化机制闸门：

- **校验脚本**：新增 `scripts/verify-logo.mjs`（零 Node 依赖，守 NFR-1 依赖最小集），31 项断言覆盖源图 sha 锚点、public/src 双 SVG 一致、**SVG 无 prefers-color-scheme**（核心防线，直接堵死坐标系错位回归）、viewBox/data URI、5 类 PNG 尺寸、ico 结构、manifest 主题色/图标、index.html 集成点。
- **测试固化**：新增 `tests/logo-assets.test.ts`（9 用例）复用同一批锚点，`pnpm run test` 本地即覆盖；用例 218→227。
- **CI 第六道门禁**：`pnpm run verify:logo` 挂入 `.github/workflows/ci.yml` 与 package.json scripts；负向测试实测注入 media-query 后退出码 1 并精确报错，还原后 PASS——闸门有效性有证据。
- **文档同步**：AGENTS.md / docs/07 / docs/10 / package.json 版本 1.0.20 全口径拉齐（含修正 docs/07 遗留的「91 用例」旧数）。
## [1.0.19] - 2026-12-11

修正深色主题下 Logo 主题适配的坐标系错位：上一版把反相 filter 内嵌在 `logo.svg` 的 `prefers-color-scheme` 媒体查询里，但应用主题由 `app.ts` 在 `<html>` 上设 `data-theme` 属性驱动；img 引入的 SVG 是隔离文档，读不到宿主 `data-theme`，切「经典黑」根本不触发——属假闭环。

- **SVG 去媒体查询**：`public/logo.svg` 与 `src/assets/logo.svg` 删除 `prefers-color-scheme: dark` 样式块，回归纯图形，消除双坐标系冲突；清理生成脚本遗留的多余引号。
- **宿主 CSS 驱动**：`src/style.css` 为 `[data-theme="classic-dark"] .brand-logo` 与 `.unlock-logo` 加 `filter: invert(1) hue-rotate(180deg) grayscale(1) brightness(3) contrast(1.4)`，与应用主题机制同坐标系。
- **真机验证**：预览服务切「经典黑」后截图取样，logo 像素 RGB(103,103,105) / 背景 RGB(28,28,31)，对比度约 3.0:1 达 WCAG 非文本图形下限，鲸鱼轮廓清晰可见。
- **文档同步**：README logo 段与本节如实反映真实机制；package.json 版本升至 1.0.19。
## [1.0.18] - 2026-12-11

把用户提供的鲸鱼 + “XC” 深蓝花体图片落地为跨平台图标资产并接入应用：

- **图标资产**：桌面原图（2048×2048，白底）保真转透明背景，裁 ink bbox 留 6% padding，LANCZOS 生成 8 种尺寸 PNG、多尺寸 favicon.ico、maskable 图标；内嵌 PNG 的 `public/logo.svg` 为纯图形（不改原图几何与原色）；深色适配后续修订为宿主 CSS 驱动，见 1.0.19。
- **PWA / Web**：index.html 接入 svg favicon / ico fallback / apple-touch-icon / manifest.webmanifest / theme-color；manifest 仅声明浅色主题色（原图为单浅色设计，未擅自增加互补色）。
- **界面接入**：App.vue 顶栏 brand 与解锁遮罩改用 `src/assets/logo.svg?url` 绑定（Vite 资源处理规避 jsdom 下绝对路径图标加载报错）；`style.css` 的 `.brand-logo` 由占位渐变方块改为 img 展示。
- **验证**：SVG XML 解析通过（viewBox 0 0 192 192、data URI、dark media query 在位）；预览服务 HTML/SVG/HASHED_SVG/MANIFEST/ICO 全部 HTTP 200；浏览器可访问性树确认顶栏 `image "提示词工坊 Logo"` 渲染；五门禁真实退出码全 0（TC / TEST 218 / BLD / AUD 0 漏洞 / FRZ）。

## [1.0.17] - 2026-12-11

延续「完整审查」口径，修正版本元数据一致性偏差：package.json 版本号长期停留脚手架默认的 1.0.0，与 CHANGELOG（1.0.16）及 git tag（v1.0.16）脱节。

- **package.json**：version 1.0.0 → 1.0.17，作为包元数据的事实来源与最新版本对齐。
- **说明**：lockfile v9 importers 根块不记录根包 version，`--frozen-lockfile` 不受影响（已实测）。

## [1.0.16] - 2026-12-11

兑现「执行全部建议」P1 缺口：补齐仓库自身许可证声明，消除架构纪律审查中唯一实质偏差。

- **LICENSE**：新增仓库根目录 LICENSE，采用 GNU AGPL-3.0 全文（取自 SPDX 官方 license-list-data，236 行 / 34020 字节，关键条款 4/4 命中），与参考项目及 README 既有口径一致。
- **README**：许可证段明确本项目采用 AGPL-3.0 并链接 LICENSE 全文。
- **AGENTS.md**：文档阅读顺序纳入 LICENSE。
- **说明**：协议选择承袭 README 已声明的 AGPL-3.0 口径，属默认延续而非新增决策；如需改为 MIT/Apache-2.0，替换 LICENSE 并同步 README 即可。

## [1.0.15] - 2026-12-11

兑现上轮最优选择：把真浏览器七环冒烟固化为可复现集成测试（evidence-first，逐行取证 app.ts/optimizer.ts/llm.ts 契约后编写，真 node:http SSE 假服务 + 真 WebCrypto + 真 pinia store，不 vi.mock 生产逻辑）：

- **测试补强**：新增 tests/e2e-full-flow.test.ts（7 用例），一条链贯穿「建库→测试连接→一键优化（占位符逐字保留+自动入库+证据捕获）→对比测试（原始/优化两侧分别发请求）→加密导出（pwenc 信封+明文零泄露）→清空→导入恢复→篡改 salt 拒绝（SaltMismatch）」；含一次 session 走完 1→7 的全链串跑。用例 211→218（31 文件全绿）。
- **价值**：此前七环靠手工真浏览器验证，碎片单测只覆盖单点；本轮把整机能跑变成一条命令可复现的门禁，消除「有真证据但无自动化」断层。
- **验证**：五门禁真实退出码全 0——typecheck / test(218) / build(JS 150.13 kB) / audit(0 漏洞) / frozen-lockfile。
## [1.0.14] - 2026-12-11

补进化三层评价的契约级断言（evidence-first：逐行取证 src/services/evolution.ts 124 行 + tests/evolution.test.ts 现有 7 用例，只补真实语义约束，非覆盖率刷分）：

- **测试补强**：新增 tests/evolution-contract.test.ts（9 用例），断言证据上限 200 截断保最新、groupEvidence 空白过滤、三档 outcome/failureType（success/partial/quality-shortfall/discipline-drift）、confidence 与确定性正相关且下界=MIN_CONFIDENCE、weakTruth 真值优先绕过启发式误判、passesBidirectional 四条件逐个否决、minimalDiff 增量幂等不重复追加经验段、buildContract 空证据诚实回退。用例 202→211（30 文件全绿）。
- **覆盖率口径诚实披露**：evolution.ts 本就 100% Lines，整体 Stmts 94.14% 与上轮持平；本轮价值在语义契约可信度（先评价再更新、底层优先、可证伪可逆）而非覆盖率数字。
- **验证**：五门禁真实退出码全 0——typecheck / test(211) / build / audit(0 漏洞) / frozen-lockfile；覆盖率 COV=0（All files Stmts 94.14 / Branch 87.01 / Lines 96.63）。
- **环境交接**：上轮「最优选择」真机 Ollama 端到端因环境消失无法执行——四路证据（tasklist 无进程、netstat 无本地 11434、curl /api/tags 空、ollama.exe 路径不存在）确认，按纪律不伪造真机截图，证据化交接待环境恢复后再验。
## [1.0.13] - 2026-12-10

补齐本地模型探测与两处边界分支（evidence-first，逐行取证 llm.ts L123-153 / useDialogA11y.ts L13 / llm.ts L64,L102，全部为真实可执行分支，未碰防御性不可达兜底）：

- **测试补强**：新增 tests/local-detect.test.ts（6 用例），覆盖 detectLocalModel 的 force 绕缓存、首端口非 2xx 转第二端口 LM Studio、modelId 兜底 local、双端口不可达、失败缓存 10s 短路、命中缓存 30s 过期重探；tests/llm.test.ts 追加 2 用例（响应无正文流 network、demo 流式 AbortError）；tests/domain-a11y.test.ts 追加 1 用例（focusFirst modal 为空安全返回）。用例 193→202（29 文件全绿）。
- **覆盖率**：llm.ts Lines 68/68=100%（Branch 93.33%）、useDialogA11y.ts Lines 30/30=100%（Branch 86.36%）；整体 93.71%→94.14%（Stmts）。
- **如实披露**：剩余未覆盖 Branch 均为 DOM 组合态防御分支（如 shift+Tab 且焦点在非首尾元素），边际收益低，未硬造测试。
- **验证**：五门禁真实退出码全 0——typecheck / test(202) / build / audit(0 漏洞) / frozen-lockfile。
## [1.0.12] - 2026-12-10

补齐 App.vue 入口壳与演示文案路由的最后两块覆盖率洼地（evidence-first，模块级 mock 消除异步弹窗 teardown 竞态）：

- **测试补强**：新增 tests/component-app.test.ts（8 用例），覆盖创建保险库口令校验/达标创建/解锁/异常 toast、Esc 关闭优先级（compare>rule>settings）+ 非 Esc 早退、访客模式进入与退出、品牌/顶栏按钮；新增 tests/demo-answers.test.ts（9 用例），覆盖迭代分支、6 种规则 probe 路由、无 system 消息与无匹配 default。用例 176→193（28 文件全绿）。
- **覆盖率**：App.vue Lines 0%→97.44%（38/39）/ Branch 98.11%（52/53）；demoAnswers.ts Lines/Branch 均 100%；整体 89.17%→93.71%（Stmts）。
- **排错实证**：首轮全量跑出现 2 个 EnvironmentTeardownError（App.vue 的 defineAsyncComponent 动态 import 三弹窗在测试环境 teardown 后才 resolve 加载 scoped CSS）；经二分定位（排除 component-app 后错误消失）+ JSON/verbose reporter 排查，最终用 vi.mock 在模块级 mock 三弹窗消除竞态，unhandled errors 清零，pnpm run test 退出码 0。
- **验证**：五门禁真实退出码全 0——typecheck / test(193) / build / audit(0 漏洞) / frozen-lockfile。
## [1.0.11] - 2026-12-10

补齐 app.ts 未覆盖真实分支与 useDialogA11y 边界分支（evidence-first，防御性不可达分支如实披露）：

- **测试补强**：新增 tests/store-branches.test.ts（12 用例），覆盖 ruleName 三分支、vaultSizeLabel KB、persistSafe catch 不冒泡、startOptimize/iterate 的 AbortError 回滚、saveHistoryEntry 超 200 裁剪、runCompare 一侧 500 写 errorA、stopCompare、restoreHistory 未找到、四个视图开关。tests/domain-a11y.test.ts 追加 2 用例，覆盖空焦点列表 Tab 安全返回、卸载后 Esc 不影响回调。用例 162→176（26 文件全绿）。
- **覆盖率**：app.ts Lines 88.29%→92.91%（262/282）/ Branch 66.9%→72.61%（114/157）；useDialogA11y.ts Lines 93.33%→100%（30/30）/ Branch 68.18%→77.27%；整体 87.94%→89.17%。
- **如实披露**：剩余未覆盖分支集中在 detectLocalModel 本地服务探测（app.ts L305-329，依赖外部 Ollama/LM Studio）与 L331 理论不可达兜底，不为凑数字造测试。
- **验证**：五门禁真实退出码全 0——typecheck / test(176) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.10] - 2026-12-10

补齐 RuleModal 规则进化弹窗测试（F-11/F-12，组件层最后一块洼地，全线 80%+）：

- **测试补强**：新增 tests/component-rule-actions.test.ts（8 用例），覆盖自定义规则列表渲染/编辑/删除、编辑态表单回填与保存带 id、取消编辑重置、一键进化 history 样本分支、成功清空表单、失败 toast、进化中按钮禁用、x/mask/Esc 关闭。用例 154→162（25 文件全绿）。
- **覆盖率**：RuleModal.vue Lines 79.07%→100%（43/43，Branch 98.21%）；组件层全部模块达 80%+（GuideView/TabBar/RuleModal 100%，HistoryView 97.8%，OptimizeView 97.18%，SettingsModal 96.88%）；整体 86.72%→87.94%。
- **验证**：五门禁真实退出码全 0——typecheck / test(162) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.9] - 2026-12-10

补齐 OptimizeView 主界面交互测试（F-01/F-02/F-09，组件层最后一个低于 70% 的洼地）：

- **测试补强**：新增 tests/component-optimize-interactions.test.ts（12 用例），覆盖 pickModel 三分支（local-auto 提示/demo 模式/真实模型）、复制输入与结果、对比测试入口、开始优化按钮与 Ctrl+Enter、停止流式、示例载入、迭代列表渲染、迭代优化与 Ctrl+Enter 迭代。用例 142→154（24 文件全绿）。
- **覆盖率**：OptimizeView.vue Lines 64.55%→97.18%（LH 69/71，Branch 91.57%）；整体 84.36%→86.72%。
- **排错**：local-auto 用例首轮失败——该 option 受 v-if="store.activeLocalName" 控制，补前置后全绿（源码取证定位）。
- **验证**：五门禁真实退出码全 0——typecheck / test(154) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.8] - 2026-12-10

补齐 SettingsModal 交互测试（F-04 模型管理 / F-07 保险库安全的最后一块无测试防线）：

- **测试补强**：新增 tests/component-settings-actions.test.ts（11 用例），覆盖表单三道校验、测试连接成功/失败、服务商切换 watch、主题切换、已保存模型设为默认/删除、自动进化审计区、清空保险库确认与取消、Esc/关闭按钮/遮罩关闭、手动规则管理入口。用例 131→142（23 文件全绿）。
- **覆盖率**：SettingsModal.vue Lines 65.62%→96.88%（LH 62/64）；整体 81.83%→84.36%。
- **排错**：Esc 用例首轮失败——useDialogA11y 把 keydown 绑在 document（非 window），改为 document.dispatchEvent 后全绿（源码取证定位，非猜测）。
- **验证**：五门禁真实退出码全 0——typecheck / test(142) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.7] - 2026-12-10

补齐 HistoryView 组件层最大覆盖率洼地（F-06 历史记录导出/导入/清空链路）：

- **测试补强**：新增 tests/component-history-export.test.ts（9 用例），覆盖 JSON 导出（ISO 时间/迭代结构/文件名/revoke）、加密导出成功与失败、加密导入成功与两类失败（InvalidPassphrase / 其他）、清空确认与取消、详情弹窗迭代渲染与四种关闭方式、导出按钮条件渲染。用例 122→131（22 文件全绿）。
- **覆盖率**：HistoryView.vue 50.54%→97.8% Stmts（Lines 47.56%→98.78%，Funcs 45.45%→95.45%）；整体 78.07%→81.83%。
- **验证**：五门禁真实退出码全 0——typecheck / test(131) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.6] - 2026-12-10

兑现上轮建议：补齐存储服务失败路径单测，把 F-07 安全链路上最后一个未闭环模块抬到全覆盖：

- **测试补强**：新增 tests/storage-edge.test.ts（10 用例），覆盖 loadRaw 损坏 JSON、saveVault 配额超限（QuotaExceededError / NS_ERROR_DOM_QUOTA_REACHED）与非配额错误透传、decryptVault 四类 CorruptedVault 结构校验、vaultSizeBytes 降级。用例 112→122（21 文件全绿）。
- **卫生修正**：清除 tests/storage.test.ts 中对未导出 VAULT_KEY 的无效 import（实测 storage.ts:5 为模块私有 const，旧 import 值为 undefined 却从未使用）；本轮新测试改用字面量 pw_vault_v1 断言。
- **覆盖率**：storage.ts 72.72%→100% Stmts/Branch/Funcs/Lines（加密链路 crypto.ts+storage.ts+evolution.ts 均 100%）；整体 77.46%→78.07%。
- **文档同步**：AGENTS.md / docs/10（用例数 112→122）拉齐实测口径。
- **验证**：五门禁真实退出码全 0——typecheck / test(122) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.5] - 2026-12-10

兑现上轮建议：补齐规则域未覆盖分支与弹窗无障碍单测，把两个逻辑模块抬进高覆盖区：

- **测试补强**：新增 tests/domain-a11y.test.ts（8 用例 / 2 组），覆盖 openRuleModal/closeRuleModal、saveCustomRule 编辑分支（保留 createdAt）、evolveRule 代码围栏清洗、自动进化 catch 重试（retries 0→1 不写审计）与超限回滚（retries 2→3 写 rollback）、useDialogA11y 的 Esc 关闭/焦点归还/Tab 双向焦点陷阱。用例 104→112（20 文件全绿）。
- **覆盖率**：rules.ts 69.07%→88.65% Stmts（Lines 98.63%，唯一未覆盖第 119 行是 minimalDiff 恒保证入口稳定的防御性不可达分支，不造假测试强触发）；useDialogA11y.ts 34.37%→87.5% Stmts；整体 74.32%→77.46%。
- **文档同步**：AGENTS.md / docs/10（用例数 104→112）拉齐实测口径。
- **验证**：五门禁真实退出码全 0——typecheck / test(112) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.4] - 2026-12-10

兑现上轮承诺：补齐加密往返与测试连接的 store 层单测，把安全关键链路钉进 CI 回归网：

- **测试补强**：新增 tests/store-crypto.test.ts（13 用例 / 4 组），覆盖 exportEncrypted 未解锁拒绝与明文零泄露、importEncrypted 四道拒绝门（Locked/BadFormat/SaltMismatch/GCM 篡改 InvalidPassphrase）+ 成功往返 + 按 id 去重、unlockVault 无库/错口令/正确口令恢复持久化数据、testConnection 空 demo key 拒绝与真 SSE 假服务延迟返回。用例 91→104（19 文件全绿）。
- **覆盖率**：app.ts 64.82%→85.75% Stmts（88.29% Lines），整体 68.03%→74.32%；crypto.ts / optimizer.ts / templates.ts 保持 100%。真 WebCrypto（PBKDF2+AES-GCM）+ 真 node:http SSE 假服务，未用 vi.mock。
- **文档同步**：AGENTS.md / docs/10（用例数 91→104）拉齐实测口径。
- **验证**：五门禁真实退出码全 0——typecheck / test(104) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.3] - 2026-12-10

兑现上轮承诺：补齐 store 编排层 action 单测，把 app.ts 覆盖率从 15.4% 抬到 60%+：

- **测试补强**：新增 tests/store-actions.test.ts（24 用例 / 7 组），覆盖模型管理、startOptimize 优化主链（含真实流式中途 AbortError）、iterate 迭代、runCompare 对比、历史操作、F-12 自动进化闭环（阈值/演示跳过/并发去重/低置信回滚/canary 发布）、保险库与访客模式、getters。用例 67→91（18 文件全绿）。
- **覆盖率**：app.ts 15.4%→64.82% Stmts（71.27% Lines），整体 50.13%→68.03%；store 域 64.82% Stmts。假服务沿用真实 node:http + SSE 范式，未用 vi.mock。
- **文档同步**：AGENTS.md / docs/10（用例数 67→91）、docs/07（vitest ^2.1→^4.1、测试环境 jsdom 描述、测试目录职责）拉齐实测口径。
- **验证**：五门禁真实退出码全 0——typecheck / test(91) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.2] - 2026-12-10

### 新增
- 补齐全部 8 个核心组件的挂载测试（@vue/test-utils + jsdom），用例 45→67（17 文件），组件层覆盖率 0%→66.31% Stmts（整体 43.93%→50.13%）。
- 测试环境由 node 切为 jsdom；组件测试前置 localStorage 桩，e2e 假服务仍正常工作。

### 修复
- @vue/test-utils 引入的 glob@13.0.7/minimatch 触发 4 条 moderate CVE：通过 pnpm-workspace.yaml overrides 提升至 glob@14.0.9 / minimatch@11.0.12，pnpm audit 回归 0。

### 验证
- 五门禁真实退出码全 0：typecheck / test(67) / build / audit(0 漏洞) / frozen-lockfile。

## [1.0.1] - 2026-12-10

审查建议全量执行闭环（9 维审查 → 测试补强 → 依赖清零 → CI 对齐）：

- **测试补强**：新增 llm/frame+utils/store-core 三组单测，用例 31 → 45；覆盖率 services 78% → 95%（vitest 4 新口径下全项目 27.21%）。
- **依赖 CVE 清零**：vite 5.4→6.4.6、vitest 2.1→4.1.12、coverage 同步 4.1.12、vue-tsc 2.x→3.4.1；`pnpm audit` 19 项 → **No known vulnerabilities found**。
- **CI 对齐**：node 20→24、pnpm 10→11（与本地验证组合一致）；`pnpm audit --audit-level=moderate` 由 continue-on-error 升级为真门禁。
- **文档同步**：AGENTS.md / docs/06 / docs/10 / CHANGELOG 全部拉齐实测数字。

## [1.0.0] - 2026-12-09

首个完整交付版本：纯客户端 AI 提示词优化工具（Vue 3 + TypeScript + Vite + Pinia）。

### 功能

- **F-01 一键优化**：用户输入原始提示词，选择优化规则与模型，一键调用服务商生成优化结果；支持 SSE 流式输出与中断（F-10）。
- **F-02 多轮迭代**：基于当前优化结果继续追加修改需求，迭代结果独立成卡。
- **F-03 对比测试**：原始与优化结果双栏实时对比，支持停止生成。
- **F-04 模型管理**：OpenAI 兼容 /chat/completions，支持自定义名称、baseURL、apiKey、modelId；首个配置的模型自动设为默认；支持「测试连接」。
- **F-05 模板库**：内置 12 条模板与 16 条优化规则，按场景分组。
- **F-06 历史记录**：加密历史，上限 200 条，支持查看详情与 JSON/加密导出导入。
- **F-07 安全架构**：纯客户端，无后端、无统计、无追踪；AES-GCM + PBKDF2 加密，明文只存在内存。
- **F-08 使用指南**：应用内「使用指南」页，文案源自 docs/08。
- **F-09 输入辅助**：字数统计、复制、清空、示例提示词载入、快捷填词。
- **F-11 规则进化**：权威框架规则库 + AI 从样例/历史一键提炼自定义规则。
- **F-12 自动进化闭环**：每次优化自动捕获不可变证据，达阈值（5 条）离线提炼 canary，三层评价 + 可证伪契约 + 双向测试通过后发布，覆写同 id 使内置规则也进化，无需手点按钮。

### 工程化与质量

- 从 2 行 README 重建为完整入口文档；新增 GitHub Actions CI（pnpm install → typecheck → test → build → audit）。
- 全站 CSP（index.html meta）、3 个弹窗无障碍（role=dialog / aria-modal / Esc 关闭 / Tab 焦点锁定 / 关闭归还焦点）。
- 代码结构：抽取公共 uid 工具、demoAnswerFor 常量、SSE 合帧渲染器、规则域拆分（app.ts 640→524 行）、存储配额保护与体积可观测、自动进化有限重试与状态面板。
- 文档同步：docs/00…09 与根 AGENTS.md 完整覆盖 F-01…F-12。

### 已知限制（详见 docs/09 与各文档）

- F-12 的 minimalDiff 当前为固定模板经验段追加，非真正的模型权重学习；EvolutionEvidence.outcome 恒为 unknown（无外部真值源）。
- 依赖审计共 17 项，均为 devDependencies，不进入生产 bundle；CI 以 continue-on-error 记录趋势。（2026-12-10 后续已升级清零，见下条）
- 保险库存于 localStorage，单键上限即浏览器配额（通常 5MB），超限会给出明确错误提示。
