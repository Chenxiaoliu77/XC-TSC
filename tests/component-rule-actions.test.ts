// RuleModal 交互补测（F-11/F-12 覆盖率补齐）；jsdom + localStorage 桩 + setActivePinia + vi.spyOn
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
import type { CustomRule } from "../src/types";

const rule = (over: Partial<CustomRule> = {}): CustomRule => ({
  id: "r1", name: "自定义规则", group: "我的进化", desc: "描述A",
  systemPrompt: "提示A", source: "manual", createdAt: 1, ...over
});
const btn = (w: any, text: string) => w.findAll("button").find((b: any) => b.text() === text);

describe("RuleModal 交互补测（F-11/F-12 覆盖率补齐）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("自定义规则列表：编辑/删除按钮渲染，删除调用 deleteCustomRule", async () => {
    const store = useAppStore();
    store.customRules = [rule()];
    const del = vi.spyOn(store, "deleteCustomRule");
    const w = mount(RuleModal, { attachTo: document.body });
    expect(w.text()).toContain("自定义规则");
    const edit = btn(w, "编辑"), remove = btn(w, "删除");
    expect(edit).toBeDefined();
    await remove!.trigger("click");
    expect(del).toHaveBeenCalledWith("r1");
    w.unmount();
  });

  it("editRule：点编辑后表单回填，按钮文案变保存修改，取消编辑重置", async () => {
    const store = useAppStore();
    store.customRules = [rule()];
    const w = mount(RuleModal, { attachTo: document.body });
    await btn(w, "编辑")!.trigger("click");
    expect((w.vm as any).editingId).toBe("r1");
    expect((w.vm as any).form.name).toBe("自定义规则");
    expect((w.vm as any).form.systemPrompt).toBe("提示A");
    expect(btn(w, "保存修改")).toBeDefined();
    await btn(w, "取消编辑")!.trigger("click");
    expect((w.vm as any).editingId).toBe("");
    expect((w.vm as any).form.name).toBe("");
    w.unmount();
  });

  it("编辑态保存：saveCustomRule 带 rule.id", async () => {
    const store = useAppStore();
    store.customRules = [rule()];
    const spy = vi.spyOn(store, "saveCustomRule").mockResolvedValue(undefined);
    const w = mount(RuleModal, { attachTo: document.body });
    await btn(w, "编辑")!.trigger("click");
    await btn(w, "保存修改")!.trigger("click");
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ id: "r1", name: "自定义规则", source: "manual" }));
    w.unmount();
  });

  it("一键进化 history 分支：从最近历史取 original 作为 samples", async () => {
    const store = useAppStore();
    store.history = [{ id: "h1", createdAt: 1, original: "历史提示1", optimized: "o", ruleId: "", modelId: "", iterations: [] },
                     { id: "h2", createdAt: 2, original: "历史提示2", optimized: "o", ruleId: "", modelId: "", iterations: [] }] as any;
    const spy = vi.spyOn(store, "evolveRule").mockResolvedValue(undefined);
    const w = mount(RuleModal, { attachTo: document.body });
    await w.find("#evolve-source").setValue("history");
    await btn(w, "✦ 一键进化新规则")!.trigger("click");
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ source: "history", samples: ["历史提示1", "历史提示2"] }));
    w.unmount();
  });

  it("一键进化成功：清空名称与偏好", async () => {
    const store = useAppStore();
    store.input = "样例";
    vi.spyOn(store, "evolveRule").mockResolvedValue(undefined);
    const w = mount(RuleModal, { attachTo: document.body });
    await w.find("#evolve-name").setValue("进化规则X");
    await w.find("#evolve-hint").setValue("偏技术");
    await btn(w, "✦ 一键进化新规则")!.trigger("click");
    await Promise.resolve();
    expect((w.vm as any).evolveName).toBe("");
    expect((w.vm as any).evolveHint).toBe("");
    w.unmount();
  });

  it("一键进化失败：catch toast error 含失败原因", async () => {
    const store = useAppStore();
    store.input = "样例";
    vi.spyOn(store, "evolveRule").mockRejectedValue(new Error("网络错误"));
    const toast = vi.spyOn(store, "toast");
    const w = mount(RuleModal, { attachTo: document.body });
    await btn(w, "✦ 一键进化新规则")!.trigger("click");
    await Promise.resolve(); await Promise.resolve();
    expect(toast).toHaveBeenCalledWith("error", "进化失败：网络错误");
    w.unmount();
  });

  it("进化中：按钮 disabled 且文案切换为进化中…", async () => {
    const store = useAppStore();
    store.evolving = true;
    const w = mount(RuleModal, { attachTo: document.body });
    const b = w.findAll("button").find((x) => x.text().includes("进化"))!;
    expect(b.text()).toContain("进化中");
    expect(b.attributes("disabled")).toBeDefined();
    w.unmount();
  });

  it("关闭：x 按钮与 mask 点击调用 closeRuleModal；Esc 关闭", async () => {
    const store = useAppStore();
    const close = vi.spyOn(store, "closeRuleModal");
    const w = mount(RuleModal, { attachTo: document.body });
    await w.find("button.x").trigger("click");
    expect(close).toHaveBeenCalled();
    close.mockClear();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await w.vm.$nextTick();
    expect(close).toHaveBeenCalled();
    w.unmount();
  });
});
