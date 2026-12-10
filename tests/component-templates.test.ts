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
import TemplatesView from "../src/components/TemplatesView.vue";
import { useAppStore } from "../src/stores/app";
import { BUILTIN_TEMPLATES } from "../src/constants/templates";

describe("TemplatesView 挂载行为（F-05/F-09）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("渲染全部内置模板卡片", () => {
    const w = mount(TemplatesView);
    expect(w.findAll("article").length).toBe(BUILTIN_TEMPLATES.length);
    expect(w.text()).toContain(BUILTIN_TEMPLATES[0].title);
  });

  it("使用此模板：载入内容并跳回优化页", async () => {
    const store = useAppStore();
    const spy = vi.spyOn(store, "toast");
    const w = mount(TemplatesView);
    await w.findAll("article")[0].findAll("button").find((b) => b.text() === "使用此模板")!.trigger("click");
    expect(store.input).toBe(BUILTIN_TEMPLATES[0].content);
    expect(store.tab).toBe("optimize");
    expect(spy).toHaveBeenCalledWith("info", "已载入模板，可继续优化");
  });

  it("快捷填词：识别占位符、填值后按原标识符替换并载入", async () => {
    const store = useAppStore();
    const idx = BUILTIN_TEMPLATES.findIndex((t) => /\{\{|【|\[/.test(t.content));
    const tpl = BUILTIN_TEMPLATES[idx];
    const w = mount(TemplatesView);
    await w.findAll("article")[idx].findAll("button").find((b) => b.text() === "快捷填词")!.trigger("click");
    expect(w.find(".dlg").exists()).toBe(true);
    const inputs = w.findAll(".fill-input");
    expect(inputs.length).toBeGreaterThan(0);
    const first = inputs[0];
    const keyword = (w.vm as any).fillKeys[0].keyword as string;
    const bracket = (w.vm as any).fillKeys[0].bracket as [string,string];
    await first.setValue("测试值");
    await w.findAll("button").find((b) => b.text() === "确认替换并使用")!.trigger("click");
    expect(store.input).toContain(bracket[0] + "测试值" + bracket[1]);
    expect(store.input).not.toContain(keyword);
    expect(store.tab).toBe("optimize");
  });
});
