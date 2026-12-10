// 组件挂载依赖浏览器环境；jsdom 提供 DOM，但 storage 服务仅用 getItem/setItem/removeItem
import { vi as __vi } from "vitest";
const __mem = new Map<string,string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem:(k:string)=>__mem.get(k)??null, setItem:(k:string,v:string)=>void __mem.set(k,v), removeItem:(k:string)=>void __mem.delete(k) },
  configurable: true
});
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import HistoryView from "../src/components/HistoryView.vue";
import { useAppStore } from "../src/stores/app";
import type { HistoryItem } from "../src/types";

const item = (over: Partial<HistoryItem> = {}): HistoryItem => ({
  id: "h1", createdAt: Date.UTC(2026, 0, 2, 3, 4), original: "原始A", optimized: "优化A",
  ruleId: "r1", modelId: "m1", iterations: [], ...over
});

describe("HistoryView 挂载行为（F-06）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("空状态渲染空提示，无导出按钮", () => {
    const w = mount(HistoryView);
    expect(w.text()).toContain("暂无历史记录");
    expect(w.findAll("button").some((b) => b.text().includes("导出"))).toBe(false);
  });

  it("有记录时渲染条目与时间，查看按钮打开详情弹窗", async () => {
    const store = useAppStore();
    store.history = [item()];
    const w = mount(HistoryView);
    expect(w.text()).toContain("共 1 条");
    expect(w.text()).toContain("原始A");
    const view = w.findAll("button").find((b) => b.text() === "查看")!;
    await view.trigger("click");
    expect(w.text()).toContain("历史详情");
    expect(w.find(".mask").exists()).toBe(true);
  });

  it("Esc 关闭详情弹窗；恢复按钮调用 store.restoreHistory", async () => {
    const store = useAppStore();
    store.history = [item()];
    const spy = vi.spyOn(store, "restoreHistory");
    const w = mount(HistoryView, { attachTo: document.body });
    await w.findAll("button").find((b) => b.text() === "查看")!.trigger("click");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await w.vm.$nextTick();
    expect(w.find(".mask").exists()).toBe(false);
    await w.findAll("button").find((b) => b.text() === "恢复")!.trigger("click");
    expect(spy).toHaveBeenCalledWith("h1");
    w.unmount();
  });

  it("删除按钮在 confirm 为真时调用 deleteHistory", async () => {
    const store = useAppStore();
    store.history = [item()];
    const spy = vi.spyOn(store, "deleteHistory");
    vi.stubGlobal("confirm", vi.fn(() => true));
    const w = mount(HistoryView);
    await w.findAll("button").find((b) => b.text() === "删除")!.trigger("click");
    expect(spy).toHaveBeenCalledWith("h1");
    vi.unstubAllGlobals();
  });
});
