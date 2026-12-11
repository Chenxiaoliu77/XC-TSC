import { describe, it, expect } from 'vitest';
import { appendEvidence, baseRuleFor, buildContract, evaluateEvidence, groupEvidence, minimalDiff, passesBidirectional, shouldEvolve, EVIDENCE_LIMIT, MIN_CONFIDENCE } from '../src/services/evolution';
import { PLACEHOLDER_DISCIPLINE } from '../src/constants/templates';
import type { EvolutionEvidence, EvolutionSignal } from '../src/types';

function full(id: string, sample: string, optimized: string): EvolutionEvidence {
  return { id, ruleId: 'smart', sample, optimized, modelId: 'm1', createdAt: 0, outcome: 'unknown', source: 'optimize' };
}

describe('F-12 三层评价契约断言（语义约束，非覆盖率刷分）', () => {
  it('证据上限 200：超限截断保留最新、丢弃最旧，原数组不被修改', () => {
    const base = Array.from({ length: EVIDENCE_LIMIT + 3 }, (_, i) => full('e' + i, '{{x}} 样本' + i, '角色：X\n目标：围绕 {{x}}'));
    const before = base.length;
    const next = appendEvidence(base, { ruleId: 'smart', sample: '{{x}} 新样本', optimized: '角色：X\n目标：围绕 {{x}}', modelId: 'm1' });
    expect(base).toHaveLength(before);
    expect(next).toHaveLength(EVIDENCE_LIMIT);
    expect(next[next.length - 1].sample).toBe('{{x}} 新样本');
    expect(next[0].id).toBe('e4');
  });

  it('未达上限时不截断（199 → 200）', () => {
    const base = Array.from({ length: EVIDENCE_LIMIT - 1 }, (_, i) => full('e' + i, '{{x}}', '角色：X\n{{x}}'));
    const next = appendEvidence(base, { ruleId: 'smart', sample: '{{x}}', optimized: '角色：X\n{{x}}', modelId: 'm1' });
    expect(next).toHaveLength(EVIDENCE_LIMIT);
    expect(next[0].id).toBe('e0');
  });

  it('groupEvidence 过滤空白样本与空优化结果', () => {
    const list = [
      full('a', '{{x}} 有效', '角色：X\n{{x}}'),
      full('b', '   ', '角色：X'),
      full('c', '{{x}}', '   '),
      full('d', '', '角色：X'),
    ];
    expect(groupEvidence(list, 'smart').map((e) => e.id)).toEqual(['a']);
    expect(shouldEvolve(list, 'smart')).toBe(false);
  });

  it('三层评价：占位符对但结构/长度差 → partial 且 quality-shortfall（非纪律漂移）', () => {
    const s = evaluateEvidence([full('p', '写内容', '写内容')]).signal;
    expect(s.outcome).toBe('partial');
    expect(s.failureType).toBe('quality-shortfall');
    expect(s.confidence).toBe(1);
  });

  it('confidence 与确定性正相关、下界=MIN_CONFIDENCE（弱真值边界）', () => {
    const weak = evaluateEvidence([full('w', '{{x}} 内容', '好的，以下是内容')]).signal;
    expect(weak.confidence).toBeCloseTo(MIN_CONFIDENCE, 5);
    const strong = evaluateEvidence([full('s', '{{x}} 内容', '角色：X\n目标：围绕 {{x}}\n- 约束')]).signal;
    expect(strong.confidence).toBe(1);
    expect(strong.outcome).toBe('success');
  });

  it('结果真值优先：weakTruth 全真绕过文本启发式误判', () => {
    const sample = '{{x}} 内容';
    const optimized = '好的，以下是优化结果：\n角色：X\n目标：生成一首诗\n- 约束：逐一说明';
    const withEv = full('wt', sample, optimized);
    withEv.weakTruth = { placeholderPreserved: true, noLeadingGuide: true, noCodeFence: true, source: 'local-checks' };
    const withWeak = evaluateEvidence([withEv]).signal;
    const withoutWeak = evaluateEvidence([full('nw', sample, optimized)]).signal;
    expect(withWeak.outcome).toBe('success');
    expect(withWeak.confidence).toBe(1);
    expect(withoutWeak.outcome).not.toBe('success');
    expect(withWeak.perDimension).toContain('弱真值');
    expect(withoutWeak.perDimension).toContain('unknown');
  });

  it('passesBidirectional 四条件逐个否决（可逆契约）', () => {
    const base = baseRuleFor('smart', []);
    const signal = evaluateEvidence([full('x', '{{x}}', '角色：X\n{{x}}')]).signal;
    const canary = minimalDiff(base, ['{{x}}'], signal);
    expect(passesBidirectional(canary, base, 0.8)).toBe(true);
    expect(passesBidirectional({ ...canary, systemPrompt: canary.systemPrompt.replace(PLACEHOLDER_DISCIPLINE, '') }, base, 0.8)).toBe(false);
    expect(passesBidirectional({ ...canary, id: 'other' }, base, 0.8)).toBe(false);
    expect(passesBidirectional({ ...canary, group: 'other' }, base, 0.8)).toBe(false);
    expect(passesBidirectional(canary, base, 0)).toBe(false);
  });

  it('minimalDiff 幂等：二次进化不重复追加经验段（增量合并非整体重生）', () => {
    const base = baseRuleFor('smart', []);
    const signal = evaluateEvidence([full('x', '{{x}}', '角色：X\n{{x}}')]).signal;
    const c1 = minimalDiff(base, ['{{x}}'], signal);
    const c2 = minimalDiff(c1, ['{{x}}'], signal);
    expect(c2.systemPrompt.split('【自动进化经验').length - 1).toBe(1);
    expect(c2.id).toBe(c1.id);
    expect(c2.group).toBe(c1.group);
    expect(c2.systemPrompt).toContain(PLACEHOLDER_DISCIPLINE);
  });

  it('buildContract 空证据引用回退为诚实占位，cause 取 failureType', () => {
    const sig: EvolutionSignal = { outcome: 'failure', perDimension: '', evidenceRef: '', confidence: 0, failureType: 'discipline-drift' };
    const c = buildContract('smart', sig);
    expect(c.failureEvidence).toBe('无直接失败样本');
    expect(c.inferredCause).toBe('discipline-drift');
    expect(c.component).toContain('smart');
  });
});
