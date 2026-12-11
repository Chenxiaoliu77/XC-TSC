// 唯一 Pinia store：解锁/模型/优化/迭代/对比/历史编排（docs/02 第 2 节）
import { defineStore } from "pinia";
import type { CompareResult, CustomRule, EvolutionAuditEntry, EvolutionEvidence, HistoryItem, Iteration, ModelConfig, TabName, VaultData } from "../types";
import { decryptVault, eraseVault, hasVault, loadRaw, saveVault, vaultSizeBytes } from "../services/storage";
import { clearGuestSession, restoreGuestSession, saveGuestSession } from "../services/guestSession";
import { probeProxy } from "../services/proxyChat";
import { decryptJSON, deriveKey, encryptJSON } from "../services/crypto";
import { chat, detectLocalModel, LlmError } from "../services/llm";
import { buildCompareMessages, buildIterateMessages, buildOptimizeMessages } from "../services/optimizer";
import { appendEvidence } from "../services/evolution";
import { OPTIMIZE_RULES } from "../constants/templates";
import { uid } from "../utils/id";
import { createFrameWriter } from "../utils/frameWriter";
import { ruleDomain } from "./domains/rules";

const HISTORY_LIMIT = 200;

export type ToastKind = "info" | "success" | "error";

interface Toast { kind: ToastKind; text: string; id: number }

