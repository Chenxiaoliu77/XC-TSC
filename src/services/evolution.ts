// 自动进化纯逻辑（F-12）：聚合不可变证据→三层评价→可证伪契约→最小 diff→canary。
// 服务层纪律：不 import components/stores，不触网（出网仅由 store 用用户模型 chat）。docs/02 第 4 节
import type { CustomRule, EvolutionContract, EvolutionEvidence, EvolutionSignal } from "../types";
import { OPTIMIZE_RULES, PLACEHOLDER_DISCIPLINE } from "../constants/templates";
import { uid } from "../utils/id";

export const EVOLUTION_THRESHOLD = 5;
export const EVIDENCE_LIMIT = 200;
export const MIN_CONFIDENCE = 0.6;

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
  let placeholderOk = 0, noLead = 0, noFence = 0, weakTruthCount = 0;
  const lead = /^(好的|当然|以下是|当然可以|这是)/;
  for (const ev of evs) {
    // P3-3：捕获时弱真值优先（第一层结果真值的本地客观近似）；无弱真值时评价期降级检查
    let ok: boolean, noLeadOk: boolean, noFenceOk: boolean;
    if (ev.weakTruth) {
      weakTruthCount++;
      ok = ev.weakTruth.placeholderPreserved;
      noLeadOk = ev.weakTruth.noLeadingGuide;
      noFenceOk = ev.weakTruth.noCodeFence;
    } else {
      const keys = [...ev.sample.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1].trim());
      ok = keys.every((k) => ev.optimized.includes("{{" + k + "}}") || ev.optimized.includes("{{ " + k + " }}"));
      noLeadOk = !lead.test(ev.optimized.trim());
      noFenceOk = !ev.optimized.trim().startsWith("```");
    }
    if (ok) placeholderOk++;
    if (noLeadOk) noLead++;
    if (noFenceOk) noFence++;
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
      perDimension: "真值=" + (weakTruthCount === n ? "弱真值(捕获时客观检查 " + n + "/" + n + ")" : "unknown(本地无外部真值," + weakTruthCount + "/" + n + " 有弱真值)") + ";确定性=" + deterministic.toFixed(2) + ";rubric=" + quality.toFixed(2),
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
    bidirectionalTest: "本地静态一致性护栏：新版本须保留占位符纪律且 id/group 不变、基线质量为正（非模型级双向调用；模型级双向比对列入路线图）",
  };
}

/**
 * 载体路由：Prompt/Skill 自然语言策略→最小增量 diff。保入口 id/name/group，只追加一段精炼策略。
 * 技术债（诚实标注）：当前 learned 段为固定的结构化策略模板 + 证据统计摘要，
 * 不是从样本文本中训练/归纳出的新规则。真正的策略归纳属于后续版本（docs/09），
 * 本实现的价值在「可证伪契约 + 双向测试 + 可逆发布」的闭环机制，而非模型学习能力。
 */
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

/** 本地静态双向一致性护栏（非模型级双向调用）：canary 必须不破坏占位符纪律，且入口稳定（可逆契约） */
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
