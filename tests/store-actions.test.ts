// tests/store-actions.test.ts — store 编排层关键 action 单测（F-01/F-02/F-03/F-04/F-06/F-12）
// 用真实 node:http 回环假服务驱动 chat，不 vi.mock（沿袭 rule-evolution.test.ts 已验证范式）
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";
import { useAppStore } from "../src/stores/app";
import { EVOLUTION_THRESHOLD, MIN_CONFIDENCE } from "../src/services/evolution";
import { OPTIMIZE_RULES } from "../src/constants/templates";
import type { EvolutionEvidence, HistoryItem, ModelConfig } from "../src/types";

// jsdom 下 storage 服务只需 getItem/setItem/removeItem
const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

const REPLY = "# 优化结果\n## 目标\n逐字保留 {{city}} 占位符，采用角色→目标→结构→输出格式，避免引导语。";
let server: Server;
let baseURL = "";
let hits = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    let reqBody = "";
    req.on("data", (c) => (reqBody += c));
    req.on("end", () => {
      let slow = false;
      try { slow = JSON.parse(reqBody).model === "slow-model"; } catch {}
      const respond = () => {
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write("data: " + JSON.stringify({ choices: [{ delta: { content: REPLY } }] }) + "\n\n");
        res.write("data: [DONE]\n\n");
        res.end();
      };
      if (slow) setTimeout(respond, 600); else respond();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseURL = "http://127.0.0.1:" + port + "/v1";
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { setActivePinia(createPinia()); mem.clear(); hits = 0; });

async function addFakeModel(store: ReturnType<typeof useAppStore>) {
  await store.addModel({ name: "测试模型", baseURL, apiKey: "sk-fake", modelId: "m-test" } as Omit<ModelConfig, "id" | "createdAt">);
}

function ev(ruleId: string, i: number, good: boolean): EvolutionEvidence {
  return {
    id: "ev-" + ruleId + "-" + i,
    createdAt: Date.now(),
    ruleId,
    sample: "写 {{city}} 的攻略 " + i,
    optimized: good
      ? "# 角色\n## 目标\n逐字保留 {{city}}，结构化输出第 " + i + " 条。"
      : "好的这是简短内容",
    modelId: "m-test",
    outcome: "unknown",
    source: "optimize",
    weakTruth: { placeholderPreserved: good, noLeadingGuide: good, noCodeFence: good, source: "local-checks" },
  };
}

function fillEvidence(store: ReturnType<typeof useAppStore>, ruleId: string, n: number, good: boolean) {
  store.evolutionEvidence = Array.from({ length: n }, (_, i) => ev(ruleId, i, good));
}

describe("模型管理（F-04）", () => {
  it("addModel 在演示态保存首个真实模型后退出演示并设为默认/当前", async () => {
    const s = useAppStore();
    s.demoMode = true;
    await addFakeModel(s);
    expect(s.demoMode).toBe(false);
    expect(s.models.length).toBe(1);
    expect(s.defaultModelId).toBe(s.models[0].id);
    expect(s.activeModelId).toBe(s.models[0].id);
    expect(s.activeModel?.id).toBe(s.models[0].id);
  });

  it("removeModel 与 setDefaultModel 维护默认/当前回退", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    await s.addModel({ name: "第二个", baseURL, apiKey: "sk-2", modelId: "m2" });
    const [a, b] = s.models;
    await s.setDefaultModel(b.id);
    expect(s.activeModelId).toBe(b.id);
    await s.removeModel(b.id);
    expect(s.defaultModelId).toBe(a.id);
    expect(s.activeModelId).toBe(a.id);
  });
});

describe("startOptimize 优化主链（F-01/F-10/F-12）", () => {
  it("空输入：toast 错误且不发请求", async () => {
    const s = useAppStore();
    const spy = vi.spyOn(s, "toast");
    await s.startOptimize();
    expect(spy).toHaveBeenCalledWith("error", "请先输入提示词");
    expect(hits).toBe(0);
  });

  it("成功优化：流式结果落库 + 历史 +1 + 捕获不可变证据 + 完成 toast", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    s.input = "帮我写 {{city}} 的攻略";
    const spy = vi.spyOn(s, "toast");
    await s.startOptimize();
    expect(hits).toBe(1);
    expect(s.phase).toBe("done");
    expect(s.optimized).toContain("逐字保留 {{city}}");
    expect(s.history.length).toBe(1);
    expect(s.history[0].original).toBe(s.input);
    expect(s.evolutionEvidence.length).toBe(1);
    expect(s.evolutionEvidence[0].weakTruth.placeholderPreserved).toBe(true);
    expect(spy).toHaveBeenCalledWith("success", "优化完成");
  });

  it("stopStreaming 触发 AbortError 时不落历史、phase 非 error", async () => {
    const s = useAppStore();
    await s.addModel({ name: "慢模型", baseURL, apiKey: "sk-slow", modelId: "slow-model" });
    s.input = "中止测试";
    const p = s.startOptimize(); // 同步创建 abortCtrl 并进入 await chat
    await new Promise((res) => setTimeout(res, 50)); // 让 fetch 到达服务端（响应延迟 600ms）
    s.stopStreaming();          // 真正的流式中途中断
    await p;
    expect(s.history.length).toBe(0);
    expect(s.phase).not.toBe("error");
    expect(hits).toBe(1);
  });
});

