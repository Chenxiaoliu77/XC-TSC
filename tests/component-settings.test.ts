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
import SettingsModal from "../src/components/SettingsModal.vue";
import { useAppStore } from "../src/stores/app";
import { PROVIDERS } from "../src/constants/providers";

describe("SettingsModal 挂载行为（F-04）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("服务商下拉按 PROVIDERS 渲染，演示开关绑定 demoMode", async () => {
    const store = useAppStore();
    const w = mount(SettingsModal, { attachTo: document.body });
    const opts = w.findAll("select").at(0)!.findAll("option");
    expect(opts.length).toBe(PROVIDERS.length);
    const checkbox = w.find('input[type="checkbox"]');
    await checkbox.setValue(true);
    expect(store.demoMode).toBe(true);
    w.unmount();
  });

  it("保存模型表单校验：缺名称时 toast error 不新增模型", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "toast");
    const addSpy = vi.spyOn(store, "addModel");
    const w = mount(SettingsModal, { attachTo: document.body });
    await w.findAll("button").find((b) => b.text().includes("保存模型"))!.trigger("click");
    expect(spy).toHaveBeenCalledWith("error", "请填写名称");
    expect(addSpy).not.toHaveBeenCalled();
    w.unmount();
  });

  it("填写完整表单后保存模型，store.addModel 被调用且清空 apiKey", async () => {
    const store = useAppStore();
    const addSpy = vi.spyOn(store, "addModel");
    const w = mount(SettingsModal, { attachTo: document.body });
    const inputs = w.findAll('input');
    const nameInput = inputs.find((i) => i.attributes("placeholder")?.includes("DeepSeek"))!;
    await nameInput.setValue("我的模型");
    const baseInput = inputs.find((i) => i.attributes("placeholder")?.includes("http"))!;
    await baseInput.setValue("https://api.example.com/v1");
    const keyInput = w.find('input[type="password"]');
    await keyInput.setValue("sk-test");
    await w.findAll("button").find((b) => b.text().includes("保存模型"))!.trigger("click");
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect((w.vm as any).form.apiKey).toBe("");
    w.unmount();
  });
});
