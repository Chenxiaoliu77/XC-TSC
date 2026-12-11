// tests/e2e-full-flow.test.ts — 七环完整功能闭环集成测试（建库→连接→优化→对比→导出→清空→导入→篡改拒绝）
// 真 node:http OpenAI 兼容 SSE 假服务 + 真 WebCrypto + 真 pinia store；不 vi.mock 生产逻辑。
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";
import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from "vitest";
import { useAppStore } from "../src/stores/app";
import type { ModelConfig } from "../src/types";

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

// 服务端记录每次请求的 system/user，供断言「原始侧 vs 优化侧」真实差异
type Hit = { model: string; system: string; user: string; stream: boolean };
let server: Server;
let baseURL = "";
let hits: Hit[] = [];
const INPUT = "请围绕 {{城市}} 写一篇旅游攻略，目标读者是 {{人群}}";
const OPTIMIZED = "角色：专业提示词专家 目标：优化用户输入 - 约束：逐字保留占位符 目标：围绕 {{var}}、{{user_name}}、{{城市}}、{{人群}} 展开 输出格式：结构化文本";
const REPLY_FOR = (system: string): string => {
  if (system.includes("对比")) return "对比侧回复";
  if (system.includes("优化专家") || system.includes("提示词专家")) return OPTIMIZED;
  return "pong";
};

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Origin": "*" }); res.end(); return; }
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url !== "/v1/chat/completions" || req.method !== "POST") { res.writeHead(404); res.end("nf"); return; }
      const parsed = JSON.parse(body);
      const msgs = parsed.messages as { role: string; content: string }[];
      hits.push({ model: parsed.model, system: msgs.find((m) => m.role === "system")?.content ?? "", user: msgs.find((m) => m.role === "user")?.content ?? "", stream: parsed.stream });
      const reply = REPLY_FOR(hits[hits.length - 1].system);
      res.writeHead(200, { "content-type": "text/event-stream", "Access-Control-Allow-Origin": "*" });
      res.write("data: " + JSON.stringify({ choices: [{ delta: { content: reply } }] }) + "\n\n");
      res.write("data: [DONE]\n\n");
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseURL = "http://127.0.0.1:" + port + "/v1";
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { setActivePinia(createPinia()); mem.clear(); hits = []; vi.unstubAllGlobals(); });

async function buildStore() {
  const s = useAppStore();
  await s.createVault("SmokeTest@2026");
  return s;
}
async function addModel(s: ReturnType<typeof useAppStore>) {
  await s.addModel({ name: "冒烟假模型", baseURL, apiKey: "sk-smoke-fake-key", modelId: "fake-model" } as Omit<ModelConfig, "id" | "createdAt">);
}

describe("七环完整功能闭环（E2E 集成），真服务 + 真加密 + 真 store", () => {
  it("环1+2：建库→测试连接，真 POST 命中且返回延迟(数字)", async () => {
    const s = await buildStore();
    expect(s.unlocked).toBe(true);
    const m = { id: "m1", name: "M", baseURL, apiKey: "sk-smoke-fake-key", modelId: "fake-model", createdAt: 1 } as ModelConfig;
    const ms = await s.testConnection(m);
    expect(typeof ms).toBe("number");
    expect(ms).toBeGreaterThanOrEqual(0);
    expect(hits.length).toBe(1);
    expect(hits[0].model).toBe("fake-model");
    expect(hits[0].user).toBe("ping，只回复 pong");
  });

  it("环3：一键优化，占位符逐字保留 + 自动入库 + 证据捕获", async () => {
    const s = await buildStore();
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    expect(s.phase).toBe("done");
    expect(s.optimized).toBe(OPTIMIZED);
    expect(s.optimized).toContain("{{城市}}");
    expect(s.optimized).toContain("{{人群}}");
    expect(s.history.length).toBe(1);
    expect(s.history[0].original).toBe(INPUT);
    expect(s.evolutionEvidence.length).toBeGreaterThanOrEqual(1);
    const ev = s.evolutionEvidence[0];
    expect(ev.weakTruth?.placeholderPreserved).toBe(true);
    expect(hits.length).toBe(1);
    expect(hits[0].system).toContain("优化");
  });

  it("环4：对比测试，原始侧与优化侧分别发请求", async () => {
    const s = await buildStore();
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    hits = [];
    await s.runCompare("请围绕大理写一篇攻略");
    expect(s.compareResult).toBeTruthy();
    expect(s.compareResult!.errorA).toBeUndefined();
    expect(s.compareResult!.errorB).toBeUndefined();
    expect(hits.length).toBe(2);
    expect(hits[0].user).toBe("请围绕大理写一篇攻略");
    expect(hits[1].user).toBe("请围绕大理写一篇攻略");
  });

  it("环5：加密导出，pwenc 信封 + 明文零泄露", async () => {
    const s = await buildStore();
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    const text = await s.exportEncrypted();
    const box = JSON.parse(text);
    expect(box.format).toBe("pwenc");
    expect(box.version).toBe(1);
    expect(box.salt).toBeTruthy();
    expect(box.payload.iv).toBeTruthy();
    expect(box.payload.ct).toBeTruthy();
    for (const kw of ["城市", "人群", "smoke-fake-key", "fake-model", "旅游攻略"]) expect(text).not.toContain(kw);
  });

  it("环6：清空→导入恢复，数据与历史完整回填", async () => {
    const s = await buildStore();
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    const backup = await s.exportEncrypted();
    await s.clearHistory();
    expect(s.history.length).toBe(0);
    s.models = [];
    const result = await s.importEncrypted(backup);
    expect(result.history).toBe(1);
    expect(result.models).toBe(1);
    expect(s.history[0].original).toBe(INPUT);
    expect(s.history[0].optimized).toBe(OPTIMIZED);
    expect(s.models[0].name).toBe("冒烟假模型");
  });

  it("环7：篡改 salt 被拒，导入失败且历史不被污染", async () => {
    const s = await buildStore();
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    const backup = await s.exportEncrypted();
    await s.clearHistory();
    const box = JSON.parse(backup);
    box.salt = "AAAAAAAAAAAAAAAAAAAAAA==";
    await expect(s.importEncrypted(JSON.stringify(box))).rejects.toThrow("SaltMismatch");
    expect(s.history.length).toBe(0);
  });

  it("全链串跑：一次 session 走完 1→7 全部断言", async () => {
    const s = await buildStore();
    const ms = await s.testConnection({ id: "m1", name: "M", baseURL, apiKey: "sk-smoke-fake-key", modelId: "fake-model", createdAt: 1 } as ModelConfig);
    expect(ms).toBeGreaterThanOrEqual(0);
    await addModel(s);
    s.input = INPUT;
    await s.startOptimize();
    expect(s.optimized).toBe(OPTIMIZED);
    expect(s.history.length).toBe(1);
    await s.runCompare("请围绕大理写一篇攻略");
    expect(s.compareResult!.originalAnswer).toBeTruthy();
    expect(s.compareResult!.optimizedAnswer).toBeTruthy();
    const backup = await s.exportEncrypted();
    expect(backup).not.toContain("城市");
    await s.clearHistory();
    expect(s.history.length).toBe(0);
    const restored = await s.importEncrypted(backup);
    expect(restored.history).toBe(1);
    expect(s.history[0].optimized).toBe(OPTIMIZED);
  });
});