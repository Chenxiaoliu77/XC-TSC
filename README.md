# 提示词工坊（Prompt Workshop）

> 纯客户端 AI 提示词优化工具。一键优化 / 多轮迭代 / 对比测试 / 多模型管理 / 本地加密历史 / 规则自进化。
> 无后端、无账号、无统计、无追踪：你的提示词、API 密钥与历史只留在这台设备上，出网仅发生在你主动配置的服务商。

## 项目图标（Logo）

项目图标由桌面上提供的鲸鱼 + “XC” 深蓝花体原图转化而来，保真保留原几何与原色，仅将纯白背景处理为透明：`public/logo.svg`（纯图形；深色主题由宿主 CSS `[data-theme="classic-dark"]` filter 反相，与 app.ts 主题机制同坐标系）、`public/logo.png`（透明 PNG 全尺寸）、`public/logo-192.png` / `logo-512.png` / `logo-maskable-512.png`（PWA）、`public/favicon.ico`（多尺寸）、`public/apple-touch-icon.png`（iOS）、`public/manifest.webmanifest`（PWA 清单）、`public/logo-source.png`（原始图备份）。应用顶栏与解锁页均已接入该图标。

![主界面](docs/f12-主界面-自动进化已发布.png)

## 功能

| 标识 | 能力 | 说明 |
| --- | --- | --- |
| F-01 | 一键优化 | 输入原始提示词，选规则，一键流式生成优化结果 |
| F-02 | 多轮迭代 | 在结果上继续下达修改指令，逐轮打磨 |
| F-03 | 对比测试 | 原始 vs 优化并发请求，逐字 diff |
| F-04 | 模型管理 | OpenAI 兼容 / Ollama 本地模型，多配置切换 |
| F-05 | 模板库 | 内置模板与自定义规则库 |
| F-06 | 历史记录 | 本地加密保存，上限 200 条 |
| F-07 | 安全架构 | PBKDF2 + AES-GCM 加密存储，数据不出本机 |
| F-08 | 使用指南 | 应用内「使用指南」页签 |
| F-09 | 输入辅助 | 字数/复制/清空/示例载入 |
| F-10 | 流式输出 | SSE 实时渲染，可中断 |
| F-11 | 规则进化 | 手动从样例提炼规则 |
| F-12 | 自动进化闭环 | 每次优化自动留证，达阈值离线提炼 canary 并发布 |

## 5 分钟上手

```bash
pnpm install
pnpm run dev
```

打开终端显示的地址 → 默认即「智谱 GLM（免费主力）」，无需任何 Key 直接输入提示词点优化（`pnpm run dev` 已同时起代理；凭据放 `server/.env`）。也可首次进入创建保险库口令 → 设置里填入你自己的模型（名称 / baseURL / apiKey / modelId）→ 回到「提示词优化」点优化。

## 隐私与安全

- **纯客户端**：所有逻辑在浏览器内运行，无自建后端；不存在服务端日志、cookie 会话或统计上报。
- **加密存储**：密钥与历史经 PBKDF2（250,000 次）+ AES-GCM 加密后落在 `localStorage` 单键 `pw_vault_v1`，明文只在内存。
- **可控出网**：唯一网络出口是你自己配置的模型 baseURL（含 Ollama 本地探测 `localhost:11434/1234`）。
- **可移植备份**：设置 → 高级 → 加密导出得到 `.pwenc` 文件；导入需同一口令。

详见 [docs/06安全与隐私.md](docs/06安全与隐私.md)。

## 文档

按阅读顺序：

1. [00 参考项目分析](docs/00参考项目分析.md) — 参考项目与取舍事实来源
2. [01 需求规格](docs/01需求规格.md) — F-01…F-12 与 NFR
3. [02 架构设计](docs/02架构设计.md) — 四层边界
4. [03 数据模型与存储](docs/03数据模型与存储.md) — 类型与加密 Vault
5. [04 核心流程设计](docs/04核心流程设计.md) — 优化/迭代/对比流程
6. [05 界面设计](docs/05界面设计.md) — 布局与视觉规范
7. [06 安全与隐私](docs/06安全与隐私.md) — 加密方案与威胁模型
8. [07 项目结构](docs/07项目结构.md) — 文件职责与命名
9. [08 使用指南](docs/08使用指南.md) — 应用内指南文案源
10. [09 迭代路线图](docs/09迭代路线图.md) — 方向与长期不做
11. [10 部署运维](docs/10部署运维.md) — 构建/静态部署/HTTPS/备份恢复/故障排查

## 开发

| 命令 | 用途 |
| --- | --- |
| `pnpm run dev` | 本地开发（同起智谱代理 + Vite） |
| `pnpm run typecheck` | 类型检查（NFR-5 门禁） |
| `pnpm run test` | Vitest 单测 |
| `pnpm run verify:logo` | logo 资产一致性校验 |
| `pnpm run verify:theme` | 主题对比度与坐标系校验 |
| `pnpm run verify:docs` | 跨文档口径一致性校验 |
| `pnpm run verify:client-only` | NFR-1 产物层出网校验 |
| `pnpm run build` | 构建静态产物到 `dist/` |
| `pnpm run preview` | 预览构建产物 |

改动后的硬性要求：三连（`typecheck` / `test` / `build`）全绿；界面改动需浏览器冒烟。详见 [AGENTS.md](AGENTS.md)。

## 技术栈

Vue 3 + TypeScript + Vite + Pinia，无 UI 库，手写 CSS。运行时依赖仅 `vue`、`pinia`。

## 许可证

本项目采用 GNU AGPL-3.0 许可证，全文见 [LICENSE](LICENSE)。参考项目 linshenkx/prompt-optimizer 同为 AGPL-3.0；本实现未引入其源码，文档取舍见 docs/00。