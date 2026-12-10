// tests/local-detect.test.ts — detectLocalModel 本地探测全分支补测（llm.ts L123-153，evidence-first）
// 独立文件隔离模块级 _probeCache；全部用 force=true 绕过前序缓存，缓存专项用例自行建状态。
import { describe, it, expect, vi, afterEach } from "vitest";
import { detectLocalModel } from "../src/services/llm";

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response;
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("detectLocalModel 本地探测未覆盖分支", () => {
  it("force=true 绕过缓存强制探测 Ollama 首个模型", async () => {
    const f = vi.fn().mockResolvedValue(jsonResponse({ data: [{ id: "qwen2.5" }] }));
    vi.stubGlobal("fetch", f);
    const r = await detectLocalModel(true);
    expect(r).toEqual({ baseURL: "http://localhost:11434/v1", kind: "ollama", modelId: "qwen2.5" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith("http://localhost:11434/v1/models", expect.objectContaining({ signal: expect.anything() }));
  });

  it("首端口非 2xx 继续探测第二端口，命中 LM Studio（kind=lmstudio）", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(jsonResponse({}, false, 503))
      .mockResolvedValueOnce(jsonResponse({ data: [{ id: "mistral" }] }));
    vi.stubGlobal("fetch", f);
    const r = await detectLocalModel(true);
    expect(r).toEqual({ baseURL: "http://localhost:1234/v1", kind: "lmstudio", modelId: "mistral" });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("命中但响应无 data 时 modelId 兜底 local", async () => {
    const f = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal("fetch", f);
    const r = await detectLocalModel(true);
    expect(r?.modelId).toBe("local");
    expect(r?.kind).toBe("ollama");
  });

  it("两端口 fetch 抛错（不可达）返回 null 并写失败缓存", async () => {
    const f = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", f);
    const r = await detectLocalModel(true);
    expect(r).toBeNull();
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("失败缓存 10s 内短路：第二次非强制探测不再发请求，直接返回 null", async () => {
    const fail = vi.fn().mockRejectedValue(new Error("down"));
    vi.stubGlobal("fetch", fail);
    await detectLocalModel(true); // 建立 value=null 缓存
    const after = vi.fn().mockResolvedValue(jsonResponse({ data: [{ id: "x" }] }));
    vi.stubGlobal("fetch", after);
    const r = await detectLocalModel(false);
    expect(r).toBeNull();
    expect(after).not.toHaveBeenCalled();
  });

  it("命中缓存 30s 后过期：非强制探测重新发请求", async () => {
    const seed = vi.fn().mockResolvedValue(jsonResponse({ data: [{ id: "seed" }] }));
    vi.stubGlobal("fetch", seed);
    await detectLocalModel(true); // 建立 value=hit 缓存
    const realNow = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(realNow + 31_000);
    const f = vi.fn().mockResolvedValue(jsonResponse({ data: [{ id: "qwen3" }] }));
    vi.stubGlobal("fetch", f);
    const r = await detectLocalModel(false);
    expect(f).toHaveBeenCalledTimes(1);
    expect(r?.modelId).toBe("qwen3");
    spy.mockRestore();
  });
});
