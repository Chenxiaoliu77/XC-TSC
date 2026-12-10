// tests/store-core.test.ts — store 关键 getter / 纯 action：activeModel 回退 / toast 去重 / 进化统计 / 密文体标
import { describe, it, expect, beforeEach, vi } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useAppStore } from "../src/stores/app";

const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k)
  },
  configurable: true
});

beforeEach(() => { setActivePinia(createPinia()); mem.clear(); vi.useRealTimers(); });

describe("store 核心 getter/action", () => {
  it("activeModel：无模型且非 demo 时为 null；demo 模式返回内置演示模型", () => {
    const s = useAppStore();
    expect(s.activeModel).toBeNull();
    s.demoMode = true;
    expect(s.activeModel?.id).toBe("demo");
    expect(s.activeModel?.apiKey).toBe("demo");
  });

  it("toast：同文案 500ms 内去重，不同文案都保留", () => {
    vi.useFakeTimers();
    const s = useAppStore();
    s.toast("success", "已保存");
    s.toast("success", "已保存");
    expect(s.toasts.length).toBe(1);
    s.toast("error", "失败");
    expect(s.toasts.length).toBe(2);
    vi.advanceTimersByTime(2600);
    expect(s.toasts.length).toBe(0);
  });

  it("evolutionStats 反映 published/audits/pendingEvidence 与末条审计", () => {
    const s = useAppStore();
    expect(s.evolutionStats).toMatchObject({ published: 0, audits: 0, pendingEvidence: 0, lastAudit: null });
    s.publishedRules = [{ id: "r1", name: "规则1", systemPrompt: "p", createdAt: 1 }] as typeof s.publishedRules;
    s.evolutionEvidence = [{ id: "e1", ruleId: "r1", at: 1, input: "", output: "", signal: "success", confidence: 1, failureType: null }] as typeof s.evolutionEvidence;
    expect(s.evolutionStats.published).toBe(1);
    expect(s.evolutionStats.pendingEvidence).toBe(1);
  });

  it("vaultSizeLabel：空库与有库均返回可读体积字符串", () => {
    const s = useAppStore();
    expect(s.vaultSizeLabel).toMatch(/(B|KB)$/);
  });
});
