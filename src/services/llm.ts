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
        Authorization: "Bearer " + model.apiKey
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

// 演示模式（F-04）：不发真实请求，内置模拟输出按规则/迭代类型分段吐出
function demoAnswerFor(messages: ChatMessage[]): string {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const isIterate = system.includes("迭代优化专家");
  if (isIterate) {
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

/** 统一入口：model.apiKey === "demo" 时走演示分支（docs/04 第 1 节 ③④） */
export async function chat(model: ModelConfig, messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
  if (model.apiKey === "demo") {
    return chatDemo(model, messages, options);
  }
  return chatReal(model, messages, options);
}
