// 唯一 Pinia store：解锁/模型/优化/迭代/对比/历史编排（docs/02 第 2 节）
import { defineStore } from "pinia";
import type { CompareResult, HistoryItem, Iteration, ModelConfig, TabName, VaultData } from "../types";
import { decryptVault, eraseVault, hasVault, loadRaw, saveVault } from "../services/storage";
import { deriveKey } from "../services/crypto";
import { chat, LlmError } from "../services/llm";
import { buildCompareMessages, buildIterateMessages, buildOptimizeMessages } from "../services/optimizer";
import { OPTIMIZE_RULES } from "../constants/templates";

const HISTORY_LIMIT = 200;

function uid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

export type ToastKind = "info" | "success" | "error";

interface Toast { kind: ToastKind; text: string; id: number }

export const useAppStore = defineStore("app", {
  state: () => ({
    // 解锁与加密
    vaultExists: hasVault(),
    unlocked: false,
    _key: null as CryptoKey | null,
    _salt: "",
    // 模型
    models: [] as ModelConfig[],
    defaultModelId: "",
    activeModelId: "",
    demoMode: false,
    // 优化主区
    tab: "optimize" as TabName,
    input: "",
    ruleId: OPTIMIZE_RULES[0].id,
    optimized: "",
    currentHistoryId: "",
    iterations: [] as Iteration[],
    phase: "idle" as "idle" | "streaming" | "iterating" | "done" | "error",
    errorText: "",
    abortCtrl: null as AbortController | null,
    // 历史
    history: [] as HistoryItem[],
    // 对比
    compareOpen: false,
    compareBusy: false,
    compareResult: null as CompareResult | null,
    // 设置
    settingsOpen: false,
    // toast
    toasts: [] as Toast[]
  }),

  getters: {
    activeModel(state): ModelConfig | null {
      if (state.demoMode) {
        return {
          id: "demo",
          name: "演示模型",
          baseURL: "",
          apiKey: "demo",
          modelId: "demo",
          createdAt: 0
        };
      }
      return state.models.find((m) => m.id === state.activeModelId) ?? state.models.find((m) => m.id === state.defaultModelId) ?? state.models[0] ?? null;
    },
    ruleName(): string {
      const rule = OPTIMIZE_RULES.find((r) => r.id === this.ruleId);
      return rule?.name ?? "";
    }
  },

  actions: {
    // ---------- toast ----------
    toast(kind: ToastKind, text: string) {
      const id = Date.now() + Math.random();
      this.toasts.push({ kind, text, id });
      setTimeout(() => {
        this.toasts = this.toasts.filter((t) => t.id !== id);
      }, 2500);
    },

    // ---------- 解锁 / Vault（docs/06 第 2 节） ----------
    async createVault(passphrase: string) {
      const saltBuf = new Uint8Array(16);
      crypto.getRandomValues(saltBuf);
      const key = await deriveKey(passphrase, saltBuf);
      let saltBin = "";
      for (let i = 0; i < saltBuf.length; i++) {
        saltBin += String.fromCharCode(saltBuf[i]);
      }
      const salt = btoa(saltBin);
      this._key = key;
      this._salt = salt;
      const empty: VaultData = { version: 1, models: [], history: [] };
      await saveVault(empty, key, salt);
      this.vaultExists = true;
      this.unlocked = true;
      this.toast("success", "已创建加密保险库");
    },

    async unlockVault(passphrase: string) {
      const env = loadRaw();
      if (!env) throw new Error("NoVault");
      const saltBuf = Uint8Array.from(atob(env.salt), (c) => c.charCodeAt(0));
      const key = await deriveKey(passphrase, saltBuf);
      const data = await decryptVault(env, key);
      this._key = key;
      this._salt = env.salt;
      this.models = data.models;
      this.history = data.history;
      this.defaultModelId = data.models[0]?.id ?? "";
      this.activeModelId = data.models[0]?.id ?? "";
      this.unlocked = true;
    },

    lock() {
      this.unlocked = false;
      this._key = null;
      this.models = [];
      this.history = [];
      this.toast("info", "已锁定");
    },

    async resetVault() {
      eraseVault();
      this.vaultExists = hasVault();
      this.unlocked = false;
      this._key = null;
      this.models = [];
      this.history = [];
    },

    async persist() {
      if (!this._key || !this._salt) return;
      const data: VaultData = { version: 1, models: this.models, history: this.history };
      await saveVault(data, this._key, this._salt);
    },

    // ---------- 模型管理（F-04） ----------
    async addModel(model: Omit<ModelConfig, "id" | "createdAt">) {
      this.models.push({ ...model, id: uid(), createdAt: Date.now() });
      if (!this.defaultModelId) this.defaultModelId = this.models[0].id;
      if (!this.activeModelId) this.activeModelId = this.defaultModelId;
      await this.persist();
      this.toast("success", "模型已保存");
    },

    async removeModel(id: string) {
      this.models = this.models.filter((m) => m.id !== id);
      if (this.defaultModelId === id) this.defaultModelId = this.models[0]?.id ?? "";
      if (this.activeModelId === id) this.activeModelId = this.defaultModelId;
      await this.persist();
    },

    async setDefaultModel(id: string) {
      this.defaultModelId = id;
      this.activeModelId = id;
      await this.persist();
    },

    // ---------- 优化（F-01/F-10） ----------
    async startOptimize() {
      const model = this.activeModel;
      if (!this.input.trim()) {
        this.toast("error", "请先输入提示词");
        return;
      }
      if (!model) {
        this.toast("error", "请先在模型设置中配置模型，或开启演示模式");
        return;
      }
      this.optimized = "";
      this.iterations = [];
      this.currentHistoryId = "";
      this.phase = "streaming";
      this.errorText = "";
      this.abortCtrl = new AbortController();
      try {
        const messages = buildOptimizeMessages(this.ruleId, this.input);
        const result = await chat(model, messages, {
          signal: this.abortCtrl.signal,
          onDelta: (c) => {
            this.optimized += c;
          }
        });
        this.phase = "done";
        await this.saveHistoryEntry(result);
        this.toast("success", "优化完成");
      } catch (e) {
        if ((e as Error).name === "AbortError") {
          this.phase = this.optimized ? "done" : "idle";
          this.toast("info", "已中断");
        } else {
          this.phase = "error";
          this.errorText = (e as LlmError).message ?? String(e);
        }
      }
    },

    stopStreaming() {
      this.abortCtrl?.abort();
    },

    async saveHistoryEntry(latestResult: string) {
      const item: HistoryItem = {
        id: uid(),
        original: this.input,
        optimized: latestResult,
        ruleId: this.ruleId,
        modelId: this.activeModel?.id ?? "",
        iterations: [...this.iterations],
        createdAt: Date.now()
      };
      this.currentHistoryId = item.id;
      this.history.unshift(item);
      if (this.history.length > HISTORY_LIMIT) {
        this.history = this.history.slice(0, HISTORY_LIMIT);
      }
      await this.persist();
    },

    // ---------- 迭代（F-02） ----------
    async iterate(requirement: string) {
      const model = this.activeModel;
      if (!this.optimized.trim()) {
        this.toast("error", "还没有可迭代的结果");
        return;
      }
      if (!requirement.trim()) {
        this.toast("error", "请输入迭代需求");
        return;
      }
      if (!model) {
        this.toast("error", "请先配置模型或开启演示模式");
        return;
      }
      this.phase = "iterating";
      this.errorText = "";
      const baseResult = this.optimized;
      const round = this.iterations.length + 1;
      let streamBuf = "";
      this.abortCtrl = new AbortController();
      try {
        const messages = buildIterateMessages(baseResult, requirement);
        const result = await chat(model, messages, {
          signal: this.abortCtrl.signal,
          onDelta: (c) => {
            streamBuf += c;
            this.optimized = baseResult + "\n\n【第 " + round + " 轮迭代中】\n" + streamBuf;
          }
        });
        this.iterations.push({ requirement, result, at: Date.now() });
        this.optimized = result;
        this.phase = "done";
        const idx = this.history.findIndex((h) => h.id === this.currentHistoryId);
        if (idx >= 0) {
          this.history[idx].optimized = result;
          this.history[idx].iterations = [...this.iterations];
        }
        await this.persist();
        this.toast("success", "第 " + round + " 轮迭代完成");
      } catch (e) {
        if ((e as Error).name === "AbortError") {
          this.phase = "done";
          this.toast("info", "已中断");
        } else {
          this.phase = "error";
          this.errorText = (e as LlmError).message ?? String(e);
        }
      }
    },

    // ---------- 对比（F-03） ----------
    async runCompare(testInput: string) {
      const model = this.activeModel;
      if (!testInput.trim()) {
        this.toast("error", "请输入测试问题");
        return;
      }
      if (!this.input.trim() || !this.optimized.trim()) {
        this.toast("error", "需要先完成一次优化才能对比");
        return;
      }
      if (!model) {
        this.toast("error", "请先配置模型或开启演示模式");
        return;
      }
      this.compareBusy = true;
      this.compareResult = { originalAnswer: "", optimizedAnswer: "" };
      const run = async (promptText: string) =>
        chat(model, buildCompareMessages(promptText, testInput), {});
      const [a, b] = await Promise.allSettled([
        run(this.input),
        run(this.optimized)
      ]);
      const result: CompareResult = { originalAnswer: "", optimizedAnswer: "" };
      if (a.status === "fulfilled") {
        result.originalAnswer = a.value;
      } else {
        result.errorA = (a.reason as Error).message;
      }
      if (b.status === "fulfilled") {
        result.optimizedAnswer = b.value;
      } else {
        result.errorB = (b.reason as Error).message;
      }
      this.compareResult = result;
      this.compareBusy = false;
    },

    // ---------- 历史（F-06） ----------
    async restoreHistory(id: string) {
      const item = this.history.find((h) => h.id === id);
      if (!item) return;
      this.input = item.original;
      this.optimized = item.optimized;
      this.ruleId = item.ruleId;
      this.iterations = [...item.iterations];
      this.currentHistoryId = item.id;
      this.phase = "done";
      this.tab = "optimize";
      this.toast("info", "已恢复该条记录");
    },

    async deleteHistory(id: string) {
      this.history = this.history.filter((h) => h.id !== id);
      await this.persist();
    },

    async clearHistory() {
      this.history = [];
      await this.persist();
      this.toast("success", "历史已清空");
    },

    // ---------- 视图 ----------
    openSettings() {
      this.settingsOpen = true;
    },
    closeSettings() {
      this.settingsOpen = false;
    },
    openCompare() {
      this.compareOpen = true;
    },
    closeCompare() {
      this.compareOpen = false;
      this.compareResult = null;
    }
  }
});
