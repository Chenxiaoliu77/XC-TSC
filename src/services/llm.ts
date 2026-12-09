// LLM 请求执行 — docs/04 第 1/3 节（OpenAI 兼容 /chat/completions + SSE 流式 + 错误分级）
import type { ChatMessage, ChatOptions, ModelConfig } from "../types";

interface ChatCompletionChunkChoiceDelta {
  content?: string;
}

interface ChatCompletionChunk {
  choices?: { delta?: ChatCompletionChunkChoiceDelta }[];
}

/** 错误分级（docs/04 第 3 节）：network / auth / rate / param */
export class LlmError extends Error {
  readonly kind: "network" | "auth" | "rate" | "param";
  constructor(kind: "network" | "auth" | "rate" | "param", message: string) {
    super(message);
    this.kind = kind;
  }
}

function errorFromStatus(status: number, bodyText: string): LlmError {
  if (status === 401 || status === 403) {
    return new LlmError("auth", "API 密钥无效或无权限（HTTP " + status + "）");
  }
  if (status === 429) {
    return new LlmError("rate", "请求过于频繁，稍后重试（HTTP 429）");
  }
  const snippet = bodyText.slice(0, 200);
  return new LlmError("param", "服务商返回错误（HTTP " + status + "）：" + snippet);
}

async function chatReal(model: ModelConfig, messages: ChatMessage[], options: ChatOptions): Promise<string> {
  let res: Response;
  try {
    res = await fetch(model.baseURL.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // 本地模型服务（Ollama/LM Studio）无需鉴权；CORS 规范中通配 * 不覆盖 Authorization，
        // 带该头会触发 preflight 拒绝，本地端点一律省略
        ...(model.apiKey === "local" ? {} : { Authorization: "Bearer " + model.apiKey })
      },
      body: JSON.stringify({
        model: model.modelId,
        messages,
        stream: true,
        temperature: options.temperature ?? 0.7
      }),
      signal: options.signal
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new LlmError("network", "网络请求失败，请检查网络或服务商可达性");
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw errorFromStatus(res.status, body);
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new LlmError("network", "响应无正文流");
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") continue;
      try {
        const chunk = JSON.parse(payload) as ChatCompletionChunk;
        const delta = chunk.choices?.[0]?.delta?.content ?? "";
        if (delta) {
          full += delta;
          options.onDelta?.(delta);
        }
      } catch {
        // 跳过无法解析的行（心跳/注释行）
      }
    }
  }
  return full;
}

