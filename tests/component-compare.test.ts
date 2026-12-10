// 组件挂载依赖浏览器环境；jsdom 提供 DOM，storage 服务仅用 getItem/setItem/removeItem
import { vi as __vi } from "vitest";
const __mem = new Map<string,string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem:(k:string)=>__mem.get(k)??null, setItem:(k:string,v:string)=>void __mem.set(k,v), removeItem:(k:string)=>void __mem.delete(k) },
  configurable: true
});
import { describe, it, expect, beforeEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import CompareModal from "../src/components/CompareModal.vue";
import { useAppStore } from "../src/stores/app";

describe("CompareModal 挂载行为（F-03）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("渲染对比标题与测试问题输入区", () => {
    const w = mount(CompareModal, { attachTo: document.body });
    expect(w.text()).toContain("对比测试");
    expect(w.find("#cmp-question").exists()).toBe(true);
    expect(w.findAll("button").some((b) => b.text() === "开始对比")).toBe(true);
    w.unmount();
  });

  it("测试问题双向绑定并调用 runCompare", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "runCompare").mockResolvedValue(undefined);
    const w = mount(CompareModal, { attachTo: document.body });
    await w.find("#cmp-question").setValue("这个问题怎么优化");
    await w.findAll("button").find((b) => b.text() === "开始对比")!.trigger("click");
    expect(spy).toHaveBeenCalledWith("这个问题怎么优化");
    w.unmount();
  });

  it("关闭按钮调用 closeCompare；有结果时渲染双栏回答", async () => {
    const store = useAppStore();
    const close = vi.spyOn(store, "closeCompare");
    const w = mount(CompareModal, { attachTo: document.body });
    await w.find('button[aria-label="关闭对比测试"]').trigger("click");
    expect(close).toHaveBeenCalled();
    store.compareResult = { originalAnswer: "原始回答", optimizedAnswer: "优化回答", errorA: "", errorB: "" } as typeof store.compareResult;
    await w.vm.$nextTick();
    expect(w.text()).toContain("原始回答");
    expect(w.text()).toContain("优化回答");
    w.unmount();
  });
});
