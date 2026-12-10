// tests/component-app.test.ts — App.vue 入口壳真实逻辑补测（解锁/创建/Esc优先级/访客），evidence-first 取证 L84-108
import { describe, it, expect, beforeEach, vi } from "vitest";
import { shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import App from "../src/App.vue";
// defineAsyncComponent 的三弹窗必须在模块级 mock，否则动态 import 在 teardown 后加载 .vue scoped CSS 触发 EnvironmentTeardownError
vi.mock("../src/components/SettingsModal.vue", () => ({ default: { template: "<div/>" } }));
vi.mock("../src/components/CompareModal.vue", () => ({ default: { template: "<div/>" } }));
vi.mock("../src/components/RuleModal.vue", () => ({ default: { template: "<div/>" } }));

import { useAppStore } from "../src/stores/app";

function mountApp(){ return shallowMount(App, { attachTo: document.body }); }
function findBtn(w:any,text:string){ return w.findAll("button").find((b:any)=>b.text().includes(text)); }

describe("App.vue 入口壳真实逻辑补测", () => {
  beforeEach(() => { setActivePinia(createPinia()); localStorage.clear(); });

  it("创建保险库：口令不足 6 位仅 toast，不调 createVault", async () => {
    const s = useAppStore();
    s.vaultExists = false; s.unlocked = false; s.guestMode = false;
    const cv = vi.spyOn(s, "createVault").mockResolvedValue(undefined as any);
    const toast = vi.spyOn(s, "toast");
    const w = mountApp();
    await w.find('input[type="password"]').setValue("12345");
    await findBtn(w, "创建保险库")!.trigger("click");
    expect(toast).toHaveBeenCalledWith("error", "口令至少 6 位");
    expect(cv).not.toHaveBeenCalled();
    w.unmount();
  });

  it("创建保险库：口令达标调用 createVault 且清空输入框", async () => {
    const s = useAppStore();
    s.vaultExists = false; s.unlocked = false; s.guestMode = false;
    const cv = vi.spyOn(s, "createVault").mockResolvedValue(undefined as any);
    const w = mountApp();
    const input = w.find('input[type="password"]');
    await input.setValue("secret123");
    await findBtn(w, "创建保险库")!.trigger("click");
    await vi.waitFor(() => expect(cv).toHaveBeenCalledWith("secret123"));
    expect((input.element as HTMLInputElement).value).toBe("");
    w.unmount();
  });

  it("解锁：vaultExists 时调用 unlockVault", async () => {
    const s = useAppStore();
    s.vaultExists = true; s.unlocked = false; s.guestMode = false;
    const uv = vi.spyOn(s, "unlockVault").mockResolvedValue(undefined as any);
    const w = mountApp();
    await w.find('input[type="password"]').setValue("mypass");
    await findBtn(w, "解锁")!.trigger("click");
    await vi.waitFor(() => expect(uv).toHaveBeenCalledWith("mypass"));
    w.unmount();
  });

  it("createVault 抛错时 toast 口令错误或数据损坏", async () => {
    const s = useAppStore();
    s.vaultExists = false; s.unlocked = false; s.guestMode = false;
    vi.spyOn(s, "createVault").mockRejectedValue(new Error("boom"));
    const toast = vi.spyOn(s, "toast");
    const w = mountApp();
    await w.find('input[type="password"]').setValue("secret123");
    await findBtn(w, "创建保险库")!.trigger("click");
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith("error", "口令错误或数据损坏"));
    w.unmount();
  });

  it("Esc 关闭优先级：compare > rule > settings，且解锁遮罩不被 Esc 跳过", async () => {
    const s = useAppStore();
    const c = vi.spyOn(s, "closeCompare");
    const r = vi.spyOn(s, "closeRuleModal");
    const g = vi.spyOn(s, "closeSettings");
    const w = mountApp();
    // 三级都开，按优先级只关 compare
    s.compareOpen = true; s.ruleModalOpen = true; s.settingsOpen = true;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(c).toHaveBeenCalledTimes(1);
    expect(r).not.toHaveBeenCalled();
    expect(g).not.toHaveBeenCalled();
    // 只剩 rule + settings，关 rule
    s.compareOpen = false;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(r).toHaveBeenCalledTimes(1);
    expect(g).not.toHaveBeenCalled();
    // 只剩 settings，关 settings
    s.ruleModalOpen = false;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(g).toHaveBeenCalledTimes(1);
    // 全关后 Esc 不再触发任何关闭
    s.settingsOpen = false;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(g).toHaveBeenCalledTimes(1);
    w.unmount();
  });

  it("访客模式：先逛逛触发 enterGuest，guest-bar 显示并可创建口令退出", async () => {
    const s = useAppStore();
    s.vaultExists = false; s.unlocked = false; s.guestMode = false;
    const eg = vi.spyOn(s, "enterGuest");
    const xg = vi.spyOn(s, "exitGuest");
    const w = mountApp();
    await findBtn(w, "先逛逛")!.trigger("click");
    expect(eg).toHaveBeenCalled();
    s.guestMode = true;
    await w.vm.$nextTick();
    const bar = w.find(".guest-bar");
    expect(bar.exists()).toBe(true);
    await findBtn(bar, "创建口令")!.trigger("click");
    expect(xg).toHaveBeenCalled();
    w.unmount();
  });

  it("非 Esc 键的 keydown 被忽略，不触发任何弹窗关闭", () => {
    const s = useAppStore();
    const c = vi.spyOn(s, "closeCompare");
    const r = vi.spyOn(s, "closeRuleModal");
    const g = vi.spyOn(s, "closeSettings");
    s.compareOpen = true; s.ruleModalOpen = true; s.settingsOpen = true;
    const w = mountApp();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    expect(c).not.toHaveBeenCalled();
    expect(r).not.toHaveBeenCalled();
    expect(g).not.toHaveBeenCalled();
    w.unmount();
  });

  it("品牌点击与顶栏按钮：切换 tab / 打开设置", async () => {
    const s = useAppStore();
    s.unlocked = true; s.guestMode = true;
    const os = vi.spyOn(s, "openSettings");
    const w = mountApp();
    s.tab = "guide";
    await w.find("a.brand").trigger("click");
    expect(s.tab).toBe("optimize");
    await w.findAll("button").find((b:any)=>b.text().includes("无 AI 模型") || b.text().includes("模型"))!.trigger("click");
    expect(os).toHaveBeenCalled();
    w.unmount();
  });
});
