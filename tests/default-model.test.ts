// tests/default-model.test.ts — 方案A：配置一次模型后默认生效（demoMode 自动关闭）
import { describe, it, expect, beforeEach } from "vitest";
import { setActivePinia, createPinia } from "pinia";
import { useAppStore } from "../src/stores/app";

// node 环境 stub localStorage（store state 用 pw-theme / pw-ui-vault）
const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k)
  },
  configurable: true
});

beforeEach(() => { setActivePinia(createPinia()); mem.clear(); });

describe("方案A：配置一次模型即默认生效", () => {
  it("演示模式下 addModel 保存首个云端模型后应自动退出 demoMode 并设其为默认", async () => {
    const store = useAppStore();
    expect(store.demoMode).toBe(false);
    // 模拟用户处于内置演示（无 AI 模型）状态
    store.demoMode = true;
    expect(store.activeModel?.id).toBe("demo");
    await store.addModel({ name:"DeepSeek", baseURL:"https://api.deepseek.com/v1", apiKey:"sk-x", modelId:"deepseek-chat" });
    expect(store.demoMode).toBe(false);
    expect(store.activeModel?.apiKey).toBe("sk-x");
    expect(store.activeModel?.id).toBe(store.defaultModelId);
    expect(store.activeModel?.id).toBe(store.activeModelId);
  });

  it("非演示模式 addModel 保持既有行为（追加为默认）", async () => {
    const store = useAppStore();
    await store.addModel({ name:"A", baseURL:"https://a/v1", apiKey:"k1", modelId:"m1" });
    const first = store.defaultModelId;
    await store.addModel({ name:"B", baseURL:"https://b/v1", apiKey:"k2", modelId:"m2" });
    expect(store.defaultModelId).toBe(first);
    expect(store.models.length).toBe(2);
  });
});