describe("iterate 多轮迭代（F-02）", () => {
  it("无优化结果 / 空需求 / 无模型分别 toast 错误，不发请求", async () => {
    const s = useAppStore();
    const spy = vi.spyOn(s, "toast");
    await s.iterate("再简洁");
    expect(spy).toHaveBeenCalledWith("error", "还没有可迭代的结果");
    s.optimized = "已有结果";
    await s.iterate("   ");
    expect(spy).toHaveBeenCalledWith("error", "请输入迭代需求");
    await s.iterate("再简洁");
    expect(spy).toHaveBeenCalledWith("error", "请先在设置中配置模型，或使用默认的「智谱 GLM（免费主力）」");
    expect(hits).toBe(0);
  });

  it("成功迭代：追加轮次 + 更新结果与历史同步", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    s.optimized = "旧结果";
    s.input = "原始输入";
    s.currentHistoryId = "h-1";
    s.history = [{ id: "h-1", original: "原始输入", optimized: "旧结果", ruleId: s.ruleId, modelId: s.models[0].id, iterations: [], createdAt: 1 } as HistoryItem];
    const spy = vi.spyOn(s, "toast");
    await s.iterate("再结构化一点");
    expect(hits).toBe(1);
    expect(s.phase).toBe("done");
    expect(s.iterations.length).toBe(1);
    expect(s.iterations[0].requirement).toBe("再结构化一点");
    expect(s.optimized).toContain("逐字保留 {{city}}");
    expect(s.history[0].optimized).toBe(s.optimized);
    expect(s.history[0].iterations.length).toBe(1);
    expect(spy).toHaveBeenCalledWith("success", "第 1 轮迭代完成");
  });
});

describe("runCompare 对比测试（F-03）", () => {
  it("空问题 / 未优化 / 无模型分别 toast 错误", async () => {
    const s = useAppStore();
    const spy = vi.spyOn(s, "toast");
    await s.runCompare("   ");
    expect(spy).toHaveBeenCalledWith("error", "请输入测试问题");
    await s.runCompare("测试问题");
    expect(spy).toHaveBeenCalledWith("error", "需要先完成一次优化才能对比");
    s.input = "原始";
    s.optimized = "优化";
    await s.runCompare("测试问题");
    expect(spy).toHaveBeenCalledWith("error", "请先在设置中配置模型，或使用默认的「智谱 GLM（免费主力）」");
    expect(hits).toBe(0);
  });

  it("成功对比：双栏均有回答，busy 复位", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    s.input = "原始";
    s.optimized = "优化";
    await s.runCompare("这个问题怎么优化");
    expect(hits).toBe(2);
    expect(s.compareBusy).toBe(false);
    expect(s.compareAbort).toBeNull();
    expect(s.compareResult?.originalAnswer).toContain("逐字保留");
    expect(s.compareResult?.optimizedAnswer).toContain("逐字保留");
  });
});

describe("历史操作（F-06）", () => {
  function seed(s: ReturnType<typeof useAppStore>) {
    s.history = [
      { id: "h1", original: "O1", optimized: "P1", ruleId: "r1", modelId: "m1", iterations: [], createdAt: 1 },
      { id: "h2", original: "O2", optimized: "P2", ruleId: "r2", modelId: "m1", iterations: [], createdAt: 2 },
    ] as HistoryItem[];
  }
  it("restoreHistory 恢复内容并跳回优化页", async () => {
    const s = useAppStore();
    seed(s);
    s.tab = "history";
    await s.restoreHistory("h2");
    expect(s.input).toBe("O2");
    expect(s.optimized).toBe("P2");
    expect(s.ruleId).toBe("r2");
    expect(s.tab).toBe("optimize");
    expect(s.phase).toBe("done");
  });
  it("deleteHistory 与 clearHistory 更新列表", async () => {
    const s = useAppStore();
    seed(s);
    await s.deleteHistory("h1");
    expect(s.history.map((h) => h.id)).toEqual(["h2"]);
    await s.clearHistory();
    expect(s.history.length).toBe(0);
  });
});

