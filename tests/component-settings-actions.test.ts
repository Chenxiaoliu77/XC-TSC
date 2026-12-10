// SettingsModal 交互补测（F-04 模型管理 / F-07 保险库）；复用 jsdom + localStorage 桩
import { vi as __vi } from "vitest";
const __mem = new Map<string,string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem:(k:string)=>__mem.get(k)??null, setItem:(k:string,v:string)=>void __mem.set(k,v), removeItem:(k:string)=>void __mem.delete(k) },
  configurable: true
});
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import SettingsModal from "../src/components/SettingsModal.vue";
import { useAppStore } from "../src/stores/app";
import { PROVIDERS } from "../src/constants/providers";
import { THEMES } from "../src/constants/theme";
import type { ModelConfig } from "../src/types";

const btn = (w: any, text: string) => w.findAll("button").find((b: any) => b.text().includes(text))!;

describe("SettingsModal 交互补测（F-04/F-07）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("表单校验：缺 Base URL / API Key / 模型 ID 各自 toast error 且不加模型", async () => {
    const store = useAppStore();
    const toast = vi.spyOn(store, "toast");
    const add = vi.spyOn(store, "addModel");
    const w = mount(SettingsModal, { attachTo: document.body });
    const f = (w.vm as any).form;
    // 缺 Base URL：填名称，清空 baseURL
    f.name = "M"; f.baseURL = "";
    await w.vm.$nextTick();
    await btn(w, "保存模型").trigger("click");
    expect(toast).toHaveBeenCalledWith("error", "请填写 Base URL");
    // 缺 API Key
    f.baseURL = "https://api.x/v1"; f.apiKey = "";
    await w.vm.$nextTick();
    await btn(w, "保存模型").trigger("click");
    expect(toast).toHaveBeenCalledWith("error", "请填写 API Key");
    // 缺模型 ID
    f.apiKey = "sk-x"; f.modelId = "";
    await w.vm.$nextTick();
    await btn(w, "保存模型").trigger("click");
    expect(toast).toHaveBeenCalledWith("error", "请填写模型 ID");
    expect(add).not.toHaveBeenCalled();
    w.unmount();
  });

  it("测试连接成功：testConnection resolve 延迟 → success toast", async () => {
    const store = useAppStore();
    const tc = vi.spyOn(store, "testConnection").mockResolvedValue(123);
    const toast = vi.spyOn(store, "toast");
    const w = mount(SettingsModal, { attachTo: document.body });
    await btn(w, "测试连接").trigger("click");
    await vi.waitFor(() => expect(tc).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith("success", "连接成功，延迟 123ms");
    const arg = tc.mock.calls[0][0] as ModelConfig;
    expect(arg.id).toBe("test");
    w.unmount();
  });

  it("测试连接失败：testConnection reject → error toast 含原因", async () => {
    const store = useAppStore();
    vi.spyOn(store, "testConnection").mockRejectedValue(new Error("ECONNREFUSED"));
    const toast = vi.spyOn(store, "toast");
    const w = mount(SettingsModal, { attachTo: document.body });
    await btn(w, "测试连接").trigger("click");
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toBe("连接失败：ECONNREFUSED");
    w.unmount();
  });

  it("服务商切换 watch：同步 baseURL / modelId / name 预设值", async () => {
    const w = mount(SettingsModal, { attachTo: document.body });
    const providerSel = w.findAll("select").at(0)!;
    await providerSel.setValue("openai");
    await w.vm.$nextTick();
    const f = (w.vm as any).form;
    const p = PROVIDERS.find((x) => x.id === "openai")!;
    expect(f.baseURL).toBe(p.baseURL);
    expect(f.modelId).toBe(p.models[0]);
    expect(f.name).toBe(p.name);
    w.unmount();
  });

  it("主题切换：点击主题项调用 setTheme 并更新 store.theme", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "setTheme");
    const w = mount(SettingsModal, { attachTo: document.body });
    const items = w.findAll("button.theme-item");
    expect(items.length).toBe(THEMES.length);
    await items[1].trigger("click");
    expect(spy).toHaveBeenCalledWith(THEMES[1].id);
    expect(store.theme).toBe(THEMES[1].id);
    w.unmount();
  });

  it("已保存模型列表：设为默认与删除调用对应 action", async () => {
    const store = useAppStore();
    store.models = [
      { id: "m1", name: "A", baseURL: "u1", apiKey: "k", modelId: "x", createdAt: 1 },
      { id: "m2", name: "B", baseURL: "u2", apiKey: "k", modelId: "y", createdAt: 2 },
    ] as any;
    store.defaultModelId = "m1";
    const setDef = vi.spyOn(store, "setDefaultModel");
    const del = vi.spyOn(store, "removeModel");
    const w = mount(SettingsModal, { attachTo: document.body });
    expect(w.text()).toContain("已保存模型（2）");
    await btn(w, "设为默认").trigger("click");
    expect(setDef).toHaveBeenCalledWith("m2");
    await btn(w, "删除").trigger("click");
    expect(del).toHaveBeenCalledWith("m1");
    w.unmount();
  });

  it("自动进化审计区：有审计/证据时显示统计与正在进化状态", () => {
    const store = useAppStore();
    (store as any).evolutionAudit = [{ id: "a1", action: "canary", reason: "测试发布", at: Date.now() }];
    (store as any).autoEvolving = "语言规范化";
    const w = mount(SettingsModal, { attachTo: document.body });
    expect(w.text()).toContain("自动进化状态");
    expect(w.text()).toContain("测试发布");
    expect(w.text()).toContain("正在进化：语言规范化");
    expect(w.text()).toContain("发布");
    w.unmount();
  });

  it("清空保险库：确认调用 resetVault/closeSettings/toast，取消不动作", async () => {
    const store = useAppStore();
    const reset = vi.spyOn(store, "resetVault");
    const close = vi.spyOn(store, "closeSettings");
    const toast = vi.spyOn(store, "toast");
    vi.stubGlobal("confirm", vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
    const w = mount(SettingsModal, { attachTo: document.body });
    const target = btn(w, "清空保险库");
    await target.trigger("click");
    expect(reset).not.toHaveBeenCalled();
    await target.trigger("click");
    expect(reset).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("info", "保险库已清空");
    w.unmount();
  });

  it("Esc 关闭：触发 closeSettings（useDialogA11y 焦点陷阱入口）", async () => {
    const store = useAppStore();
    const close = vi.spyOn(store, "closeSettings");
    const w = mount(SettingsModal, { attachTo: document.body });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await w.vm.$nextTick();
    expect(close).toHaveBeenCalled();
    w.unmount();
  });

  it("关闭按钮与遮罩点击调用 closeSettings", async () => {
    const store = useAppStore();
    const close = vi.spyOn(store, "closeSettings");
    const w = mount(SettingsModal, { attachTo: document.body });
    await w.find("button.x").trigger("click");
    expect(close).toHaveBeenCalledTimes(1);
    await w.find(".mask").trigger("click");
    expect(close).toHaveBeenCalledTimes(2);
    w.unmount();
  });

  it("手动规则管理按钮调用 openRuleModal", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "openRuleModal");
    const w = mount(SettingsModal, { attachTo: document.body });
    await btn(w, "手动规则管理").trigger("click");
    expect(spy).toHaveBeenCalled();
    w.unmount();
  });
});