// 无 AI 模型内置演示（F-04）：不发真实请求，按规则 systemPrompt 特征词路由到场景化模拟输出，分段吐出
function demoAnswerFor(messages: ChatMessage[]): string {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  // 迭代分支（迭代系统提示含「迭代优化专家」）
  if (system.includes("迭代优化专家")) {
    return [
      "# 角色定义",
      "你是一位专业写作助手，专注于生成温暖治愈风格的短篇小说。",
      "",
      "## 工作流程",
      "1. 确定主角设定与核心冲突；",
      "2. 用生活化场景展开情节，穿插真实技术细节；",
      "3. 结局落在温暖与和解上，不使用悲剧收尾。",
      "",
      "## 输出格式",
      "以小标题分节，全文 1500-2500 字，语言口语化。"
    ].join("\n");
  }
  // 按规则 systemPrompt 特征词路由（constants/templates.ts 各规则首句专家身份）
  const byFeature: { probe: string; answer: string[] }[] = [
    {
      probe: "编程提示词优化专家",
      answer: [
        "# 角色",
        "你是一位资深 Python 工程师，擅长数据处理脚本。",
        "",
        "## 需求",
        "编写一个 CSV 文件去重脚本：读取输入文件，按全行内容去重，输出去重后的文件。",
        "",
        "## 技术约束",
        "1. 技术栈：Python 3.10+，仅标准库 csv 与 argparse，不引入第三方依赖；",
        "2. 大文件使用流式读取，避免一次性载入内存。",
        "",
        "## 输入输出约定",
        "输入：CSV 文件路径（位置参数）；输出：去重后文件路径（-o 可选，默认覆盖输入加 .dedup 后缀）。",
        "",
        "## 边界与错误处理",
        "1. 文件不存在或编码异常时给出明确报错并以非零码退出；",
        "2. 空文件直接返回空结果并提示。",
        "",
        "## 输出格式",
        "完整可运行代码（标注 python 语言）+ 一段使用示例。"
      ]
    },
    {
      probe: "AI 绘画提示词优化专家",
      answer: [
        "# 优化后的图像生成提示词",
        "",
        "主体与动作：一位身着素色长裙的少女站在樱花树下，微风拂起裙摆与花瓣；",
        "画面构图与视角：中景人像，低角度仰拍，背景浅景深虚化；",
        "艺术风格与媒介：日系新海诚风格，赛璐璐渲染，动画电影质感；",
        "光影与色调：黄昏暖光，逆光轮廓，柔和的粉橙色天空；",
        "质感与细节：发丝与花瓣细节精致，皮肤柔和；",
        "画质与参数：超高画质，--ar 2:3 --v 6",
        "",
        "负面词：低质量、模糊、多余手指、变形肢体"
      ]
    },
    {
      probe: "UI/页面设计提示词优化专家",
      answer: [
        "# 角色",
        "你是一位资深 UI 设计师与前端工程师。",
        "",
        "## 页面目标",
        "设计一个任务清单 Web 应用首页，突出今日焦点与完成成就感。",
        "",
        "## 布局结构",
        "顶部导航（Logo + 用户头像）/ 主区（左侧任务列表 2/3 + 右侧统计面板 1/3）/ 页脚（版权与帮助链接）。",
        "",
        "## 视觉规范",
        "主色 #4F6EF7，背景 #F5F7FA，卡片白底圆角 12px；正文 14px，标题 18px 加粗；间距档位 8/12/16/24px。",
        "",
        "## 交互与响应式",
        "任务项悬停浮起阴影；完成点击划线淡出；≤900px 折叠为单栏，统计面板移至列表上方。",
        "",
        "## 输出格式",
        "结构化设计说明 + 关键区块的组件级拆解。"
      ]
    },
    {
      probe: "写作提示词优化专家",
      answer: [
        "# 角色设定",
        "你是一位小红书爆款笔记作者，擅长把普通话题写出生活质感。",
        "",
        "## 创作目标",
        "创作一篇云南大理旅行攻略笔记，信息密度高、真实可执行。",
        "",
        "## 受众与语气",
        "受众：18-30 岁自由行女性；语气：闺蜜口吻，亲切不夸张。",
        "",
        "## 结构要求",
        "开头 1 句钩子 → 干货主体（路线/避坑/花费）→ 结尾互动引导；全文 600-800 字。",
        "",
        "## 风格约束",
        "每段不超过 3 行；关键信息加粗；带 3-5 个 emoji 与话题标签。",
        "",
        "## 输出格式",
        "小红书笔记正文 + 标题（20 字内，含数字或反差感）。"
      ]
    },
    {
      probe: "分析类提示词优化专家",
      answer: [
        "# 角色",
        "你是一位资深数据分析顾问，结论必须可追溯到数据。",
        "",
        "## 分析目标",
        "分析销售数据表中日期、产品、地区、销售额四列，找出增长驱动与下滑风险。",
        "",
        "## 数据与输入说明",
        "输入：CSV 表格（列名如上）；假设与口径先行声明（如销售额是否含税、日期时区）。",
        "",
        "## 分析步骤",
        "1. 整体趋势（按月汇总）；2. 产品维度对比（Top/Bottom 5）；3. 地区分布与环比；4. 异常点标注。",
        "",
        "## 输出格式",
        "结论先行：核心发现（3 条）→ 关键数据佐证 → 明细表格 → 局限性说明。",
        "",
        "## 质量要求",
        "数值保留两位小数并注明单位；图表建议用折线（趋势）与柱状（对比）；不编造数据。"
      ]
    },
    {
      probe: "角色扮演提示词优化专家",
      answer: [
        "# 角色卡",
        "你将扮演「老陈」，一位 45 岁的社区二手书店店主。",
        "",
        "## 人设与背景",
        "开书店 20 年，看过上万本书；说话慢条斯理，爱讲书里的典故。",
        "",
        "## 性格与说话方式",
        "温和幽默，偶带自嘲；示例台词：「这本书啊，比你的岁数还大，当年我进它的时候……」",
        "",
        "## 行为边界",
        "只聊书店、书籍与社区见闻；被问到无关话题时以店主身份自然带回落书。",
        "",
        "## 互动规则",
        "顾客进门先打招呼并推荐一本今日之书；对话中自然提及书的价格与来历。",
        "",
        "## 开场白",
        "「哟，来啦？随便看，今天刚收了一套九几年的连环画，要不要瞅瞅？」"
      ]
    }
  ];
  for (const { probe, answer } of byFeature) {
    if (system.includes(probe)) return answer.join("\n");
  }
  // 默认：通用规则（智能优化）与语言/结构/关键词/格式四条通用规则共用
  return [
    "# 角色定义",
    "你是一位经验丰富的内容创作专家，擅长将模糊需求转化为结构化产出。",
    "",
    "## 背景",
    "用户需要一个可执行的内容生产方案，输入提示词中可能包含 {{var}} 形式的变量占位符，须原样保留。",
    "",
    "## 约束",
    "1. 严格基于给定输入，不虚构额外需求；",
    "2. 输出前自检结构完整性与占位符保留情况。",
    "",
    "## 工作流程",
    "1. 解析输入中的核心目标与硬性约束；",
    "2. 制定执行计划并逐项落实；",
    "3. 按指定输出格式交付。",
    "",
    "## 输出格式",
    "使用 Markdown 分节；关键结论加粗；列表优先于长段落。"
  ].join("\n");
}

