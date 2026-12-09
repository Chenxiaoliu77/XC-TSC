import { describe, it, expect } from 'vitest';
import { appendEvidence, baseRuleFor, buildContract, evaluateEvidence, groupEvidence, minimalDiff, passesBidirectional, shouldEvolve, EVOLUTION_THRESHOLD, MIN_CONFIDENCE } from '../src/services/evolution';
import { PLACEHOLDER_DISCIPLINE } from '../src/constants/templates';
import type { CustomRule, EvolutionEvidence } from '../src/types';

function raw(ruleId: string, sample: string, optimized: string) { return { ruleId, sample, optimized, modelId: 'm1' }; }
function full(ruleId: string, sample: string, optimized: string): EvolutionEvidence {
  return { ...raw(ruleId, sample, optimized), id: Math.random().toString(36).slice(2), createdAt: Date.now(), outcome: 'unknown', source: 'optimize' };
}

describe('F-12 自动进化闭环', () => {
  it('在线步只追加不可变证据，通用规则样本=原始提示词', () => {
    const list: EvolutionEvidence[] = [];
    const next = appendEvidence(list, raw('smart', '{{name}} 写一首诗', '角色：诗人\n请围绕 {{name}} 写一首诗'));
    expect(list).toHaveLength(0);
    expect(next[0].sample).toBe('{{name}} 写一首诗');
    expect(next[0].outcome).toBe('unknown');
    expect(next[0].source).toBe('optimize');
  });

  it('按规则聚合，达阈值才触发', () => {
    const list = Array.from({ length: EVOLUTION_THRESHOLD }, (_, i) => full('smart', '提示' + i, '角色：X\n目标：Y'));
    expect(groupEvidence(list, 'smart')).toHaveLength(EVOLUTION_THRESHOLD);
    expect(shouldEvolve(list, 'smart')).toBe(true);
    expect(shouldEvolve(list, 'other')).toBe(false);
  });

  it('三层评价：占位符漂移/引导语被确定性扣分，结论含四要素', () => {
    const good = full('smart', '{{x}} 写内容', '角色：作家\n目标：围绕 {{x}} 写内容');
    const bad = full('smart', '{{x}} 写内容', '好的，以下是已优化：写内容');
    const g = evaluateEvidence([good]);
    const b = evaluateEvidence([bad]);
    expect(g.quality).toBeGreaterThan(b.quality);
    expect(g.signal.outcome).toBe('success');
    expect(b.signal.outcome).not.toBe('success');
    expect(b.signal.failureType).toBe('discipline-drift');
    expect(g.signal.perDimension).toContain('真值=unknown');
    expect(g.signal.evidenceRef).toContain(good.id);
  });

  it('P3-3：捕获时弱真值参与三层评价，perDimension 诚实标注来源', () => {
    const withWeak: EvolutionEvidence = {
      ...full('smart', '{{x}} 内容', '角色：X\n目标：围绕 {{x}} 写内容'),
      weakTruth: { placeholderPreserved: true, noLeadingGuide: true, noCodeFence: true, source: 'local-checks' },
    };
    const s = evaluateEvidence([withWeak]).signal;
    expect(s.perDimension).toContain('弱真值(捕获时客观检查 1/1)');
    expect(s.outcome).toBe('success');
    // 无弱真值时如实回退 unknown，不臆造
    const without = evaluateEvidence([full('smart', '{{x}} 内容', '角色：X\n目标：{{x}}')]).signal;
    expect(without.perDimension).toContain('unknown');
  });

  it('低置信度不进学习集', () => {
    const s = evaluateEvidence([]).signal;
    expect(s.confidence).toBeLessThan(MIN_CONFIDENCE);
    expect(s.outcome).toBe('failure');
  });

  it('最小 diff 保入口 id/name/group，强制占位符纪律，可证伪契约齐备', () => {
    const base = baseRuleFor('smart', []);
    const signal = evaluateEvidence([full('smart', '{{x}} 内容', '角色：X\n目标：{{x}}')]).signal;
    const canary = minimalDiff(base, ['{{x}} 内容'], signal);
    expect(canary.id).toBe(base.id);
    expect(canary.name).toBe(base.name);
    expect(canary.group).toBe(base.group);
    expect(canary.systemPrompt).toContain(PLACEHOLDER_DISCIPLINE);
    expect(canary.systemPrompt).toContain('【自动进化经验');
    expect(canary.source).toBe('evolved');
    const c = buildContract('smart', signal);
    for (const k of ['failureEvidence','inferredCause','component','proposedChange','expectedFix','possibleHarm','bidirectionalTest']) expect((c as any)[k]).toBeTruthy();
    expect(passesBidirectional(canary, base, 0.8)).toBe(true);
  });

  it('覆写同 id 即进化内置规则（findRule 自定义优先）', () => {
    const base = baseRuleFor('smart', []);
    const canary = minimalDiff(base, ['样例'], evaluateEvidence([full('smart', '样例', '角色：X\n目标：Y')]).signal);
    const found = baseRuleFor('smart', [canary as CustomRule]);
    expect(found.id).toBe('smart');
    expect(found.systemPrompt).toContain('【自动进化经验');
  });
});
