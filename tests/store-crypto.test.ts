// tests/store-crypto.test.ts — F-07 加密往返 + F-04 测试连接的 store 层单测
// 真 WebCrypto（PBKDF2 250k + AES-GCM），真 node:http SSE 假服务；不 vi.mock、不放水。
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";
import { useAppStore } from "../src/stores/app";
import type { ModelConfig, HistoryItem, CustomRule } from "../src/types";

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

const REPLY = "pong";
let server: Server;
let baseURL = "";
let hits = 0;
beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    req.on("data", () => {});
    req.on("end", () => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: " + JSON.stringify({ choices: [{ delta: { content: REPLY } }] }) + "\n\n");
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
beforeEach(() => { setActivePinia(createPinia()); mem.clear(); hits = 0; });

function seedSecret(s: ReturnType<typeof useAppStore>) {
  s.models = [{ id: "m-secret", name: "绝密模型", baseURL: "http://secret.internal/v1", apiKey: "sk-SUPERSECRET-12345", modelId: "m", createdAt: 1 }] as ModelConfig[];
  s.history = [{ id: "h-secret", original: "绝密原始提示词XYZ", optimized: "绝密优化结果ABC", ruleId: "smart", modelId: "m-secret", iterations: [], createdAt: 1 }] as HistoryItem[];
  s.customRules = [{ id: "r-secret", name: "绝密规则", desc: "d", group: "我的进化", systemPrompt: "SECRET-SYSTEM-PROMPT", source: "manual", createdAt: 1 }] as CustomRule[];
}

describe("exportEncrypted 加密导出（F-07）", () => {
  it("未解锁抛 Locked", async () => {
    const s = useAppStore();
    await expect(s.exportEncrypted()).rejects.toThrow("Locked");
  });

  it("导出 pwenc 信封且明文零泄露（密钥/历史/规则均不可见）", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    seedSecret(s);
    const text = await s.exportEncrypted();
    const box = JSON.parse(text);
    expect(box.format).toBe("pwenc");
    expect(box.version).toBe(1);
    expect(typeof box.salt).toBe("string");
    expect(box.salt.length).toBeGreaterThan(0);
    expect(box.payload.iv).toBeTruthy();
    expect(box.payload.ct).toBeTruthy();
    // 安全红线：导出的 JSON 明文里不得出现任何敏感串
    expect(text).not.toContain("sk-SUPERSECRET-12345");
    expect(text).not.toContain("绝密原始提示词XYZ");
    expect(text).not.toContain("绝密优化结果ABC");
    expect(text).not.toContain("SECRET-SYSTEM-PROMPT");
    expect(text).not.toContain("secret.internal");
  });
});

describe("importEncrypted 加密导入（F-07）", () => {
  it("未解锁抛 Locked", async () => {
    const s = useAppStore();
    await expect(s.importEncrypted("{}")).rejects.toThrow("Locked");
  });

  it("格式非 pwenc 抛 BadFormat", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    await expect(s.importEncrypted(JSON.stringify({ format: "plain", payload: {} }))).rejects.toThrow("BadFormat");
  });

  it("salt 不匹配抛 SaltMismatch（篡改信封被拒）", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    seedSecret(s);
    const box = JSON.parse(await s.exportEncrypted());
    box.salt = "AAAAAAAAAAAAAAAAAAAAAA=="; // 与当前 _salt 不同
    await expect(s.importEncrypted(JSON.stringify(box))).rejects.toThrow("SaltMismatch");
  });

  it("密文被篡改抛 InvalidPassphrase（GCM 认证失败）", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    seedSecret(s);
    const box = JSON.parse(await s.exportEncrypted());
    box.payload.ct = "bXUtY29ycnVwdGVkLWN0"; // 替换密文
    await expect(s.importEncrypted(JSON.stringify(box))).rejects.toThrow("InvalidPassphrase");
  });

  it("成功导入：清空后恢复模型/历史/规则（按 id 去重计数）", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    seedSecret(s);
    const text = await s.exportEncrypted();
    // 模拟清空当前内存（同保险库、同 key/salt）
    s.models = []; s.history = []; s.customRules = [];
    const result = await s.importEncrypted(text);
    expect(result).toEqual({ models: 1, history: 1, rules: 1 });
    expect(s.models[0].id).toBe("m-secret");
    expect(s.history[0].original).toBe("绝密原始提示词XYZ");
    expect(s.customRules[0].systemPrompt).toBe("SECRET-SYSTEM-PROMPT");
  });

  it("重复导入按 id 去重，返回全 0 且数据不增长", async () => {
    const s = useAppStore();
    await s.createVault("pass-1234");
    seedSecret(s);
    const text = await s.exportEncrypted();
    const result = await s.importEncrypted(text); // 未清空直接再导入
    expect(result).toEqual({ models: 0, history: 0, rules: 0 });
    expect(s.history.length).toBe(1);
    expect(s.models.length).toBe(1);
  });
});

describe("unlockVault 解锁恢复（F-07）", () => {
  it("无保险库抛 NoVault", async () => {
    const s = useAppStore();
    await expect(s.unlockVault("any")).rejects.toThrow("NoVault");
  });

  it("错误口令抛 InvalidPassphrase", async () => {
    const s = useAppStore();
    await s.createVault("correct-pass");
    s.lock();
    await expect(s.unlockVault("wrong-pass")).rejects.toThrow("InvalidPassphrase");
  });

  it("正确口令恢复已持久化数据", async () => {
    const s = useAppStore();
    await s.createVault("correct-pass");
    seedSecret(s);
    await s.persistSafe(); // 写回保险库密文
    s.lock();
    await s.unlockVault("correct-pass");
    expect(s.unlocked).toBe(true);
    expect(s._key).toBeTruthy();
    expect(s.models.some((m) => m.id === "m-secret")).toBe(true);
    expect(s.history.some((h) => h.id === "h-secret")).toBe(true);
    expect(s.customRules.some((r) => r.id === "r-secret")).toBe(true);
    expect(s.activeModelId).toBe("m-secret");
  });
});

describe("testConnection 测试连接（F-04）", () => {
  it("空密钥与 demo 密钥拒绝，且不发请求", async () => {
    const s = useAppStore();
    const base = { id: "m", name: "M", baseURL, modelId: "tc-m", createdAt: 1 } as ModelConfig;
    await expect(s.testConnection({ ...base, apiKey: "" })).rejects.toThrow("请先填写 API 密钥");
    await expect(s.testConnection({ ...base, apiKey: "demo" })).rejects.toThrow("请先填写 API 密钥");
    expect(hits).toBe(0);
  });

  it("真调服务：返回延迟毫秒并命中一次请求", async () => {
    const s = useAppStore();
    const m = { id: "m", name: "M", baseURL, apiKey: "sk-fake", modelId: "tc-m", createdAt: 1 } as ModelConfig;
    const ms = await s.testConnection(m);
    expect(typeof ms).toBe("number");
    expect(ms).toBeGreaterThanOrEqual(0);
    expect(hits).toBe(1);
  });
});
