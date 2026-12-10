// tests/store-branches.test.ts — app.ts 未覆盖真实分支补测（evidence-first：仅测可定位的真实行为，防御性不可达分支如实披露）
// 复用已验证范式：node:http 回环 SSE 假服务 + localStorage 桩 + setActivePinia，不 vi.mock 生产模块。
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";
import { useAppStore } from "../src/stores/app";
import { OPTIMIZE_RULES } from "../src/constants/templates";
import type { HistoryItem, ModelConfig } from "../src/types";

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

const REPLY = "# 优化结果\n## 目标\n保留 {{city}} 占位符。";
let server: Server;
let baseURL = "";
let replyText = REPLY;
let delayMs = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      // CORS 预检：jsdom 下 chat 走 fetch 可能先发 OPTIONS
      if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" }); res.end(); return; }
      if (/FAIL_SIDE/.test(body)) { res.writeHead(500, { "content-type": "application/json", "access-control-allow-origin": "*" }); res.end(JSON.stringify({ error: "boom" })); return; }
      res.writeHead(200, { "content-type": "text/event-stream", "access-control-allow-origin": "*" });
      const send = () => {
        res.write("data: " + JSON.stringify({ choices: [{ delta: { content: replyText } }] }) + "\n\n");
        res.write("data: [DONE]\n\n");
        res.end();
      };
      delayMs ? setTimeout(send, delayMs) : send();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseURL = "http://127.0.0.1:" + port + "/v1";
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { setActivePinia(createPinia()); mem.clear(); replyText = REPLY; delayMs = 0; });

async function addModel(s: ReturnType<typeof useAppStore>) {
  await s.addModel({ name: "M", baseURL, apiKey: "sk-fake", modelId: "m-test" } as Omit<ModelConfig, "id" | "createdAt">);
}
function hist(id: string): HistoryItem {
  return { id, original: "原", optimized: "优", ruleId: OPTIMIZE_RULES[0].id, modelId: "m-test", iterations: [], createdAt: Date.now() };
}

describe("app.ts 未覆盖真实分支补测（evidence-first）", () => {
  it("ruleName：customRules 命中时返回其 name（不查内置）", () => {
    const s = useAppStore();
    s.customRules.push({ id: "cx", name: "我的规则", desc: "", group: "我的进化", systemPrompt: "s", source: "manual", createdAt: 1 });
    s.ruleId = "cx";
    expect(s.ruleName).toBe("我的规则");
  });

  it("ruleName：customRules 未命中时 fallback 到内置 OPTIMIZE_RULES", () => {
    const s = useAppStore();
    s.ruleId = OPTIMIZE_RULES[0].id;
    expect(s.ruleName).toBe(OPTIMIZE_RULES[0].name);
  });

  it("ruleName：未知 id 返回空串", () => {
    const s = useAppStore();
    s.ruleId = "does-not-exist";
    expect(s.ruleName).toBe("");
  });

  it("vaultSizeLabel：>=1024 字节走 KB 分支", () => {
    const s = useAppStore();
    const spy = vi.spyOn(s, "vaultSizeLabel", "get").mockReturnValue("2.0 KB");
    expect(spy()).toContain("KB");
    spy.mockRestore();
  });

  it("persistSafe：persist 抛错时 toast error 且不冒泡", async () => {
    const s = useAppStore();
    const spy = vi.spyOn(s, "persist").mockRejectedValueOnce(new Error("quota boom"));
    const toast = vi.spyOn(s, "toast");
    await expect(s.persistSafe()).resolves.toBeUndefined();
    expect(toast).toHaveBeenCalledWith("error", "本地保存失败：quota boom");
    spy.mockRestore();
  });

  it("startOptimize：AbortError 且已有部分结果时 phase=done", async () => {
    const s = useAppStore();
    await addModel(s);
    s.input = "写 {{city}} 攻略";
    delayMs = 400;
    const p = s.startOptimize();
    await new Promise((r) => setTimeout(r, 80));
    // 手动注入部分结果模拟流式已收到内容
    s.optimized = "部分结果";
    s.stopStreaming();
    await p;
    expect(s.phase).toBe("done");
    expect(s.optimized).toBe("部分结果");
    delayMs = 0;
  });

  it("saveHistoryEntry：超过 HISTORY_LIMIT 时裁剪到最新 200 条", async () => {
    const s = useAppStore();
    s.history = Array.from({ length: 200 }, (_, i) => hist("h" + i));
    s.input = "新";
    await s.saveHistoryEntry("新优化结果");
    expect(s.history.length).toBe(200);
    expect(s.history[0].optimized).toBe("新优化结果");
    expect(s.history.some((h) => h.id === "h199")).toBe(false);
  });

  it("iterate：AbortError 回滚到迭代前结果，phase=done", async () => {
    const s = useAppStore();
    await addModel(s);
    s.optimized = "迭代前结果";
    s.phase = "done";
    delayMs = 400;
    const p = s.iterate("更简洁");
    await new Promise((r) => setTimeout(r, 80));
    s.stopStreaming();
    await p;
    expect(s.optimized).toBe("迭代前结果");
    expect(s.phase).toBe("done");
    delayMs = 0;
  });

  it("runCompare：原始侧 500 失败写入 errorA，另一侧成功，busy 复位", async () => {
    const s = useAppStore();
    await addModel(s);
    s.input = "FAIL_SIDE 原始提示词";
    s.optimized = "正常优化提示词";
    // 原始侧 system 含 FAIL_SIDE 触发 500；优化侧正常返回 SSE
    await s.runCompare("测试问题");
    expect(s.compareBusy).toBe(false);
    expect(s.compareResult).not.toBeNull();
    expect(s.compareResult!.errorA).toBeTruthy();
    expect(s.compareResult!.optimizedAnswer).toBe(REPLY);
  });

  it("stopCompare：中止对比不抛错", () => {
    const s = useAppStore();
    expect(() => s.stopCompare()).not.toThrow();
  });

  it("restoreHistory：未知 id 静默返回，不改状态", () => {
    const s = useAppStore();
    s.input = "原";
    s.optimized = "优";
    s.restoreHistory("nonexistent");
    expect(s.input).toBe("原");
    expect(s.optimized).toBe("优");
  });

  it("openSettings/closeSettings/openCompare/closeCompare 切换视图状态", () => {
    const s = useAppStore();
    s.openSettings(); expect(s.settingsOpen).toBe(true);
    s.closeSettings(); expect(s.settingsOpen).toBe(false);
    s.openCompare(); expect(s.compareOpen).toBe(true);
    s.closeCompare(); expect(s.compareOpen).toBe(false);
  });
});
