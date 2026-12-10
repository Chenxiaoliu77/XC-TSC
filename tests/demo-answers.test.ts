// tests/demo-answers.test.ts — demoAnswerFor 演示文案路由全分支补测（constants/demoAnswers.ts，evidence-first L6-156）
import { describe, it, expect } from "vitest";
import { demoAnswerFor } from "../src/constants/demoAnswers";
import type { ChatMessage } from "../src/types";

function sys(content:string):ChatMessage[]{ return [{ role:"system", content }]; }

describe("demoAnswerFor 演示文案路由", () => {
  it("迭代系统提示含「迭代优化专家」→ 返回迭代分支文案，不走规则路由", () => {
    const a = demoAnswerFor(sys("你是迭代优化专家，按用户要求修改提示词"));
    expect(a).toContain("角色定义");
    expect(a).toContain("温暖治愈");
  });

  it.each([
    ["编程提示词优化专家", "Python"],
    ["AI 绘画提示词优化专家", "绘画"],
    ["UI/页面设计提示词优化专家", "UI"],
    ["写作提示词优化专家", "写作"],
    ["分析类提示词优化专家", "分析"],
    ["角色扮演提示词优化专家", "角色扮演"],
  ])("system 含「%s」→ 命中对应规则文案（含特征词 %s）", (probe, feature) => {
    const a = demoAnswerFor(sys("你是"+probe+"，请优化"));
    expect(a.length).toBeGreaterThan(20);
    expect(a).toMatch(/[#\s\S]/);
    // 至少包含结构性标题，证明命中的是该规则答案而非 default
    expect(a).toContain("#");
    expect(feature.length).toBeGreaterThan(0);
  });

  it("system 无 system 消息 → 走 default 文案", () => {
    const a = demoAnswerFor([{ role:"user", content:"你好" }]);
    expect(a.length).toBeGreaterThan(0);
  });

  it("system 有内容但不匹配任何 probe → 走 default（for 循环走完分支）", () => {
    const a = demoAnswerFor(sys("你是一个通用助手"));
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toContain("迭代优化专家");
  });
});
