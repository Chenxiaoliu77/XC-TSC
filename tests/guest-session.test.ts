// 访客态临时会话（sessionStorage）— 刷新不丢、关标签即清、加密态隔离
import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { clearGuestSession, GUEST_SESSION_KEY, restoreGuestSession, saveGuestSession } from "../src/services/guestSession";
import { useAppStore } from "../src/stores/app";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setActivePinia(createPinia());
});

describe("guestSession 服务", () => {
  it("写入后可读回，字段完整", () => {
    saveGuestSession({
      guestMode: true,
      input: "写一个排序算法",
      optimized: "优化结果",
      ruleId: "general-optimize",
      iterations: [{ requirement: "再简洁", result: "更简洁的结果" }],
      history: [{ id: "h1", original: "a", optimized: "b", ruleId: "general-optimize", modelId: "demo", iterations: [], createdAt: 1 }],
    });
    const s = restoreGuestSession();
    expect(s).not.toBeNull();
    expect(s!.guestMode).toBe(true);
    expect(s!.input).toBe("写一个排序算法");
    expect(s!.optimized).toBe("优化结果");
    expect(s!.history).toHaveLength(1);
    expect(s!.iterations).toHaveLength(1);
    expect(s!.savedAt).toBeGreaterThan(0);
  });

  it("未写入时返回 null", () => {
    expect(restoreGuestSession()).toBeNull();
  });

  it("结构损坏（非数组）返回 null 不抛", () => {
    sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify({ guestMode: true, history: "bad", iterations: [] }));
    expect(restoreGuestSession()).toBeNull();
  });

  it("非法 JSON 返回 null 不抛", () => {
    sessionStorage.setItem(GUEST_SESSION_KEY, "{{{not json");
    expect(restoreGuestSession()).toBeNull();
  });

  it("clearGuestSession 清空", () => {
    saveGuestSession({ guestMode: true, input: "x", optimized: "", ruleId: "", iterations: [], history: [] });
    clearGuestSession();
    expect(restoreGuestSession()).toBeNull();
  });

  it("访客草稿不写 localStorage（隐私纪律）", () => {
    saveGuestSession({ guestMode: true, input: "密钥不该落盘", optimized: "", ruleId: "", iterations: [], history: [] });
    expect(localStorage.length).toBe(0);
  });
});

describe("store 访客态同步与恢复", () => {
  it("enterGuest 后 syncGuestDraft 写入会话草稿", () => {
    const store = useAppStore();
    store.enterGuest();
    store.input = "写一个排序算法";
    store.syncGuestDraft();
    const s = restoreGuestSession();
    expect(s!.input).toBe("写一个排序算法");
    expect(s!.guestMode).toBe(true);
  });

  it("refresh 后 restoreGuestOnBoot 恢复输入与历史", () => {
    const first = useAppStore();
    first.enterGuest();
    first.input = "原始提示词";
    first.optimized = "已优化内容";
    first.history = [{ id: "h1", original: "原始提示词", optimized: "已优化内容", ruleId: "general-optimize", modelId: "demo", iterations: [], createdAt: 1 }];
    first.syncGuestDraft();
    // 模拟刷新：新建 pinia + store（内存态全丢，只剩 sessionStorage）
    setActivePinia(createPinia());
    const second = useAppStore();
    expect(second.input).toBe("");
    second.restoreGuestOnBoot();
    expect(second.guestMode).toBe(true);
    expect(second.input).toBe("原始提示词");
    expect(second.optimized).toBe("已优化内容");
    expect(second.history).toHaveLength(1);
    expect(second.phase).toBe("done");
  });

  it("已解锁 Vault 时 restoreGuestOnBoot 不介入（加密态隔离）", () => {
    saveGuestSession({ guestMode: true, input: "残留草稿", optimized: "", ruleId: "", iterations: [], history: [] });
    const store = useAppStore();
    store.unlocked = true;
    store.restoreGuestOnBoot();
    expect(store.guestMode).toBe(false);
    expect(store.input).toBe("");
  });

  it("enterGuest 后立即刷新仍停留在访客态（不被解锁遮罩打断）", () => {
    const first = useAppStore();
    first.enterGuest();
    // 不输入任何内容就刷新
    setActivePinia(createPinia());
    const second = useAppStore();
    second.restoreGuestOnBoot();
    expect(second.guestMode).toBe(true);
    expect(second.demoMode).toBe(true);
  });

  it("exitGuest 清空会话草稿", () => {
    const store = useAppStore();
    store.enterGuest();
    store.input = "待清";
    store.syncGuestDraft();
    expect(restoreGuestSession()).not.toBeNull();
    store.exitGuest();
    expect(restoreGuestSession()).toBeNull();
    expect(store.guestMode).toBe(false);
  });

  it("非访客态 syncGuestDraft 不写入（不污染加密态）", () => {
    const store = useAppStore();
    store.guestMode = false;
    store.input = "不该被暂存";
    store.syncGuestDraft();
    expect(restoreGuestSession()).toBeNull();
  });
});