export const useAppStore = defineStore("app", {
  state: () => ({
    // 解锁与加密
    vaultExists: hasVault(),
    unlocked: false,
    // 访客模式：未创建/解锁保险库时先体验（数据仅内存，不落库）
    guestMode: false,
    // 访客草稿已从 sessionStorage 恢复（刷新不丢，关标签即清）
    guestRestored: false,
    // 代理就绪态：null=未探测/无法判断，true=就绪，false=不可用（回退演示）
    proxyReady: null as boolean | null,
    // 对比测试中断控制器（P3）
    compareAbort: null as AbortController | null,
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
    detecting: false,
    // 界面主题（localStorage 持久化，非敏感数据不进 Vault；docs/00 14.2）
    theme: (typeof localStorage !== "undefined" ? localStorage.getItem("pw-theme") : "") || "default",
    activeLocalName: "",
    abortCtrl: null as AbortController | null,
    // 历史
    history: [] as HistoryItem[],
    // 自定义/进化规则（F-11）
    customRules: [] as CustomRule[],
    evolutionEvidence: [] as EvolutionEvidence[],
    evolutionAudit: [] as EvolutionAuditEntry[],
    publishedRules: [] as CustomRule[],
    ruleModalOpen: false,
    evolving: false,
    autoEvolving: "" as string,
    evolutionRetries: {} as Record<string, number>,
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
          name: "智谱 GLM（免费主力）",
          baseURL: "",
          apiKey: "demo",
          modelId: "demo",
          createdAt: 0
        };
      }
      return state.models.find((m) => m.id === state.activeModelId) ?? state.models.find((m) => m.id === state.defaultModelId) ?? state.models[0] ?? null;
    },
    ruleName(): string {
      const rule = this.customRules.find((r) => r.id === this.ruleId)
        ?? OPTIMIZE_RULES.find((r) => r.id === this.ruleId);
      return rule?.name ?? "";
    },
    evolutionStats(state) {
      return {
        published: state.publishedRules.length,
        audits: state.evolutionAudit.length,
        pendingEvidence: state.evolutionEvidence.length,
        lastAudit: state.evolutionAudit[state.evolutionAudit.length - 1] ?? null,
      };
    },
    /** 本地密文体积（可观测，P2-4） */
    vaultSizeLabel(): string {
      const b = vaultSizeBytes();
      return b < 1024 ? b + " B" : (b / 1024).toFixed(1) + " KB";
    }
  },

  actions: {
    // ---------- 主题 ----------
    setTheme(id: string) {
      this.theme = id;
      if (typeof document !== "undefined") {
        if (id === "default") document.documentElement.removeAttribute("data-theme");
        else document.documentElement.setAttribute("data-theme", id);
      }
      try { localStorage.setItem("pw-theme", id); } catch { /* 隐私模式忽略 */ }
    },

    // ---------- toast ----------
    toast(kind: ToastKind, text: string) {
      // P3-2：同文案 500ms 内去重，避免高频重复提示刷屏
      if (this.toasts.some((t) => t.kind === kind && t.text === text)) return;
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
      const empty: VaultData = { version: 1, models: [], history: [], demoMode: false };
      await saveVault(empty, key, salt);
      this.vaultExists = true;
      this.unlocked = true;
      this.demoMode = false;
      this.guestMode = false;
      this.guestRestored = false;
      clearGuestSession();
      this.toast("success", "已创建加密保险库");
    },

    // ---------- 访客体验（先逛逛） ----------
    enterGuest() {
      this.guestMode = true;
      this.demoMode = true;
      // 访客态不进 Vault，但把界面草稿写进 sessionStorage：刷新不丢，关标签即清
      this.guestRestored = true;
      // 立刻落一份草稿（哪怕为空）：保证刷新后仍在访客态，不被解锁遮罩打断
      this.syncGuestDraft();
      this.toast("info", "智谱 GLM（免费主力）+ 会话级暂存，关标签即清");
    },

    /** 刷新后恢复访客草稿（App 挂载时调用；已解锁 Vault 时不介入） */
    restoreGuestOnBoot() {
      if (this.unlocked || this.guestRestored) return;
      const s = restoreGuestSession();
      if (!s || !s.guestMode) return;
      this.guestMode = true;
      this.demoMode = true;
      this.guestRestored = true;
      this.input = s.input;
      this.optimized = s.optimized;
      if (s.ruleId) this.ruleId = s.ruleId;
      this.iterations = s.iterations;
      this.history = s.history;
      this.phase = s.optimized ? "done" : "idle";
      if (s.history.length) this.toast("info", "已恢复上次会话的 " + s.history.length + " 条记录（关标签即清）");
    },

    /** 启动时静默探测代理就绪态（不阻塞界面，失败静默） */
    async probeProxyOnBoot() {
      const ok = await probeProxy();
      this.proxyReady = ok;
    },

    /** 把访客态当前草稿写回 sessionStorage（仅在 guestMode 生效） */
    syncGuestDraft() {
      if (!this.guestMode) return;
      saveGuestSession({
        guestMode: true,
        input: this.input,
        optimized: this.optimized,
        ruleId: this.ruleId,
        iterations: [...this.iterations],
        history: this.history,
      });
    },

    exitGuest() {
      this.guestMode = false;
      this.demoMode = false;
      this.guestRestored = false;
      clearGuestSession();
      this.optimized = "";
      this.iterations = [];
      this.history = [];
      this.currentHistoryId = "";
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
      this.demoMode = data.demoMode ?? false;
      this.customRules = data.customRules ?? [];
      this.evolutionEvidence = data.evolutionEvidence ?? [];
      this.evolutionAudit = data.evolutionAudit ?? [];
      this.publishedRules = data.publishedRules ?? [];
      this.defaultModelId = data.models[0]?.id ?? "";
      this.activeModelId = data.models[0]?.id ?? "";
      this.unlocked = true;
    },

    lock() {
      this.unlocked = false;
      this._key = null;
      this.models = [];
      this.history = [];
      this.customRules = [];
      this.evolutionEvidence = [];
      this.evolutionAudit = [];
      this.publishedRules = [];
      this.toast("info", "已锁定");
    },

    async resetVault() {
      eraseVault();
      this.vaultExists = hasVault();
      this.unlocked = false;
      this._key = null;
      this.models = [];
      this.history = [];
      this.customRules = [];
      this.evolutionEvidence = [];
      this.evolutionAudit = [];
      this.publishedRules = [];
    },

    async persist() {
      if (!this._key || !this._salt) return;
      const data: VaultData = { version: 1, models: this.models, history: this.history, demoMode: this.demoMode, customRules: this.customRules, evolutionEvidence: this.evolutionEvidence, evolutionAudit: this.evolutionAudit, publishedRules: this.publishedRules };
      await saveVault(data, this._key, this._salt);
    },

    /** 落库容错包装（P2）：失败 toast，不冒泡打断主流程 */
    async persistSafe() {
      try {
        await this.persist();
      } catch (e) {
        this.toast("error", "本地保存失败：" + ((e as Error).message ?? String(e)));
      }
    },

    /** 加密导出全量数据（历史+模型配置）：用当前解锁口令派生的 key 加密，口令不同不可解（docs/09 v1.3） */
    async exportEncrypted(): Promise<string> {
      if (!this._key) throw new Error("Locked");
      if (!this._salt) throw new Error("Locked");
      const data: VaultData = { version: 1, models: this.models, history: this.history, demoMode: this.demoMode, customRules: this.customRules, evolutionEvidence: this.evolutionEvidence, evolutionAudit: this.evolutionAudit, publishedRules: this.publishedRules };
      const payload = await encryptJSON(data, this._key);
      return JSON.stringify({ format: "pwenc", version: 1, salt: this._salt, payload }, null, 2);
    },

    /** 导入加密备份：用当前解锁口令解密，成功后合并历史（按 id 去重）与模型（按 id 去重）并落库 */
    async importEncrypted(text: string): Promise<{ models: number; history: number; rules: number }> {
      if (!this._key) throw new Error("Locked");
      const box = JSON.parse(text) as { format: string; version: number; salt?: string; payload: Parameters<typeof decryptJSON>[0] };
      if (box.format !== "pwenc") throw new Error("BadFormat");
      if (box.salt && this._salt && box.salt !== this._salt) throw new Error("SaltMismatch");
      const data = await decryptJSON<VaultData>(box.payload, this._key);
      if (!data || !Array.isArray(data.history)) throw new Error("BadPayload");
      const histIds = new Set(this.history.map((h) => h.id));
      const modelIds = new Set(this.models.map((m) => m.id));
      let nh = 0, nm = 0, nr = 0;
      for (const h of data.history) if (!histIds.has(h.id)) { this.history.push(h); histIds.add(h.id); nh++; }
      if (this.history.length > HISTORY_LIMIT) this.history = this.history.slice(-HISTORY_LIMIT);
      for (const m of data.models ?? []) if (!modelIds.has(m.id)) { this.models.push(m); modelIds.add(m.id); nm++; }
      const ruleIds = new Set(this.customRules.map((r) => r.id));
      for (const r of data.customRules ?? []) if (!ruleIds.has(r.id)) { this.customRules.push(r); ruleIds.add(r.id); nr++; }
      for (const e of data.evolutionEvidence ?? []) if (!this.evolutionEvidence.some((x) => x.id === e.id)) this.evolutionEvidence.push(e);
      for (const a of data.evolutionAudit ?? []) if (!this.evolutionAudit.some((x) => x.id === a.id)) this.evolutionAudit.push(a);
      const pubIds = new Set(this.publishedRules.map((r) => r.id));
      for (const r of data.publishedRules ?? []) if (!pubIds.has(r.id)) { this.publishedRules.push(r); pubIds.add(r.id); }
      await this.persistSafe();
      return { models: nm, history: nh, rules: nr };
    },

    /** 连通性测试（真实 API 验证准备）：用给定配置发一条最小消息，返回延迟 ms；demo/未配置直接报错 */
    async testConnection(model: ModelConfig): Promise<number> {
      if (!model.apiKey || model.apiKey === "demo") throw new Error("请先填写 API 密钥");
      const t0 = Date.now();
      await chat(model, [{ role: "user", content: "ping，只回复 pong" }]);
      return Date.now() - t0;
    },

    // ---------- 模型管理（F-04） ----------
    async addModel(model: Omit<ModelConfig, "id" | "createdAt">) {
      const created = { ...model, id: uid(), createdAt: Date.now() };
      this.models.push(created);
      if (this.demoMode) {
        // 方案A（守 NFR-1）：演示态保存首个真实模型后立即退出演示并设为默认，
        // 实现「配置一次，之后打开即默认生效、无需再选」。不内置任何出网地址。
        this.demoMode = false;
        this.defaultModelId = created.id;
        this.activeModelId = created.id;
      } else {
        if (!this.defaultModelId) this.defaultModelId = this.models[0].id;
        if (!this.activeModelId) this.activeModelId = this.defaultModelId;
      }
      await this.persistSafe();
      this.toast("success", "模型已保存");
    },

    async removeModel(id: string) {
      this.models = this.models.filter((m) => m.id !== id);
      if (this.defaultModelId === id) this.defaultModelId = this.models[0]?.id ?? "";
      if (this.activeModelId === id) this.activeModelId = this.defaultModelId;
      await this.persistSafe();
    },

    async setDefaultModel(id: string) {
      this.defaultModelId = id;
      this.activeModelId = id;
      await this.persistSafe();
    },

    // ---------- 优化（F-01/F-10） ----------
    async startOptimize() {
      const model = this.activeModel;
      if (!this.input.trim()) {
        this.toast("error", "请先输入提示词");
        return;
      }
      let useModel = model;
      // 无 AI 模型默认状态（含演示模式与未配置模型）：先探测本地模型服务（Ollama/LM Studio），在线即免登录真实优化
      if (!useModel || useModel.apiKey === "demo") {
        this.detecting = true;
        let local: Awaited<ReturnType<typeof detectLocalModel>> = null;
        try {
          local = await detectLocalModel();
        } finally {
          this.detecting = false;
        }
        if (local) {
          useModel = {
            id: "local-auto",
            name: local.kind === "ollama" ? "本地模型（Ollama）" : "本地模型（LM Studio）",
            baseURL: local.baseURL,
            apiKey: "local",
            modelId: local.modelId,
            createdAt: 0
          };
          this.activeLocalName = useModel.name;
          this.toast("info", "检测到本地模型（" + useModel.modelId + "），正在真实优化");
        } else if (!useModel) {
          this.demoMode = true;
          await this.persistSafe();
          useModel = this.activeModel;
          this.toast("info", "未检测到本地模型（Ollama/LM Studio），输出为内置演示文案；配置密钥模型或本地模型后自动真实优化");
        }
      }
      if (!useModel) return; // 理论不可达：无 AI 模型兜底
      this.optimized = "";
      this.iterations = [];
      this.currentHistoryId = "";
      this.phase = "streaming";
      this.errorText = "";
      this.abortCtrl = new AbortController();
      // P2-1：SSE 高频 delta 走 rAF 合帧，每帧一次响应式提交
      let streamed = "";
      const writer = createFrameWriter((chunk) => { streamed += chunk; this.optimized = streamed; });
      try {
        const messages = buildOptimizeMessages(this.ruleId, this.input, this.customRules);
        const result = await chat(useModel, messages, {
          signal: this.abortCtrl.signal,
          onDelta: (c) => writer.push(c)
        });
        writer.flush();
        this.phase = "done";
        this.activeLocalName = "";
        await this.saveHistoryEntry(result);
        // F-12 在线步：只追加不可变证据（通用规则样本=用户原始提示词），不改规则、不影响本次结果
        const ruleAtUse = this.ruleId;
        // P3-3：捕获时计算弱真值（客观检查，非臆造）：原始提示词占位符逐字保留 / 无引导语 / 无代码围栏
        const sample = this.input;
        const keys = [...sample.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1].trim());
        const placeholderPreserved = keys.every((k) => result.includes("{{" + k + "}}") || result.includes("{{ " + k + " }}"));
        const trimmed = result.trim();
        this.evolutionEvidence = appendEvidence(this.evolutionEvidence, {
          ruleId: ruleAtUse, sample, optimized: result, modelId: useModel.id,
          weakTruth: {
            placeholderPreserved,
            noLeadingGuide: !/^(好的|当然|以下是|当然可以|这是)/.test(trimmed),
            noCodeFence: !trimmed.startsWith("```"),
            source: "local-checks",
          },
        });
        await this.persistSafe();
        // 离线步：达阈值异步提炼 canary，不阻塞用户（失败隔离、回滚）
        void this.evolveRuleAutomatically(ruleAtUse);
        this.toast("success", "优化完成");
      } catch (e) {
        writer.flush();
        if ((e as Error).name === "AbortError") {
          this.phase = this.optimized ? "done" : "idle";
          this.toast("info", "已中断");
        } else {
          this.phase = "error";
          this.activeLocalName = "";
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
      this.syncGuestDraft();
      await this.persistSafe();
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
        this.toast("error", "请先在设置中配置模型，或使用默认的「智谱 GLM（免费主力）」");
        return;
      }
      this.phase = "iterating";
      this.errorText = "";
      const baseResult = this.optimized;
      const round = this.iterations.length + 1;
      let streamBuf = "";
      this.abortCtrl = new AbortController();
      const iterWriter = createFrameWriter((chunk) => {
        streamBuf += chunk;
        this.optimized = baseResult + "\n\n【第 " + round + " 轮迭代中】\n" + streamBuf;
      });
      try {
        const messages = buildIterateMessages(baseResult, requirement);
        const result = await chat(model, messages, {
          signal: this.abortCtrl.signal,
          onDelta: (c) => iterWriter.push(c)
        });
        iterWriter.flush();
        this.iterations.push({ requirement, result, at: Date.now() });
        this.optimized = result;
        this.phase = "done";
        const idx = this.history.findIndex((h) => h.id === this.currentHistoryId);
        if (idx >= 0) {
          this.history[idx].optimized = result;
          this.history[idx].iterations = [...this.iterations];
        }
        this.syncGuestDraft();
      await this.persistSafe();
        this.toast("success", "第 " + round + " 轮迭代完成");
      } catch (e) {
        iterWriter.flush();
        if ((e as Error).name === "AbortError") {
          // P1：中断后回滚到迭代前结果，不留「第 N 轮迭代中」半截文本
          this.optimized = baseResult;
          this.phase = "done";
          this.toast("info", "已中断，保留上一轮结果");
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
        this.toast("error", "请先在设置中配置模型，或使用默认的「智谱 GLM（免费主力）」");
        return;
      }
      this.compareBusy = true;
      this.compareAbort = new AbortController();
      const signal = this.compareAbort.signal;
      this.compareResult = { originalAnswer: "", optimizedAnswer: "" };
      const run = async (promptText: string) =>
        chat(model, buildCompareMessages(promptText, testInput), { signal });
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
      this.compareAbort = null;
    },

    stopCompare() {
      this.compareAbort?.abort();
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
      this.syncGuestDraft();
      await this.persistSafe();
    },

    async clearHistory() {
      this.history = [];
      this.syncGuestDraft();
      await this.persistSafe();
      this.toast("success", "历史已清空");
    },

    // 规则进化域（F-11/F-12）委托到独立模块
    ...ruleDomain,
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
