// tests/llm.test.ts — LLM 服务层：SSE 解析 / 错误分级 / demo 分支 / 探测缓存
import { describe, it, expect, vi, afterEach } from "vitest";
import { chat, detectLocalModel, LlmError } from "../src/services/llm";
import type { ChatMessage, ModelConfig } from "../src/types";

const model = (baseURL: string, apiKey = "sk-test"): ModelConfig => ({
  id: "m1", name: "Test", baseURL, apiKey, modelId: "gpt-test", createdAt: 0
});
const msgs: ChatMessage[] = [{ role: "user", content: "hello {{x}}" }];

function sseResponse(chunks: string[]): Response {
  const frames = chunks.map((c) =>
    "data: " + JSON.stringify({ choices: [{ delta: { content: c } }] }) + "\n\n"
  ).join("") + "data: [DONE]\n\n";
  const bytes = new TextEncoder().encode(frames);
  let first = true;
  return {
    ok: true, status: 200,
    body: { getReader: () => ({
      read: async () => {
        if (first) { first = false; return { done: false, value: bytes }; }
        return { done: true, value: undefined };
      }
    }) }
  } as unknown as Response;
}
function errorResponse(status: number): Response {
  return { ok: false, status, text: async () => "backend error" } as unknown as Response;
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("chat — SSE 与错误分级", () => {
  it("SSE 逐 delta 回调并返回全文", async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(["He", "llo"]));
    vi.stubGlobal("fetch", fetchMock);
    const deltas: string[] = [];
    const out = await chat(model("https://api.example.com/v1"), msgs, { onDelta: (d) => deltas.push(d) });
    expect(out).toBe("Hello");
    expect(deltas).toEqual(["He", "llo"]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.example.com/v1/chat/completions",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("401/403→auth，429→rate，5xx→param", async () => {
    const cases = [[401, "auth"], [403, "auth"], [429, "rate"], [500, "param"]] as const;
    for (const [status, kind] of cases) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errorResponse(status)));
      await expect(chat(model("https://x/v1"), msgs)).rejects.toMatchObject({ kind });
    }
  });

  it("网络不可达→network，且保留 LlmError 类型", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("ECONNREFUSED")));
    const err = await chat(model("https://x/v1"), msgs).catch((e) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect(err.kind).toBe("network");
  });

  it("demo 分支不发出网络请求，分段输出完整", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const deltas: string[] = [];
    const out = await chat(model("https://x/v1", "demo"), msgs, { onDelta: (d) => deltas.push(d) });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(out.length).toBeGreaterThan(0);
    expect(deltas.join("")).toBe(out);
  });
});

describe("detectLocalModel — 探测与缓存", () => {
  it("命中首个可用服务并缓存，第二次不再发请求", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, json: async () => ({ data: [{ id: "qwen2.5:7b" }] })
    });
    vi.stubGlobal("fetch", fetchMock);
    const r1 = await detectLocalModel(true);
    expect(r1?.kind).toBe("ollama");
    expect(r1?.modelId).toBe("qwen2.5:7b");
    const n = fetchMock.mock.calls.length;
    const r2 = await detectLocalModel();
    expect(r2?.modelId).toBe("qwen2.5:7b");
    expect(fetchMock.mock.calls.length).toBe(n);
  });

  it("两端口均不可达时返回 null", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const r = await detectLocalModel(true);
    expect(r).toBeNull();
  });
  it("响应无正文流→network 错误（L64）", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, body: null } as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);
    await expect(chat(model("https://api.example.com/v1"), msgs)).rejects.toMatchObject({ kind: "network", message: "响应无正文流" });
  });
  it("demo 中断流式抛出 AbortError（L102）", async () => {
    const ctrl = new AbortController();
    const p = chat(model("https://api.example.com/v1", "demo"), msgs, { signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });

});
