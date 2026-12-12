// 组件挂载依赖浏览器环境；jsdom 提供 DOM，storage 服务仅用 getItem/setItem/removeItem
import { vi as __vi } from "vitest";
const __mem = new Map<string,string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem:(k:string)=>__mem.get(k)??null, setItem:(k:string,v:string)=>void __mem.set(k,v), removeItem:(k:string)=>void __mem.delete(k) },
  configurable: true
});
import { describe, it, expect, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import GuideView from "../src/components/GuideView.vue";
import TabBar from "../src/components/TabBar.vue";
import { useAppStore } from "../src/stores/app";

describe("GuideView 静态文案（F-08）", () => {
  it("渲染完整十节指南与安全说明", () => {
    const w = mount(GuideView);
    const t = w.text();
    expect(t).toContain("使用指南");
    for (const key of ["配置模型", "优化提示词", "多轮迭代", "对比测试", "数据安全说明", "模板库", "最佳实践建议", "优化规则说明", "常见问题", "注意事项"]) {
      expect(t).toContain(key);
    }
    expect(t).toContain("AES-GCM-256");
    expect(t).toContain("纯客户端架构");
    expect(t).toContain("{{变量名}}"); // v-pre 占位符原样渲染
    expect(t).toContain("12 个内置模板"); // L2: 模板数如实
    expect(t).toContain("可选"); // L2: 代理例外口径
  });
});

describe("TabBar 挂载行为（页签导航）", () => {
  beforeEach(() => { setActivePinia(createPinia()); });

  it("渲染四个页签，点击切换 store.tab 与 active 状态", async () => {
    const store = useAppStore();
    const w = mount(TabBar);
    const btns = w.findAll("button");
    expect(btns.length).toBe(4);
    expect(btns.map((b) => b.text().replace(/\s/g, ""))).toEqual(["⚡提示词优化", "▤模板库", "◔历史记录", "?使用指南"]);
    expect(btns[0].classes()).toContain("active");
    await btns[2].trigger("click");
    expect(store.tab).toBe("history");
    expect(w.findAll("button")[2].classes()).toContain("active");
  });
});
