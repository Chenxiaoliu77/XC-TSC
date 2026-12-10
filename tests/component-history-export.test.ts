// HistoryView 导出/导入/清空/弹窗逻辑补测（F-06）；复用 jsdom + localStorage 桩
import { vi as __vi } from "vitest";
const __mem = new Map<string,string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem:(k:string)=>__mem.get(k)??null, setItem:(k:string,v:string)=>void __mem.set(k,v), removeItem:(k:string)=>void __mem.delete(k) },
  configurable: true
});
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import HistoryView from "../src/components/HistoryView.vue";
import { useAppStore } from "../src/stores/app";
import type { HistoryItem } from "../src/types";

const item = (over: Partial<HistoryItem> = {}): HistoryItem => ({
  id: "h1", createdAt: Date.UTC(2026, 0, 2, 3, 4), original: "原始A", optimized: "优化A",
  ruleId: "r1", modelId: "m1", iterations: [], ...over
});

describe("HistoryView 导出/导入/清空/弹窗（F-06 覆盖率补齐）", () => {
  let blobs: Blob[] = [];
  let downloads: string[] = [];
  let clickSpy: ReturnType<typeof vi.spyOn>;
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;

  async function readBlob(b: Blob): Promise<string> {
    if (typeof (b as any).text === "function") return await (b as any).text();
    return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsText(b); });
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    blobs = []; downloads = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:mock"; }) as any;
    URL.revokeObjectURL = vi.fn() as any;
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function(this: HTMLAnchorElement) { downloads.push(this.download); });
  });
  afterEach(() => {
    clickSpy.mockRestore();
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
    vi.unstubAllGlobals();
  });

  it("导出 JSON：payload 含记录/迭代 ISO 时间，文件名 .json，revoke 被调用", async () => {
    const store = useAppStore();
    store.history = [item({ iterations: [{ requirement: "更短", result: "短版", at: Date.UTC(2026, 0, 3, 4, 5) }] }), item({ id: "h2" })];
    const w = mount(HistoryView);
    await w.findAll("button").find((b) => b.text().includes("导出 JSON"))!.trigger("click");
    expect(blobs.length).toBe(1);
    const payload = JSON.parse(await readBlob(blobs[0]));
    expect(payload.totalRecords).toBe(2);
    expect(payload.records[0].original).toBe("原始A");
    expect(payload.records[0].iterations[0].at).toMatch(/^2026-01-03T/);
    expect(payload.records[0].iterations[0].requirement).toBe("更短");
    expect(downloads[0]).toMatch(/^prompt-workshop-history-.*\.json$/);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock");
  });

  it("加密导出成功：调用 exportEncrypted，下载 .pwenc，成功 toast", async () => {
    const store = useAppStore();
    store.history = [item()];
    store.unlocked = true;
    const enc = vi.spyOn(store, "exportEncrypted").mockResolvedValue("PWENC-PAYLOAD" as any);
    const toast = vi.spyOn(store, "toast");
    const w = mount(HistoryView);
    await w.findAll("button").find((b) => b.text().includes("加密导出"))!.trigger("click");
    await vi.waitFor(() => expect(enc).toHaveBeenCalled());
    expect(blobs.length).toBe(1);
    expect(downloads[0]).toMatch(/^prompt-workshop-encrypted-.*\.pwenc$/);
    expect(toast).toHaveBeenCalledWith("success", "已导出加密备份（当前口令可解）");
  });

  it("加密导出失败：错误 toast 含导出失败", async () => {
    const store = useAppStore();
    store.history = [item()];
    store.unlocked = true;
    vi.spyOn(store, "exportEncrypted").mockRejectedValue(new Error("Locked"));
    const toast = vi.spyOn(store, "toast");
    const w = mount(HistoryView);
    await w.findAll("button").find((b) => b.text().includes("加密导出"))!.trigger("click");
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toContain("导出失败");
    expect(blobs.length).toBe(0);
  });

  async function importFile(w: ReturnType<typeof mount>, text: string) {
    const file = new File([text], "x.pwenc", { type: "application/json" });
    const inp = w.find("input[type=file]");
    Object.defineProperty(inp.element, "files", { value: [file], configurable: true });
    await inp.trigger("change");
  }

  it("加密导入成功：调用 importEncrypted，成功 toast 含条数", async () => {
    const store = useAppStore();
    const imp = vi.spyOn(store, "importEncrypted").mockResolvedValue({ history: 1, models: 2, rules: 3 } as any);
    const toast = vi.spyOn(store, "toast");
    const w = mount(HistoryView);
    await importFile(w, "PAYLOAD");
    await vi.waitFor(() => expect(imp).toHaveBeenCalledWith("PAYLOAD"));
    expect(toast.mock.calls[0][1]).toContain("历史 +1 条");
    expect(toast.mock.calls[0][1]).toContain("规则 +3 条");
  });

  it("加密导入失败 InvalidPassphrase：口令不一致提示", async () => {
    const store = useAppStore();
    vi.spyOn(store, "importEncrypted").mockRejectedValue(new Error("InvalidPassphrase"));
    const toast = vi.spyOn(store, "toast");
    const w = mount(HistoryView);
    await importFile(w, "BAD");
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toBe("导入失败：口令不一致，无法解密");
  });

  it("加密导入失败其他错误：原样拼接错误", async () => {
    const store = useAppStore();
    vi.spyOn(store, "importEncrypted").mockRejectedValue(new Error("SaltMismatch"));
    const toast = vi.spyOn(store, "toast");
    const w = mount(HistoryView);
    await importFile(w, "BAD");
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toBe("导入失败：SaltMismatch");
  });

  it("清空：确认调用 clearHistory，取消不调用", async () => {
    const store = useAppStore();
    store.history = [item()];
    const spy = vi.spyOn(store, "clearHistory");
    vi.stubGlobal("confirm", vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true));
    const w = mount(HistoryView);
    const btn = () => w.findAll("button").find((b) => b.text() === "清空全部")!;
    await btn().trigger("click");
    expect(spy).not.toHaveBeenCalled();
    await btn().trigger("click");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("详情弹窗：迭代块渲染、x/关闭/mask 关闭、恢复此记录", async () => {
    const store = useAppStore();
    store.history = [item({ iterations: [{ requirement: "更短", result: "短版", at: Date.UTC(2026, 0, 3, 4, 5) }] })];
    const restore = vi.spyOn(store, "restoreHistory");
    const w = mount(HistoryView);
    await w.findAll("button").find((b) => b.text() === "查看")!.trigger("click");
    expect(w.text()).toContain("第 1 轮迭代");
    expect(w.text()).toContain("需求：更短");
    // 恢复此记录
    await w.findAll("button").find((b) => b.text() === "恢复此记录")!.trigger("click");
    expect(restore).toHaveBeenCalledWith("h1");
    expect(w.find(".mask").exists()).toBe(false);
    // 重新打开，测 x 关闭
    await w.findAll("button").find((b) => b.text() === "查看")!.trigger("click");
    await w.find("button.x").trigger("click");
    expect(w.find(".mask").exists()).toBe(false);
    // 重新打开，测关闭按钮
    await w.findAll("button").find((b) => b.text() === "查看")!.trigger("click");
    await w.findAll("button").find((b) => b.text() === "关闭")!.trigger("click");
    expect(w.find(".mask").exists()).toBe(false);
    // 重新打开，测 mask self 关闭
    await w.findAll("button").find((b) => b.text() === "查看")!.trigger("click");
    await w.find(".mask").trigger("click");
    expect(w.find(".mask").exists()).toBe(false);
  });

  it("导出按钮仅在有记录/解锁时显示", () => {
    const store = useAppStore();
    const w0 = mount(HistoryView);
    expect(w0.findAll("button").some((b) => b.text().includes("加密导出"))).toBe(false);
    store.history = [item()];
    store.unlocked = true;
    const w = mount(HistoryView);
    expect(w.findAll("button").some((b) => b.text().includes("加密导出"))).toBe(true);
    expect(w.findAll("button").some((b) => b.text().includes("加密导入"))).toBe(true);
  });
});
