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
import OptimizeView from "../src/components/OptimizeView.vue";
import { useAppStore } from "../src/stores/app";
import { OPTIMIZE_RULES } from "../src/constants/templates";

describe("OptimizeView 挂载行为（F-01/F-02/F-09/F-12）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  it("规则下拉按内置规则渲染，自动进化标识默认展示", () => {
    const w = mount(OptimizeView);
    const opts = w.findAll('select[aria-label="选择优化规则"] option');
    expect(opts.length).toBe(OPTIMIZE_RULES.length + 1); // 含 disabled 占位
    expect(w.text()).toContain("自动进化");
  });

  it("输入区双向绑定 store.input，字符数实时更新", async () => {
    const store = useAppStore();
    const w = mount(OptimizeView);
    const ta = w.find('textarea[placeholder*="优化"]');
    await ta.setValue("把这段话改成提示词");
    expect(store.input).toBe("把这段话改成提示词");
    expect(w.text()).toContain("字符数: 9");
  });

  it("点击清空按钮清空输入；无结果时复制结果按钮禁用", async () => {
    const store = useAppStore();
    store.input = "hello";
    const w = mount(OptimizeView);
    const clear = w.findAll("button").find((b) => b.text().includes("清空"));
    await clear!.trigger("click");
    expect(store.input).toBe("");
    const copyRes = w.findAll("button").find((b) => b.text().includes("复制结果"));
    expect(copyRes!.attributes("disabled")).toBeDefined();
  });

  it("迭代卡片仅在有优化结果时出现，迭代需求绑定本地 ref", async () => {
    const store = useAppStore();
    const w0 = mount(OptimizeView);
    expect(w0.find(".iter-card").exists()).toBe(false);
    store.optimized = "优化结果";
    const w = mount(OptimizeView);
    expect(w.find(".iter-card").exists()).toBe(true);
    const iterTa = w.find('textarea[placeholder*="迭代"]');
    await iterTa.setValue("再简洁一点");
    expect((w.vm as any).iterReq).toBe("再简洁一点");
  });
});
