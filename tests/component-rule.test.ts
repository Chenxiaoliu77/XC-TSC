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
import RuleModal from "../src/components/RuleModal.vue";
import { useAppStore } from "../src/stores/app";
import { OPTIMIZE_RULES } from "../src/constants/templates";

describe("RuleModal 挂载行为（F-11/F-12）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("展示内置规则数与空自定义列表，AI 进化区存在", () => {
    const w = mount(RuleModal, { attachTo: document.body });
    expect(w.text()).toContain("内置 " + OPTIMIZE_RULES.length + " 条规则");
    expect(w.text()).toContain("暂无自定义规则");
    expect(w.text()).toContain("AI 自我进化");
    w.unmount();
  });

  it("手动新增规则：填表单调用 saveCustomRule 并重置表单", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "saveCustomRule").mockResolvedValue(undefined);
    const w = mount(RuleModal, { attachTo: document.body });
    await w.find("#rule-name").setValue("测试规则");
    await w.find("#rule-desc").setValue("描述");
    await w.find("#rule-prompt").setValue("系统提示");
    await w.findAll("button").find((b) => b.text() === "新增规则")!.trigger("click");
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ name: "测试规则", source: "manual" }));
    expect((w.vm as any).form.name).toBe("");
    w.unmount();
  });

  it("一键进化：调用 evolveRule，样本来源为当前输入框", async () => {
    const store = useAppStore();
    store.input = "请帮我写一段代码";
    const spy = vi.spyOn(store, "evolveRule").mockResolvedValue(undefined);
    const w = mount(RuleModal, { attachTo: document.body });
    await w.find("#evolve-name").setValue("代码规则");
    await w.findAll("button").find((b) => b.text().includes("一键进化"))!.trigger("click");
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ name: "代码规则", source: "sample", samples: ["请帮我写一段代码"] }));
    w.unmount();
  });
});