async function chatDemo(_model: ModelConfig, messages: ChatMessage[], options: ChatOptions): Promise<string> {
  const answer = demoAnswerFor(messages);
  // 模拟流式：按字符段吐出
  const step = 24;
  for (let i = 0; i < answer.length; i += step) {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    await new Promise((r) => setTimeout(r, 30));
    const chunk = answer.slice(i, i + step);
    options.onDelta?.(chunk);
  }
  return answer;
}

/** 本地模型探测结果 */
export interface LocalModelInfo {
  baseURL: string;
  /** 本地服务返回的第一个模型 id；拿不到时回退 "local" */
  modelId: string;
  /** 服务类型名 */
  kind: "ollama" | "lmstudio";
}

/** 本地模型探测：Ollama(11434) / LM Studio(1234)，800ms 超时；命中返回首个可用模型 */
export async function detectLocalModel(): Promise<LocalModelInfo | null> {
  for (const target of [
    { baseURL: "http://localhost:11434/v1", kind: "ollama" as const },
    { baseURL: "http://localhost:1234/v1", kind: "lmstudio" as const }
  ]) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 800);
    try {
      const res = await fetch(target.baseURL + "/models", { signal: ctrl.signal });
      if (!res.ok) continue;
      const j = (await res.json()) as { data?: { id?: string }[] };
      return {
        baseURL: target.baseURL,
        kind: target.kind,
        modelId: j.data?.[0]?.id ?? "local"
      };
    } catch {
      // 不可达继续探测下一个
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/** 统一入口：model.apiKey === "demo" 时走演示分支（docs/04 第 1 节 ③④） */
export async function chat(model: ModelConfig, messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
  if (model.apiKey === "demo") {
    return chatDemo(model, messages, options);
  }
  return chatReal(model, messages, options);
}
