// 规则进化域（F-11 手动进化 / F-12 自动闭环）——从 app.ts 抽出，宿主为 useAppStore。
// 显式 host 接口只声明本域用到的 store 形状，避免与主 store 形成循环类型依赖；
// 方法用 this 参数接收宿主，展开进 defineStore({ actions }) 后 this 由 Pinia 绑定为 store 实例。
import type { CustomRule, EvolutionAuditEntry, EvolutionEvidence, ModelConfig } from "../../types";
import { chat } from "../../services/llm";
import { baseRuleFor, buildContract, evaluateEvidence, groupEvidence, minimalDiff, passesBidirectional, shouldEvolve, MIN_CONFIDENCE } from "../../services/evolution";
import { OPTIMIZE_RULES, PLACEHOLDER_DISCIPLINE } from "../../constants/templates";
import { uid } from "../../utils/id";

export interface RuleDomainHost {
  customRules: CustomRule[];
  evolutionEvidence: EvolutionEvidence[];
  evolutionAudit: EvolutionAuditEntry[];
  publishedRules: CustomRule[];
  ruleId: string;
  ruleModalOpen: boolean;
  evolving: boolean;
  autoEvolving: string;
  evolutionRetries: Record<string, number>;
  readonly activeModel: ModelConfig | null;
  toast(kind: "info" | "success" | "error", text: string): void;
  persistSafe(): Promise<void>;
  evolveRuleAutomatically(ruleId: string): Promise<CustomRule | null>;
}

export const ruleDomain = {
  // ---------- 规则进化（F-11，守 NFR-1：出网仅用户已配置模型） ----------
  openRuleModal(this: RuleDomainHost) { this.ruleModalOpen = true; },
  closeRuleModal(this: RuleDomainHost) { this.ruleModalOpen = false; },
  /** 手动新增/编辑规则 */
  async saveCustomRule(this: RuleDomainHost, rule: Omit<CustomRule, "id" | "createdAt"> & { id?: string }) {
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
  async deleteCustomRule(this: RuleDomainHost, id: string) {
    this.customRules = this.customRules.filter((r) => r.id !== id);
    if (this.ruleId === id) this.ruleId = OPTIMIZE_RULES[0].id;
    await this.persistSafe();
    this.toast("info", "规则已删除");
  },
  /** 从样例或历史提炼新规则：AI 只写 systemPrompt，占位符纪律由本地强制附加 */
  async evolveRule(this: RuleDomainHost, params: { name: string; source: "sample" | "history"; samples: string[]; hint?: string }): Promise<CustomRule> {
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
  async evolveRuleAutomatically(this: RuleDomainHost, ruleId: string): Promise<CustomRule | null> {
    if (this.autoEvolving === ruleId) return null; // 同规则并发去重
    if (!shouldEvolve(this.evolutionEvidence, ruleId)) return null;
    const model = this.activeModel;
    if (!model || model.apiKey === "demo") return null; // 演示模式不调模型
    const evs = groupEvidence(this.evolutionEvidence, ruleId);
    const before = evaluateEvidence(evs);
    if (before.signal.confidence < MIN_CONFIDENCE || before.signal.outcome === "failure") {
      this.evolutionAudit = [...this.evolutionAudit, {
        id: uid(), ruleId, at: Date.now(), action: "rollback",
        reason: "低置信/失败信号不进学习集", contract: buildContract(ruleId, before.signal), signal: before.signal,
      }];
      await this.persistSafe();
      return null;
    }
    this.autoEvolving = ruleId;
    try {
      const base = baseRuleFor(ruleId, [...this.publishedRules, ...this.customRules]);
      const contract = buildContract(ruleId, before.signal);
      const canary = minimalDiff(base, evs.map((e) => e.sample), before.signal);
      if (!passesBidirectional(canary, base, before.quality)) {
        throw new Error("双向测试未通过（入口漂移或纪律缺失）");
      }
      const idx = this.customRules.findIndex((r) => r.id === ruleId);
      if (idx >= 0) this.customRules[idx] = canary; else this.customRules.push(canary);
      const pIdx = this.publishedRules.findIndex((r) => r.id === ruleId);
      if (pIdx >= 0) this.publishedRules[pIdx] = canary; else this.publishedRules.push(canary);
      this.evolutionAudit = [...this.evolutionAudit, {
        id: uid(), ruleId, at: Date.now(), action: "canary",
        reason: "证据 " + evs.length + " 条，评价 " + before.signal.outcome + "（" + before.signal.confidence.toFixed(2) + "）",
        contract, signal: before.signal,
      }];
      this.evolutionEvidence = this.evolutionEvidence.filter((e) => e.ruleId !== ruleId);
      this.evolutionRetries = { ...this.evolutionRetries, [ruleId]: 0 };
      await this.persistSafe();
      this.toast("success", "规则「" + canary.name + "」已自动进化并发布");
      return canary;
    } catch (e) {
      // P2-3：失败有限重试（最多 2 次，指数退避由调用侧 setTimeout 承担）；超限才回滚审计
      const tries = (this.evolutionRetries[ruleId] ?? 0) + 1;
      this.evolutionRetries = { ...this.evolutionRetries, [ruleId]: tries };
      if (tries < 3) {
        await this.persistSafe();
        setTimeout(() => { void this.evolveRuleAutomatically(ruleId); }, 300 * tries);
        return null;
      }
      this.evolutionAudit = [...this.evolutionAudit, {
        id: uid(), ruleId, at: Date.now(), action: "skip",
        reason: "canary 未通过（重试 " + tries + " 次）：" + ((e as Error).message ?? String(e)),
        contract: buildContract(ruleId, before.signal), signal: before.signal,
      }];
      // L1: 失败耗尽后清理本规则残余证据并重置重试计数，避免下次优化重复评价、审计单调增长
      this.evolutionEvidence = this.evolutionEvidence.filter((ev) => ev.ruleId !== ruleId);
      this.evolutionRetries = { ...this.evolutionRetries, [ruleId]: 0 };
      await this.persistSafe();
      return null;
    } finally {
      this.autoEvolving = "";
    }
  },
};