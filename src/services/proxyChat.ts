// 文心真实代理客户端 — 同源 /api/wenxin（Vite dev proxy 转发到 server/proxy.mjs）
import type { ChatMessage, ChatOptions } from "../types";

const PROXY_URL = (import.meta.env.VITE_WENXIN_PROXY_URL as string) || "/api/wenxin";
const env = import.meta.env as unknown as Record<string, unknown>;

/** 测试环境关闭代理，保持「demo 不发网络」契约；生产/开发默认启用，VITE_WENXIN_PROXY=0 可显式关闭 */
export const proxyEnabled =
  env.MODE !== "test" &&
  env.VITEST !== true &&
  env.VITEST !== "true" &&
  env.VITE_WENXIN_PROXY !== "0";

/**
 * 静默探测代理是否就绪（GET /api/health，不发送任何凭据）。
 * 返回 null 表示无法判断（测试环境 / 网络异常），false 表示代理不可用。
 */
export async function probeProxy(): Promise<boolean | null> {
  if (!proxyEnabled) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(PROXY_URL.replace(/\/api\/wenxin$/, "/api/health"), { signal: ctrl.signal });
    clearTimeout(timer);
    // 404 = 代理在跑但没有 health 端点（旧版本进程），无法判断就绪态 → null，不误报「未启动」
    if (!res.ok) return null;
    const box = (await res.json()) as { ok?: boolean; hasCredential?: boolean };
    return box.ok === true && box.hasCredential === true;
  } catch {
    // 网络层失败（连接被拒/DNS/超时）才是「确实连不上」→ false
    return false;
  }
}

/**
 * 经代理调用文心，流式吐出。
 * 返回 null 表示代理不可用/无凭据/失败，调用方回退内置演示。
 */
export async function chatViaProxy(messages: ChatMessage[], options: ChatOptions): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(PROXY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "glm-4-flash", messages, stream: true }),
      signal: options.signal,
    });
  } catch {
    return null;
  }
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buffer = "";
  let full = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += dec.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";
      for (const frame of frames) {
        const line = frame.split("\n").find((x) => x.startsWith("data:"));
        if (!line) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const j = JSON.parse(data);
          const delta = j.choices?.[0]?.delta?.content || "";
          if (delta) { full += delta; options.onDelta?.(delta); }
        } catch { /* 忽略非 JSON 帧 */ }
      }
    }
  } catch {
    return full.length > 0 ? full : null;
  }
  return full.length > 0 ? full : null;
}
