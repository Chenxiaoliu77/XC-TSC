// OptimizeView 交互补测（F-01/F-02/F-09）；jsdom + localStorage 桩 + setActivePinia + vi.spyOn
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
import { SAMPLE_PROMPTS } from "../src/constants/templates";

const btn = (w: any, text: string) => w.findAll("button").find((b: any) => b.text().includes(text));

describe("OptimizeView 交互补测（F-01/F-02/F-09 覆盖率补齐）", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
  });

  it("pickModel=local-auto：toast info 提示，不改 activeModelId", async () => {
    const store = useAppStore();
    store.activeLocalName = "Ollama 探测";
    const toast = vi.spyOn(store, "toast");
    const w = mount(OptimizeView);
    await w.find('select[aria-label="选择AI模型"]').setValue("local-auto");
    expect(toast).toHaveBeenCalledWith("info", expect.stringContaining("本地模型"));
  });

  it("pickModel=demo：开启 demoMode", async () => {
    const store = useAppStore();
    store.demoMode = false;
    const w = mount(OptimizeView);
    await w.find('select[aria-label="选择AI模型"]').setValue("demo");
    expect(store.demoMode).toBe(true);
  });

  it("pickModel=真实模型：关闭 demoMode 并设 activeModelId", async () => {
    const store = useAppStore();
    store.models = [{ id: "m9", name: "我的模型", baseURL: "x", apiKey: "k", modelId: "m9" } as any];
    store.demoMode = true;
    const w = mount(OptimizeView);
    await w.find('select[aria-label="选择AI模型"]').setValue("m9");
    expect(store.demoMode).toBe(false);
    expect(store.activeModelId).toBe("m9");
  });

  it("复制输入按钮：写剪贴板 + success toast", async () => {
    const store = useAppStore();
    store.input = "待复制内容";
    const toast = vi.spyOn(store, "toast");
    const w = mount(OptimizeView);
    // 用 title 精确定位 iconbtn
    const icon = w.find('button[title="复制输入"]');
    await icon.trigger("click");
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("待复制内容");
    expect(toast).toHaveBeenCalledWith("success", "输入已复制");
  });

  it("复制结果按钮：写剪贴板 + success toast", async () => {
    const store = useAppStore();
    store.optimized = "优化结果内容";
    const toast = vi.spyOn(store, "toast");
    const w = mount(OptimizeView);
    await btn(w, "复制结果")!.trigger("click");
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("优化结果内容");
    expect(toast).toHaveBeenCalledWith("success", "结果已复制");
  });

  it("对比测试按钮：调用 openCompare", async () => {
    const store = useAppStore();
    store.optimized = "优化结果";
    const spy = vi.spyOn(store, "openCompare");
    const w = mount(OptimizeView);
    await btn(w, "对比测试")!.trigger("click");
    expect(spy).toHaveBeenCalled();
  });

  it("开始优化按钮：调用 startOptimize；Ctrl+Enter 同样触发", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "startOptimize").mockResolvedValue(undefined as any);
    const w = mount(OptimizeView);
    await btn(w, "开始优化")!.trigger("click");
    expect(spy).toHaveBeenCalledTimes(1);
    await w.find("textarea").trigger("keydown.ctrl.enter");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("停止按钮：busy 时显示，点击调用 stopStreaming", async () => {
    const store = useAppStore();
    store.phase = "streaming";
    const spy = vi.spyOn(store, "stopStreaming");
    const w = mount(OptimizeView);
    const stop = btn(w, "停止");
    expect(stop).toBeDefined();
    await stop!.trigger("click");
    expect(spy).toHaveBeenCalled();
  });

  it("示例按钮：点击载入 store.input", async () => {
    const store = useAppStore();
    const w = mount(OptimizeView);
    const samples = w.findAll("button.sample");
    expect(samples.length).toBe(SAMPLE_PROMPTS.length);
    await samples[0].trigger("click");
    expect(store.input).toBe(SAMPLE_PROMPTS[0].content);
  });

  it("迭代列表：有 iterations 时渲染轮次与需求", () => {
    const store = useAppStore();
    store.optimized = "优化结果";
    store.iterations = [{ requirement: "更简洁", result: "简版", at: 1 }] as any;
    const w = mount(OptimizeView);
    expect(w.text()).toContain("已完成 1 轮");
    expect(w.text()).toContain("更简洁");
  });

  it("迭代优化：调用 iterate(req)，phase=done 后清空 iterReq", async () => {
    const store = useAppStore();
    store.optimized = "优化结果";
    const spy = vi.spyOn(store, "iterate").mockResolvedValue(undefined as any);
    const w = mount(OptimizeView);
    const ta = w.find('textarea[placeholder*="迭代"]');
    await ta.setValue("再简洁一点");
    expect((w.vm as any).iterReq).toBe("再简洁一点");
    store.phase = "done";
    await btn(w, "迭代优化")!.trigger("click");
    await vi.waitFor(() => expect(spy).toHaveBeenCalledWith("再简洁一点"));
    await vi.waitFor(() => expect((w.vm as any).iterReq).toBe(""));
  });

  it("迭代 textarea Ctrl+Enter 触发 goIterate", async () => {
    const store = useAppStore();
    store.optimized = "优化结果";
    const spy = vi.spyOn(store, "iterate").mockResolvedValue(undefined as any);
    const w = mount(OptimizeView);
    const ta = w.find('textarea[placeholder*="迭代"]');
    await ta.setValue("换个格式");
    await ta.trigger("keydown.ctrl.enter");
    expect(spy).toHaveBeenCalledWith("换个格式");
  });
});
