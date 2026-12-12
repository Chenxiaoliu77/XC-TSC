// tests/domain-a11y.test.ts — F-11/F-12 规则域未覆盖分支 + 弹窗无障碍焦点陷阱
// 真 Pinia store + 可控 node:http SSE 假服务 + @vue/test-utils 挂载，不 vi.mock 生产模块。
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { setActivePinia, createPinia } from "pinia";
import { defineComponent, h, ref, nextTick } from "vue";
import { mount } from "@vue/test-utils";
import { useAppStore } from "../src/stores/app";
import { useDialogA11y } from "../src/composables/useDialogA11y";
import { EVOLUTION_THRESHOLD } from "../src/services/evolution";
import { OPTIMIZE_RULES } from "../src/constants/templates";
import type { CustomRule, EvolutionEvidence, ModelConfig } from "../src/types";

const FENCE = String.fromCharCode(96).repeat(3);
const mem = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  },
  configurable: true,
});

let evolveReply = "";
let server: Server;
let baseURL = "";
beforeAll(async () => {
  server = createServer((req, res) => {
    req.on("data", () => {});
    req.on("end", () => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write("data: " + JSON.stringify({ choices: [{ delta: { content: evolveReply } }] }) + "\n\n");
      res.write("data: [DONE]\n\n");
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseURL = "http://127.0.0.1:" + port + "/v1";
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { setActivePinia(createPinia()); mem.clear(); evolveReply = ""; });

async function addFakeModel(s: ReturnType<typeof useAppStore>) {
  await s.addModel({ name: "M", baseURL, apiKey: "sk-fake", modelId: "m-test" } as Omit<ModelConfig, "id" | "createdAt">);
}
function fillEvidence(s: ReturnType<typeof useAppStore>, ruleId: string, n: number) {
  s.evolutionEvidence = Array.from({ length: n }, (_, i): EvolutionEvidence => ({
    id: "ev-" + i, createdAt: Date.now(), ruleId,
    sample: "写 {{city}} 攻略 " + i,
    optimized: "# 角色\n## 目标\n逐字保留 {{city}}，结构化第 " + i + " 条。",
    modelId: "m-test", outcome: "unknown", source: "optimize",
    weakTruth: { placeholderPreserved: true, noLeadingGuide: true, noCodeFence: true, source: "local-checks" },
  }));
}
function corruptRule(ruleId: string): CustomRule {
  // 模拟遗留/损坏规则：systemPrompt 缺失，逼 minimalDiff 抛错进入 catch 分支
  return { id: ruleId, name: "损坏", desc: "", group: "我的进化", systemPrompt: undefined as unknown as string, source: "manual", createdAt: 1 };
}

describe("规则域层未覆盖分支（F-11/F-12）", () => {
  it("openRuleModal / closeRuleModal 切换弹窗状态", () => {
    const s = useAppStore();
    expect(s.ruleModalOpen).toBe(false);
    s.openRuleModal();
    expect(s.ruleModalOpen).toBe(true);
    s.closeRuleModal();
    expect(s.ruleModalOpen).toBe(false);
  });

  it("saveCustomRule 编辑已有规则：保留 createdAt、更新内容、不新增", async () => {
    const s = useAppStore();
    await s.saveCustomRule({ name: "原名", group: "我的进化", desc: "d1", systemPrompt: "SYS-1", source: "manual" });
    const id = s.customRules[0].id;
    const createdAt = s.customRules[0].createdAt;
    await s.saveCustomRule({ id, name: "改名", group: "我的进化", desc: "d2", systemPrompt: "SYS-2", source: "manual" });
    expect(s.customRules.length).toBe(1);
    expect(s.customRules[0].name).toBe("改名");
    expect(s.customRules[0].systemPrompt).toBe("SYS-2");
    expect(s.customRules[0].createdAt).toBe(createdAt);
    expect(s.ruleId).toBe(id);
  });

  it("evolveRule 模型返回代码围栏时被清洗，仍附加占位符纪律", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    evolveReply = FENCE + "text\n你是一位规则专家，按角色→目标→结构→输出格式改写。\n" + FENCE;
    const rule = await s.evolveRule({ name: "围栏清洗", source: "sample", samples: ["写 {{city}}"] });
    expect(rule.systemPrompt).toContain("你是一位规则专家");
    expect(rule.systemPrompt).toContain("占位符纪律");
    expect(rule.systemPrompt).not.toContain(FENCE);
  });

  it("自动进化 catch 重试：可恢复失败使 retries 0→1，不写审计", async () => {
    vi.useFakeTimers();
    try {
      const s = useAppStore();
      await addFakeModel(s);
      const rid = OPTIMIZE_RULES[0].id;
      fillEvidence(s, rid, EVOLUTION_THRESHOLD);
      s.evolutionRetries[rid] = 0;
      s.customRules.push(corruptRule(rid));
      const r = await s.evolveRuleAutomatically(rid);
      expect(r).toBeNull();
      expect(s.evolutionRetries[rid]).toBe(1);
      expect(s.autoEvolving).toBe("");
      expect(s.evolutionAudit.length).toBe(0);
      expect(s.evolutionEvidence.length).toBe(EVOLUTION_THRESHOLD);
      vi.clearAllTimers();
    } finally { vi.useRealTimers(); }
  });

  it("自动进化重试超限跳过：retries 2→3→0 写 skip 审计并清理残余证据", async () => {
    const s = useAppStore();
    await addFakeModel(s);
    const rid = OPTIMIZE_RULES[0].id;
    fillEvidence(s, rid, EVOLUTION_THRESHOLD);
    s.evolutionRetries[rid] = 2;
    s.customRules.push(corruptRule(rid));
    const r = await s.evolveRuleAutomatically(rid);
    expect(r).toBeNull();
    expect(s.evolutionRetries[rid]).toBe(0);
    expect(s.evolutionAudit.length).toBe(1);
    expect(s.evolutionAudit[0].action).toBe("skip");
    expect(s.evolutionAudit[0].reason).toContain("重试 3 次");
    expect(s.evolutionEvidence.filter((ev) => ev.ruleId === rid)).toHaveLength(0);
    expect(s.autoEvolving).toBe("");
  });
});

describe("弹窗无障碍 useDialogA11y", () => {
  const origDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
  beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, "offsetParent", {
      configurable: true, get() { return this.parentElement; },
    });
  });
  afterAll(() => {
    if (origDesc) Object.defineProperty(HTMLElement.prototype, "offsetParent", origDesc);
  });

  function makeDialog(onClose: () => void) {
    return defineComponent({
      setup() {
        const modal = ref<HTMLElement | null>(null);
        useDialogA11y(modal, onClose);
        return () => h("div", { ref: modal, role: "dialog", "aria-modal": "true", tabindex: "-1" }, [
          h("button", { "data-test": "first" }, "第一个"),
          h("input", { "data-test": "mid" }),
          h("button", { "data-test": "last" }, "最后一个"),
        ]);
      },
    });
  }

  it("挂载后聚焦首个可聚焦元素", async () => {
    const w = mount(makeDialog(() => {}), { attachTo: document.body });
    await nextTick();
    expect(document.activeElement?.getAttribute("data-test")).toBe("first");
    w.unmount();
  });

  it("Esc 触发关闭，卸载后焦点归还触发前元素", async () => {
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    trigger.focus();
    let closed = 0;
    const w = mount(makeDialog(() => { closed++; }), { attachTo: document.body });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(closed).toBe(1);
    w.unmount();
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });

  it("Tab：弹窗内无可聚焦元素时 preventDefault 并安全返回（不抛错）", async () => {
    const NoFocus = defineComponent({
      setup() {
        const modal = ref<HTMLElement | null>(null);
        useDialogA11y(modal, () => {});
        // 只有 tabindex=-1 的容器自身，没有可聚焦子元素
        return () => h("div", { ref: modal, role: "dialog", tabindex: "-1" }, [h("p", "纯文本，无焦点元素")]);
      },
    });
    const w = mount(NoFocus, { attachTo: document.body });
    await nextTick();
    const evt = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);
    w.unmount();
  });

  it("Esc 且 modal 已卸载：不影响关闭回调计数", async () => {
    let closed = 0;
    const w = mount(makeDialog(() => { closed++; }), { attachTo: document.body });
    await nextTick();
    w.unmount();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(closed).toBe(0);
  });

  it("focusFirst：modal 引用为空时安全返回（不抛错）", async () => {
    const NullModal = defineComponent({
      setup() {
        const modal = ref<HTMLElement | null>(null);
        useDialogA11y(modal, () => {});
        return () => h("div", "无 ref 容器");
      },
    });
    const w = mount(NullModal, { attachTo: document.body });
    await nextTick();
    expect(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))).not.toThrow();
    w.unmount();
  });

  it("Tab 焦点陷阱：末尾回第一、开头 Shift+Tab 到末尾", async () => {
    const w = mount(makeDialog(() => {}), { attachTo: document.body });
    await nextTick();
    const first = w.find("[data-test=first]").element as HTMLElement;
    const last = w.find("[data-test=last]").element as HTMLElement;
    last.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
    first.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(last);
    w.unmount();
  });
});
