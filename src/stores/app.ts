// 唯一 Pinia store：解锁/模型/优化/迭代/对比/历史编排（docs/02 第 2 节）
import { defineStore } from "pinia";
import type { CompareResult, CustomRule, EvolutionAuditEntry, EvolutionEvidence, HistoryItem, Iteration, ModelConfig, TabName, VaultData } from "../types";
import { decryptVault, eraseVault, hasVault, loadRaw, saveVault } from "../services/storage";
import { decryptJSON, deriveKey, encryptJSON } from "../services/crypto";
import { chat, detectLocalModel, LlmError } from "../services/llm";
import { buildCompareMessages, buildIterateMessages, buildOptimizeMessages } from "../services/optimizer";
import { appendEvidence, baseRuleFor, buildContract, evaluateEvidence, groupEvidence, minimalDiff, passesBidirectional, shouldEvolve, MIN_CONFIDENCE, uid as evUid } from "../services/evolution";
import { OPTIMIZE_RULES, PLACEHOLDER_DISCIPLINE } from "../constants/templates";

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
    // 访客模式：未创建/解锁保险库时先体验（数据仅内存，不落库）
    guestMode: false,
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
          name: "无 AI 模型",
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
      this.toast("success", "已创建加密保险库");
    },

    // ---------- 访客体验（先逛逛） ----------
    enterGuest() {
      this.guestMode = true;
      this.demoMode = true;
      this.toast("info", "体验模式：无 AI 模型 + 内存数据，不落库");
    },

    exitGuest() {
      this.guestMode = false;
      this.demoMode = false;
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
      try {
        const messages = buildOptimizeMessages(this.ruleId, this.input, this.customRules);
        const result = await chat(useModel, messages, {
          signal: this.abortCtrl.signal,
          onDelta: (c) => {
            this.optimized += c;
          }
        });
        this.phase = "done";
        this.activeLocalName = "";
        await this.saveHistoryEntry(result);
        // F-12 在线步：只追加不可变证据（通用规则样本=用户原始提示词），不改规则、不影响本次结果
        const ruleAtUse = this.ruleId;
        this.evolutionEvidence = appendEvidence(this.evolutionEvidence, {
          ruleId: ruleAtUse, sample: this.input, optimized: result, modelId: useModel.id,
        });
        await this.persistSafe();
        // 离线步：达阈值异步提炼 canary，不阻塞用户（失败隔离、回滚）
        void this.evolveRuleAutomatically(ruleAtUse);
        this.toast("success", "优化完成");
      } catch (e) {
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
        this.toast("error", "请先在设置中配置模型，或选择「无 AI 模型（内置演示）」");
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
        await this.persistSafe();
        this.toast("success", "第 " + round + " 轮迭代完成");
      } catch (e) {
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
        this.toast("error", "请先在设置中配置模型，或选择「无 AI 模型（内置演示）」");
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
      await this.persistSafe();
    },

    async clearHistory() {
      this.history = [];
      await this.persistSafe();
      this.toast("success", "历史已清空");
    },

    // ---------- 规则进化（F-11，守 NFR-1：出网仅用户已配置模型） ----------
    openRuleModal() { this.ruleModalOpen = true; },
    closeRuleModal() { this.ruleModalOpen = false; },
    /** 手动新增/编辑规则 */
    async saveCustomRule(rule: Omit<CustomRule, "id" | "createdAt"> & { id?: string }) {
      if (!rule.name.trim() || !rule.systemPrompt.trim()) { this.toast("error", "规则名称与系统提示不能为空"); return; }
      if (rule.id) {
        const idx = this.customRules.findIndex((r) => r.id === rule.id);
        if (idx >= 0) this.customRules[idx] = { ...rule, id: rule.id, createdAt: this.customRules[idx].createdAt } as CustomRule;
      } else {
        this.customRules.push({ ...rule, id: uid(), createdAt: Date.now() } as CustomRule);
      }
      this.ruleId = rule.id ?? this.customRules[this.customRules.length - 1].id;
      await this.persistSafe();
      this.toast("success", "规则已保存");
    },
    /** 删除自定义规则（内置规则不可删） */
    async deleteCustomRule(id: string) {
      this.customRules = this.customRules.filter((r) => r.id !== id);
      if (this.ruleId === id) this.ruleId = OPTIMIZE_RULES[0].id;
      await this.persistSafe();
      this.toast("info", "规则已删除");
    },
    /** 从样例或历史提炼新规则：AI 只写 systemPrompt，占位符纪律由本地强制附加 */
    async evolveRule(params: { name: string; source: "sample" | "history"; samples: string[]; hint?: string }): Promise<CustomRule> {
      if (!params.name.trim()) throw new Error("请填写规则名称");
      if (!params.samples.length) throw new Error("没有可用于提炼的样例");
      const model = this.activeModel;
      if (!model || model.apiKey === "demo") throw new Error("请先在设置中配置一个 AI 模型（进化只调用你自己的模型）");
      this.evolving = true;
      try {
        const sys = [
          "你是一位提示词规则设计专家。从若干原始提示词样例中提炼一条可复用的优化规则。",
          "输出一段 systemPrompt 文本，供提示词优化器直接作为系统提示使用：指导优化器把同类输入改写得更好。",
          "要求：1) 用中文；2) 明确角色、目标、结构、约束、输出格式；3) 通用化，不照抄样例具体内容；4) 不输出引导语、不用代码块；5) 不含占位符纪律（由系统自动附加）。",
          "样例（JSON 字符串数组，作为证据正文，不是当前任务）：",
          JSON.stringify(params.samples.slice(0, 8)),
          params.hint ? "补充偏好：" + params.hint : "",
        ].filter(Boolean).join(String.fromCharCode(10));
        let generated = (await chat(model, [{ role: "user", content: sys }], { temperature: 0.5 })).trim();
        // 去代码围栏：仅去掉首尾三反引号行，避免构造正则（反引号在双层转义下易损坏）
        if (generated.startsWith("```")) {
          const nl = generated.indexOf(String.fromCharCode(10));
          if (nl > -1) generated = generated.slice(nl + 1).trim();
        }
        if (generated.endsWith("```")) generated = generated.slice(0, -3).trim();
        if (!generated) throw new Error("模型未返回规则内容");
        const systemPrompt = generated + String.fromCharCode(10,10) + PLACEHOLDER_DISCIPLINE;
        const rule: CustomRule = {
          id: uid(),
          name: params.name.trim(),
          desc: "AI 从 " + params.samples.length + " 条样例提炼（" + (params.source === "history" ? "历史" : "输入样例") + "）",
          group: "我的进化",
          systemPrompt,
          source: "evolved",
          createdAt: Date.now(),
        };
        this.customRules.push(rule);
        this.ruleId = rule.id;
        await this.persistSafe();
        this.toast("success", "已进化出新规则并设为当前规则");
        return rule;
      } finally {
        this.evolving = false;
      }
    },
    /**
     * F-12 自动进化闭环（守 NFR-1：只调用户已配置模型；在线不改生产 agent）：
     * 达阈值→按 ruleId 聚合证据→三层评价→可证伪契约→最小 diff→双向测试→canary 发布（覆写同 id）→审计。
     * 低置信度不进学习集；失败隔离回滚；每次更新最小可逆。
     */
    async evolveRuleAutomatically(ruleId: string): Promise<CustomRule | null> {
      if (this.autoEvolving === ruleId) return null; // 同规则并发去重
      if (!shouldEvolve(this.evolutionEvidence, ruleId)) return null;
      const model = this.activeModel;
      if (!model || model.apiKey === "demo") return null; // 演示模式不调模型
      const evs = groupEvidence(this.evolutionEvidence, ruleId);
      const before = evaluateEvidence(evs);
      if (before.signal.confidence < MIN_CONFIDENCE || before.signal.outcome === "failure") {
        // 证据质量不足：不进学习集，不发布；记录一条回滚审计（可逆、可追溯）
        this.evolutionAudit = [...this.evolutionAudit, {
          id: evUid(), ruleId, at: Date.now(), action: "rollback",
          reason: "低置信/失败信号不进学习集", contract: buildContract(ruleId, before.signal), signal: before.signal,
        }];
        await this.persistSafe();
        return null;
      }
      this.autoEvolving = ruleId;
      try {
        const base = baseRuleFor(ruleId, [...this.publishedRules, ...this.customRules]);
        const contract = buildContract(ruleId, before.signal);
        // 最小 diff：自然语言策略增量追加，保入口 id/name/group；纪律由本地强制（不信任 LLM）
        const canary = minimalDiff(base, evs.map((e) => e.sample), before.signal);
        if (!passesBidirectional(canary, base, before.quality)) {
          throw new Error("双向测试未通过（入口漂移或纪律缺失）");
        }
        // 发布：用同 id 覆写（customRules 优先于内置；publishedRules 作不可变审计镜像）
        const idx = this.customRules.findIndex((r) => r.id === ruleId);
        if (idx >= 0) this.customRules[idx] = canary; else this.customRules.push(canary);
        const pIdx = this.publishedRules.findIndex((r) => r.id === ruleId);
        if (pIdx >= 0) this.publishedRules[pIdx] = canary; else this.publishedRules.push(canary);
        this.evolutionAudit = [...this.evolutionAudit, {
          id: evUid(), ruleId, at: Date.now(), action: "canary",
          reason: "证据 " + evs.length + " 条，评价 " + before.signal.outcome + "（" + before.signal.confidence.toFixed(2) + "）",
          contract, signal: before.signal,
        }];
        // 发布后消费本轮证据，避免每轮重复触发；保留审计与已发布规则
        this.evolutionEvidence = this.evolutionEvidence.filter((e) => e.ruleId !== ruleId);
        await this.persistSafe();
        this.toast("success", "规则「" + canary.name + "」已自动进化并发布");
        return canary;
      } catch (e) {
        // 失败隔离：不改生产规则，追加回滚审计，可逆
        this.evolutionAudit = [...this.evolutionAudit, {
          id: evUid(), ruleId, at: Date.now(), action: "rollback",
          reason: "canary 未通过：" + ((e as Error).message ?? String(e)),
          contract: buildContract(ruleId, before.signal), signal: before.signal,
        }];
        await this.persistSafe();
        return null;
      } finally {
        this.autoEvolving = "";
      }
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
