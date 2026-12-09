// 自动进化纯逻辑（F-12）：聚合不可变证据→三层评价→可证伪契约→最小 diff→canary。
// 服务层纪律：不 import components/stores，不触网（出网仅由 store 用用户模型 chat）。docs/02 第 4 节
import type { CustomRule, EvolutionContract, EvolutionEvidence, EvolutionSignal } from "../types";
import { OPTIMIZE_RULES, PLACEHOLDER_DISCIPLINE } from "../constants/templates";

export const EVOLUTION_THRESHOLD = 5;
export const EVIDENCE_LIMIT = 200;
export const MIN_CONFIDENCE = 0.6;

export function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

/** 在线步：追加不可变证据（只传新对象，不改原数组/对象） */
export function appendEvidence(
  list: EvolutionEvidence[],
  ev: Omit<EvolutionEvidence, "id" | "createdAt" | "outcome" | "source">,
): EvolutionEvidence[] {
  const next = [...list, { ...ev, id: uid(), createdAt: Date.now(), outcome: "unknown" as const, source: "optimize" as const }];
  return next.length > EVIDENCE_LIMIT ? next.slice(-EVIDENCE_LIMIT) : next;
}

/** 每轮识别 task family / strategy / errors：本应用单一 family=prompt-optimization，按规则分组 */
export function groupEvidence(list: EvolutionEvidence[], ruleId: string): EvolutionEvidence[] {
  return list.filter((e) => e.ruleId === ruleId && e.sample.trim() && e.optimized.trim());
}

/** 三层评价：结果真值优先（无外部真值→unknown 不臆造）→确定性检查→rubric；低置信不进学习集 */
export function evaluateEvidence(evs: EvolutionEvidence[]): { signal: EvolutionSignal; quality: number } {
  const ref = evs.map((e) => e.id).join(",");
  if (!evs.length) {
    return { signal: { outcome: "failure", perDimension: "无可用证据", evidenceRef: "", confidence: 0, failureType: "no-evidence" }, quality: 0 };
  }
  let placeholderOk = 0, noLead = 0, noFence = 0;
  const lead = /^(好的|当然|以下是|当然可以|这是)/;
  for (const e of evs) {
    const keys = [...e.sample.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1].trim());
    const ok = keys.every((k) => e.optimized.includes("{{" + k + "}}") || e.optimized.includes("{{ " + k + " }}"));
    if (ok) placeholderOk++;
    if (!lead.test(e.optimized.trim())) noLead++;
    if (!e.optimized.trim().startsWith("```")) noFence++;
  }
  const n = evs.length;
  const deterministic = (placeholderOk + noLead + noFence) / (3 * n);
  const avgLen = evs.reduce((s, e) => s + e.optimized.length, 0) / n;
  const structured = evs.filter((e) => /[\n]|[：:]|[-•]/.test(e.optimized)).length / n;
  const lengthFit = avgLen >= 20 && avgLen <= 4000 ? 1 : 0.5;
  const quality = Math.min(1, 0.5 * deterministic + 0.3 * structured + 0.2 * lengthFit);
  const confidence = Math.min(1, 0.4 + 0.6 * deterministic);
  const outcome = quality >= 0.75 ? "success" : quality >= 0.5 ? "partial" : "failure";
  const failureType = outcome === "success" ? undefined : deterministic < 0.8 ? "discipline-drift" : "quality-shortfall";
  return {
    signal: {
      outcome,
      perDimension: "真值=unknown(本地无外部真值);确定性=" + deterministic.toFixed(2) + ";rubric=" + quality.toFixed(2),
      evidenceRef: ref,
      confidence,
      failureType,
    },
    quality,
  };
}

/** 可证伪变更契约：失败/部分成功证据→原因→组件→变更→预期修复→可能损害→双向测试 */
export function buildContract(ruleId: string, signal: EvolutionSignal): EvolutionContract {
  return {
    failureEvidence: signal.evidenceRef || "无直接失败样本",
    inferredCause: signal.failureType ?? "质量未达阈值",
    component: "OptimizeRule.systemPrompt#" + ruleId,
    proposedChange: "基于聚合证据强化结构/占位符纪律（最小追加，不整体重生）",
    expectedFix: "后续优化结果的确定性检查通过率提升",
    possibleHarm: "过度约束导致创意类提示词多样性下降",
    bidirectionalTest: "双向下滑即回滚：确定性通过率或 rubric 低于基线即恢复旧 systemPrompt",
  };
}

/** 载体路由：Prompt/Skill 自然语言策略→最小增量 diff。保入口 id/name/group，只追加一段精炼策略。 */
export function minimalDiff(base: CustomRule, samples: string[], signal: EvolutionSignal): CustomRule {
  const learned = [
    "【自动进化经验 · " + samples.length + " 条证据】",
    "- 同类输入优先采用已验证的结构：角色→目标→约束→输出格式；逐字保留双花括号占位符。",
    "- 避免引导语与代码围栏；若输入含占位符，逐项核对结果中仍完整存在。",
    "- 证据结论：" + signal.outcome + "；置信度 " + signal.confidence.toFixed(2) + "（低置信不发布）。",
  ].join(String.fromCharCode(10));
  const skeleton = base.systemPrompt.includes("【自动进化经验")
    ? base.systemPrompt.slice(0, base.systemPrompt.indexOf("【自动进化经验")).trim()
    : base.systemPrompt.trim();
  const next = skeleton + String.fromCharCode(10, 10) + learned;
  const withDiscipline = next.includes(PLACEHOLDER_DISCIPLINE) ? next : next + String.fromCharCode(10, 10) + PLACEHOLDER_DISCIPLINE;
  return { ...base, systemPrompt: withDiscipline, source: "evolved", createdAt: Date.now() };
}

/** 判定是否达到触发阈值（按规则聚合） */
export function shouldEvolve(list: EvolutionEvidence[], ruleId: string): boolean {
  return groupEvidence(list, ruleId).length >= EVOLUTION_THRESHOLD;
}

/** 双向测试：canary 必须不破坏占位符纪律，且入口稳定（可逆契约） */
export function passesBidirectional(canary: CustomRule, base: CustomRule, baselineQuality: number): boolean {
  const discipline = canary.systemPrompt.includes(PLACEHOLDER_DISCIPLINE);
  return discipline && canary.id === base.id && canary.group === base.group && baselineQuality > 0;
}

/** 内置规则→CustomRule 基线（findRule 自定义优先，覆写即进化内置规则） */
export function baseRuleFor(ruleId: string, custom: CustomRule[]): CustomRule {
  const found = custom.find((r) => r.id === ruleId);
  if (found) return found;
  const built = OPTIMIZE_RULES.find((r) => r.id === ruleId) ?? OPTIMIZE_RULES[0];
  return { ...built, source: "manual", createdAt: 0 };
}
