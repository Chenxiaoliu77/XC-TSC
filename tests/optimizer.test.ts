import { describe, it, expect } from "vitest";
import { buildOptimizeMessages, buildIterateMessages, buildCompareMessages, makeHistoryItem } from "../src/services/optimizer";

describe("optimizer", () => {
  it("优化消息：system 含占位符纪律，user 携带原文", () => {
    const msgs = buildOptimizeMessages("smart", "帮我写一篇 {{city}} 旅游攻略");
    expect(msgs[0].role).toBe("system");
    expect(msgs[1].role).toBe("user");
    expect(msgs[1].content).toContain("帮我写一篇 {{city}} 旅游攻略");
  });

  it("占位符双花括号逐字保留（不被改写指令吞掉）", () => {
    const msgs = buildOptimizeMessages("smart", "输入含 {{var}} 占位符");
    const system = msgs[0].content;
    expect(system).toMatch(/\{\{/);
  });

  it("迭代消息：要求修改提示词而非执行需求", () => {
    const msgs = buildIterateMessages("当前提示词内容", "加上英文输出");
    expect(msgs[0].content).toContain("修改提示词");
    expect(msgs[1].content).toContain("加上英文输出");
  });

  it("对比消息：system 携带被测提示词，user 携带测试问题", () => {
    const msgs = buildCompareMessages("某提示词", "某测试问题");
    expect(msgs.length).toBe(2);
    expect(msgs[0].role).toBe("system");
    expect(msgs[0].content).toBe("某提示词");
    expect(msgs[1].role).toBe("user");
    expect(msgs[1].content).toBe("某测试问题");
  });

  it("makeHistoryItem 组装完整字段", () => {
    const h = makeHistoryItem({ id: "h1", original: "a", optimized: "b", ruleId: "smart", modelId: "m1", iterations: [], createdAt: 123 });
    expect(h.id).toBe("h1");
    expect(h.original).toBe("a");
    expect(h.optimized).toBe("b");
    expect(h.ruleId).toBe("smart");
    expect(h.modelId).toBe("m1");
    expect(h.iterations).toEqual([]);
    expect(h.createdAt).toBe(123);
  });
});
