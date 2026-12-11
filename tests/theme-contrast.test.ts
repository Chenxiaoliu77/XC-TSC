// tests/theme-contrast.test.ts — WCAG 对比度独立断言（测试自实现公式，不 import 被测脚本，独立验证）
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const css = fs.readFileSync(path.resolve(process.cwd(), "src/style.css"), "utf8");
const settingsVue = fs.readFileSync(path.resolve(process.cwd(), "src/components/SettingsModal.vue"), "utf8");
const NL = String.fromCharCode(10);
function block(marker: string) {
  const i = css.indexOf(marker);
  if (i < 0) return {} as Record<string, string>;
  const open = css.indexOf("{", i), close = css.indexOf("}", open);
  const vars: Record<string, string> = {};
  for (const decl of css.slice(open + 1, close).split(";")) {
    const p = decl.indexOf(":");
    if (p < 0) continue;
    const k = decl.slice(0, p).trim();
    if (k.startsWith("--")) vars[k] = decl.slice(p + 1).trim();
  }
  return vars;
}
function hex2rgb(h: string) {
  h = h.replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
}
function lum(rgb: number[]) {
  const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const l1 = lum(hex2rgb(a)), l2 = lum(hex2rgb(b));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
const q = String.fromCharCode(34);
const THEMES = ["default", "tech-blue", "vibrant-orange", "elegant-purple", "nature-green", "classic-dark"];
const blocks: Record<string, Record<string, string>> = { default: block(":root") };
for (const t of THEMES.slice(1)) blocks[t] = Object.assign({}, block(":root"), block("[data-theme=" + q + t + q + "]"));

describe("主题对比度 WCAG 独立断言", () => {
  it("全部 6 主题正文 text1/bg 达 AA >=4.5", () => {
    for (const t of THEMES) expect(contrast(blocks[t]["--text-1"], blocks[t]["--bg"])).toBeGreaterThanOrEqual(4.5);
  });
  it("全部 6 主题辅助 text2/bg 达 AA >=4.5", () => {
    for (const t of THEMES) expect(contrast(blocks[t]["--text-2"], blocks[t]["--bg"])).toBeGreaterThanOrEqual(4.5);
  });
  it("classic-dark 覆盖全套 7 个色值变量（无回退浅色）", () => {
    for (const k of ["--bg", "--card", "--border", "--text-1", "--text-2", "--text-3", "--primary"]) expect(blocks["classic-dark"][k]).toMatch(/^#[0-9a-f]{6}$/i);
  });
  it("classic-dark 六色锚点精确匹配（防静默漂移）", () => {
    const a: Record<string, string> = { "--bg": "#101012", "--card": "#1c1c1f", "--border": "#2e2e33", "--text-1": "#e4e4e7", "--text-2": "#a1a1aa", "--text-3": "#71717a", "--primary": "#a1a1aa" };
    for (const k of Object.keys(a)) expect(blocks["classic-dark"][k]).toBe(a[k]);
  });
  it("classic-dark 按钮深字/浅底对比度达 AA", () => {
    expect(contrast("#18181b", blocks["classic-dark"]["--primary"])).toBeGreaterThanOrEqual(4.5);
  });
  it("坐标系统一：样式表内无 prefers-color-scheme（单一 data-theme 驱动）", () => {
    expect(css.indexOf("prefers-color-scheme")).toBe(-1);
  });
  it("logo 双入口宿主侧滤镜均在（非 SVG 内 media query）", () => {
    expect(css.indexOf(".brand-logo { filter:")).toBeGreaterThanOrEqual(0);
    expect(css.indexOf(".unlock-logo { filter:")).toBeGreaterThanOrEqual(0);
  });
  it("全部浅色主题按钮白字/主色强制达 WCAG AA >=4.5", () => {
    for (const t of THEMES.filter(x => x !== "classic-dark")) expect(contrast("#ffffff", blocks[t]["--primary"])).toBeGreaterThanOrEqual(4.5);
  });
  it("浅色主题主色锚点精确匹配（防静默回退到不达标色）", () => {
    const anchors: Record<string, string> = { default: "#4868f7", "tech-blue": "#1c6ef5", "vibrant-orange": "#c45305", "elegant-purple": "#9f43f6", "nature-green": "#0c865e" };
    for (const t of Object.keys(anchors)) expect(blocks[t]["--primary"]).toBe(anchors[t]);
  });
  it("主题预览圆点色与真实主色一致（承诺-行动一致性）", () => {
    const q = String.fromCharCode(34);
    for (const t of THEMES.filter(x => x !== "classic-dark")) {
      const dotMarker = "[data-theme-dot=" + q + t + q + "] { background: ";
      const di = settingsVue.indexOf(dotMarker);
      expect(di, "theme-dot present: " + t).toBeGreaterThanOrEqual(0);
      const seg = settingsVue.slice(di + dotMarker.length);
      expect(seg.slice(0, seg.indexOf(";")).trim(), "theme-dot " + t).toBe(blocks[t]["--primary"]);
    }
  });
});