describe("自动进化闭环 evolveRuleAutomatically（F-12）", () => {
  it("未达阈值：不发布、无审计、证据不变", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    fillEvidence(s, OPTIMIZE_RULES[0].id, EVOLUTION_THRESHOLD - 1, true);
    const before = s.evolutionEvidence.length;
    const r = await s.evolveRuleAutomatically(OPTIMIZE_RULES[0].id);
    expect(r).toBeNull();
    expect(s.evolutionEvidence.length).toBe(before);
    expect(s.evolutionAudit.length).toBe(0);
  });

  it("演示态达阈值也不调模型、不发布", async () => {
    const s = useAppStore();
    s.demoMode = true;
    const rid = OPTIMIZE_RULES[0].id;
    fillEvidence(s, rid, EVOLUTION_THRESHOLD, true);
    const r = await s.evolveRuleAutomatically(rid);
    expect(r).toBeNull();
    expect(s.publishedRules.length).toBe(0);
  });

  it("并发去重：autoEvolving 为同规则时直接返回 null", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    const rid = OPTIMIZE_RULES[0].id;
    fillEvidence(s, rid, EVOLUTION_THRESHOLD, true);
    s.autoEvolving = rid;
    const r = await s.evolveRuleAutomatically(rid);
    expect(r).toBeNull();
    expect(s.evolutionEvidence.length).toBe(EVOLUTION_THRESHOLD);
  });

  it("低置信/失败信号：写 rollback 审计，不消费证据", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    const rid = OPTIMIZE_RULES[0].id;
    fillEvidence(s, rid, EVOLUTION_THRESHOLD, false);
    const r = await s.evolveRuleAutomatically(rid);
    expect(r).toBeNull();
    expect(s.evolutionAudit.length).toBe(1);
    expect(s.evolutionAudit[0].action).toBe("rollback");
    expect(s.evolutionAudit[0].signal.confidence).toBeLessThan(MIN_CONFIDENCE);
    expect(s.evolutionEvidence.length).toBe(EVOLUTION_THRESHOLD);
  });

  it("高质量达阈值：canary 发布 + 审计 + 证据清空 + 占位符纪律保留", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    const rid = OPTIMIZE_RULES[0].id;
    fillEvidence(s, rid, EVOLUTION_THRESHOLD, true);
    const r = await s.evolveRuleAutomatically(rid);
    expect(r).not.toBeNull();
    expect(r!.id).toBe(rid); // 入口稳定
    expect(r!.source).toBe("evolved");
    expect(r!.systemPrompt).toContain("自动进化经验");
    expect(r!.systemPrompt).toContain("占位符纪律");
    expect(s.publishedRules.length).toBe(1);
    expect(s.evolutionEvidence.length).toBe(0); // 证据已消费
    expect(s.evolutionAudit.length).toBe(1);
    expect(s.evolutionAudit[0].action).toBe("canary");
    expect(s.evolutionRetries[rid]).toBe(0);
  });
});

describe("保险库与访客模式（F-07）", () => {
  it("createVault 真派生 key 并写 Envelope，设解锁态", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    expect(s.vaultExists).toBe(true);
    expect(s.unlocked).toBe(true);
    expect(s.demoMode).toBe(false);
    expect(s._key).toBeTruthy();
    expect(s._salt).toBeTruthy();
    expect(typeof s._salt).toBe("string");
  });

  it("lock 清空内存敏感态并 toast", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    s.models = [{ id: "m1" }] as ModelConfig[];
    s.history = [{ id: "h1" }] as HistoryItem[];
    const spy = vi.spyOn(s, "toast");
    s.lock();
    expect(s.unlocked).toBe(false);
    expect(s._key).toBeNull();
    expect(s.models.length).toBe(0);
    expect(s.history.length).toBe(0);
    expect(spy).toHaveBeenCalledWith("info", "已锁定");
  });

  it("enterGuest / exitGuest 切换演示态并清理数据", () => {
    const s = useAppStore();
    s.optimized = "some";
    s.history = [{ id: "h1" }] as HistoryItem[];
    s.enterGuest();
    expect(s.guestMode).toBe(true);
    expect(s.demoMode).toBe(true);
    s.exitGuest();
    expect(s.guestMode).toBe(false);
    expect(s.demoMode).toBe(false);
    expect(s.optimized).toBe("");
    expect(s.history.length).toBe(0);
  });

  it("setTheme 写 data-theme 属性并持久化偏好", () => {
    const s = useAppStore();
    s.setTheme("classic-dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("classic-dark");
    expect(localStorage.getItem("pw-theme")).toBe("classic-dark");
    s.setTheme("default");
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("resetVault 抹除保险库并清空全部内存态", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    s.customRules = [{}] as never[];
    await s.resetVault();
    expect(s.vaultExists).toBe(false);
    expect(s.unlocked).toBe(false);
    expect(s._key).toBeNull();
    expect(s.customRules.length).toBe(0);
  });

  it("toast 同文案 500ms 内去重", () => {
    const s = useAppStore();
    s.toast("info", "重复提示");
    s.toast("info", "重复提示");
    expect(s.toasts.filter((t) => t.text === "重复提示").length).toBe(1);
  });
});

describe("getters（F-12/通用）", () => {
  it("activeModel 默认模型/当前模型回退", async () => {
    const s = useAppStore();
    expect(s.activeModel).toBeNull();
    await addFakeModel(s);
    expect(s.activeModel?.id).toBe(s.models[0].id);
  });
  it("evolutionStats / vaultSizeLabel 有确定返回", async () => {
    const s = useAppStore();
    expect(s.evolutionStats).toBeTruthy();
    expect(typeof s.vaultSizeLabel).toBe("string");
    await addFakeModel(s);
    expect(s.vaultSizeLabel).toMatch(/B|KB|MB/);
  });
});

