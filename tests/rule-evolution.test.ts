// tests/rule-evolution.test.ts — F-11 规则进化：真实假服务驱动，验证提炼纪律 + 占位符强制附加
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";

import { useAppStore } from "../src/stores/app";
import { OPTIMIZE_RULES, BUILTIN_TEMPLATES } from "../src/constants/templates";
import { findRule, buildOptimizeMessages } from "../src/services/optimizer";

// OpenAI 兼容假服务：真实网络回环，不 mock llm 模块（避免 vi.mock 工厂体的解析脆弱）
const EVOLVED_TEXT = "你是一位工单优化专家。请按 # 角色 / ## 目标 / ## 结构 / ## 输出格式 改写工单提示词。";
let server: Server;
let baseURL = "";
let hits = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      // chat() 默认 stream:true，必须回 SSE 帧才解析得到 delta.content
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: " + JSON.stringify({ choices: [{ delta: { content: EVOLVED_TEXT } }] }) + "\n\n");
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

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

beforeEach(() => { setActivePinia(createPinia()); mem.clear(); hits = 0; });

describe("F-11 离线权威框架沉淀", () => {
  it("内置规则含 5 条新增框架，模板含 4 条新增模板", () => {
    const ids = OPTIMIZE_RULES.map((r) => r.id);
    for (const id of ["costar", "crispe", "risen", "rtf", "fewshot"]) expect(ids).toContain(id);
    const tplIds = BUILTIN_TEMPLATES.map((t) => t.id);
    for (const id of ["costar-email", "fewshot-classifier", "risen-plan", "crispe-brainstorm"]) expect(tplIds).toContain(id);
  });

  it("所有新规则都带占位符纪律，systemPrompt 非空", () => {
    for (const id of ["costar", "crispe", "risen", "rtf", "fewshot"]) {
      const r = OPTIMIZE_RULES.find((x) => x.id === id)!;
      expect(r.systemPrompt.length).toBeGreaterThan(60);
      expect(r.systemPrompt).toContain("占位符");
    }
  });
});

describe("F-11 自定义规则优先", () => {
  const custom = {
    id: "my-rule", name: "我的规则", desc: "测试", group: "我的进化",
    systemPrompt: "CUSTOM-SYSTEM", source: "manual" as const, createdAt: 1,
  };

  it("findRule 自定义优先于内置，未知回退首条", () => {
    expect(findRule("my-rule", [custom]).systemPrompt).toBe("CUSTOM-SYSTEM");
    expect(findRule("smart", [custom]).id).toBe("smart");
    expect(findRule("not-exist", [custom]).id).toBe(OPTIMIZE_RULES[0].id);
  });

  it("buildOptimizeMessages 用自定义 system", () => {
    const msgs = buildOptimizeMessages("my-rule", "写 {{x}}", [custom]);
    expect(msgs[0].content).toBe("CUSTOM-SYSTEM");
    expect(msgs[1].content).toContain("{{x}}");
  });
});

describe("F-11 store 规则管理与真实进化", () => {
  it("saveCustomRule 新增设为当前，deleteCustomRule 回退内置首条", async () => {
    const store = useAppStore();
    await store.saveCustomRule({ name: "规则A", group: "我的进化", desc: "d", systemPrompt: "SYS-A", source: "manual" });
    expect(store.customRules.length).toBe(1);
    expect(store.ruleId).toBe(store.customRules[0].id);
    expect(store.ruleName).toBe("规则A");
    await store.deleteCustomRule(store.customRules[0].id);
    expect(store.customRules.length).toBe(0);
    expect(store.ruleId).toBe(OPTIMIZE_RULES[0].id);
  });

  it("evolveRule 真调模型并在本地强制附加占位符纪律", async () => {
    const store = useAppStore();
    await store.addModel({ name: "M", baseURL, apiKey: "sk-fake", modelId: "evo-m" });
    store.input = "帮我写 {{city}} 的攻略";
    const rule = await store.evolveRule({ name: "进化A", source: "sample", samples: [store.input] });
    expect(hits).toBe(1);
    expect(rule.source).toBe("evolved");
    expect(rule.systemPrompt).toContain("工单优化专家");
    expect(rule.systemPrompt).toContain("占位符纪律（最高优先级）");
    expect(rule.systemPrompt).toContain("必须逐字保留");
    expect(store.ruleId).toBe(rule.id);
  });

  it("evolveRule 演示态拒绝，不发请求", async () => {
    const store = useAppStore();
    store.demoMode = true;
    await expect(store.evolveRule({ name: "X", source: "sample", samples: ["a"] })).rejects.toThrow("配置一个 AI 模型");
    expect(hits).toBe(0);
  });
});
