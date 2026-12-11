// LLM 请求执行 — docs/04 第 1/3 节（OpenAI 兼容 /chat/completions + SSE 流式 + 错误分级）
import type { ChatMessage, ChatOptions, ModelConfig } from "../types";
import { demoAnswerFor } from "../constants/demoAnswers";
import { chatViaProxy, proxyEnabled } from "./proxyChat";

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
async function chatDemo(_model: ModelConfig, messages: ChatMessage[], options: ChatOptions): Promise<string> {
  const answer = demoAnswerFor(messages);
  // 模拟流式：按字符段吐出
  const step = 48; // P3-2：演示输出提速，段长翻倍
  for (let i = 0; i < answer.length; i += step) {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    await new Promise((r) => setTimeout(r, 12)); // P3-2：30ms→12ms，流式观感不变、等待大幅缩短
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
// P3-2：探测结果短时缓存——命中 30s、失败 10s，避免每次 optimize 重复 800ms×2 阻塞
let _probeCache: { at: number; value: LocalModelInfo | null } | null = null;
export async function detectLocalModel(force = false): Promise<LocalModelInfo | null> {
  const now = Date.now();
  if (!force && _probeCache && now - _probeCache.at < (_probeCache.value ? 30_000 : 10_000)) {
    return _probeCache.value;
  }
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
      const hit: LocalModelInfo = {
        baseURL: target.baseURL,
        kind: target.kind,
        modelId: j.data?.[0]?.id ?? "local"
      };
      _probeCache = { at: Date.now(), value: hit };
      return hit;
    } catch {
      // 不可达继续探测下一个
    } finally {
      clearTimeout(timer);
    }
  }
  _probeCache = { at: Date.now(), value: null };
  return null;
}

/**
 * 统一入口：model.apiKey === "demo" 时走「文心真实代理优先 + 内置演示回退」（用户解禁 NFR-1 后变更）。
 * 代理未启用（测试环境/VITE_WENXIN_PROXY=0）或未配置凭据时自动回退内置演示。
 */
export async function chat(model: ModelConfig, messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
  if (model.apiKey === "demo") {
    if (proxyEnabled && !options.signal?.aborted) {
      const real = await chatViaProxy(messages, options);
      if (real !== null) return real;
    }
    return chatDemo(model, messages, options);
  }
  return chatReal(model, messages, options);
}
