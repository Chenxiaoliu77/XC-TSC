import { describe, it, expect } from 'vitest';
import { OPTIMIZE_RULES, ITERATE_SYSTEM, PLACEHOLDER_DISCIPLINE } from '../src/constants/templates';

const byId = (id: string) => OPTIMIZE_RULES.find((r) => r.id === id)!;

describe('参考 app 规则学习落地：抽象词展开 + 具名规范映射 + 占位符纪律', () => {
  it('通用规则含抽象质量词展开纪律（详细/友好/高效→可验证标准）', () => {
    const smart = byId('smart');
    expect(smart.systemPrompt).toContain('把抽象质量词');
    expect(smart.systemPrompt).toContain('可验证的具体标准');
  });

  it('代码规则含具名规范映射（Python→PEP8 / Java→Google Style / JS→Airbnb）', () => {
    const code = byId('code');
    expect(code.systemPrompt).toContain('映射到具名规范');
    expect(code.systemPrompt).toContain('PEP 8');
    expect(code.systemPrompt).toContain('Google Style Guide');
    expect(code.systemPrompt).toContain('Airbnb');
    expect(code.systemPrompt).toContain('规范待定');
  });

  it('全部优化规则都保留占位符纪律，防止精修破坏最高优先级约束', () => {
    for (const rule of OPTIMIZE_RULES) {
      expect(rule.systemPrompt, rule.id).toContain(PLACEHOLDER_DISCIPLINE);
    }
  });

  it('占位符纪律本身含逐字保留 + 无引导语 + 无代码围栏三条', () => {
    expect(PLACEHOLDER_DISCIPLINE).toContain('逐字保留');
    expect(PLACEHOLDER_DISCIPLINE).toContain('不得出现任何引导语');
    expect(PLACEHOLDER_DISCIPLINE).toContain('不得用代码块围栏');
  });

  it('迭代系统提示保持修改提示词而非执行需求的纪律', () => {
    expect(ITERATE_SYSTEM).toContain('而不是执行');
    expect(ITERATE_SYSTEM).toContain('逐字保留');
  });
});
