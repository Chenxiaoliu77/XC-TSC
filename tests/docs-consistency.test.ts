// tests/docs-consistency.test.ts — 跨文档口径一致性独立断言（测试自实现，不 import 被测脚本）
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (f: string) => fs.readFileSync(path.resolve(root, f), "utf8");

function totalCaseCounts(text: string) {
  const out = new Set<string>();
  let pos = 0;
  const needle = " 用例";
  for (;;) {
    const i = text.indexOf(needle, pos);
    if (i < 0) break;
    let j = i - 1;
    while (j >= 0 && text.charAt(j) >= "0" && text.charAt(j) <= "9") j--;
    const num = text.slice(j + 1, i).trim();
    const nearby = text.slice(Math.max(0, j - 8), j);
    if (nearby.indexOf("闭环") < 0 && num) out.add(num);
    pos = i + needle.length;
  }
  return [...out];
}

describe("跨文档口径一致性（verify-docs 契约，测试独立验证）", () => {
  it("三份核心文档的测试总用例数口径一致", () => {
    const counts = ["AGENTS.md", "docs/07项目结构.md", "docs/10部署运维.md"].map(f => totalCaseCounts(read(f)));
    for (const c of counts) expect(c.length, "每个文档只声明一个总用例数").toBe(1);
    expect(counts[0][0]).toBe(counts[1][0]);
    expect(counts[1][0]).toBe(counts[2][0]);
    expect(Number(counts[0][0])).toBeGreaterThanOrEqual(200);
  });
  it("F-01..F-12 在需求/入口/说明三文档齐全", () => {
    for (const f of ["docs/01需求规格.md", "AGENTS.md", "README.md"]) {
      const t = read(f);
      for (let i = 1; i <= 12; i++) {
        const id = "F-" + (i < 10 ? "0" : "") + i;
        expect(t.indexOf(id) >= 0, f + " has " + id).toBe(true);
      }
    }
  });
  it("README 相对链接全部可解析", () => {
    const rd = read("README.md");
    let pos = 0;
    const broken: string[] = [];
    for (;;) {
      const i = rd.indexOf("](", pos);
      if (i < 0) break;
      const j = rd.indexOf(")", i + 2);
      if (j < 0) break;
      const raw = rd.slice(i + 2, j).split("#")[0];
      pos = j + 1;
      if (!raw || raw.indexOf("http:") === 0 || raw.indexOf("https:") === 0) continue;
      if (!fs.existsSync(path.resolve(root, raw))) broken.push(raw);
    }
    expect(broken).toEqual([]);
  });
  it("CHANGELOG 版本连续且 package.json 与顶部版本一致", () => {
    const cl = read("CHANGELOG.md");
    const vers: string[] = [];
    let pos = 0;
    for (;;) {
      const i = cl.indexOf("## [", pos);
      if (i < 0) break;
      const j = cl.indexOf("]", i + 4);
      if (j < 0) break;
      vers.push(cl.slice(i + 4, j));
      pos = j + 1;
    }
    const nums = vers.map(v => Number(v.split(".")[2])).filter(n => !isNaN(n));
    const mx = Math.max(...nums);
    for (let n = 1; n <= mx; n++) expect(nums.indexOf(n) >= 0, "1.0." + n + " present").toBe(true);
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.version).toBe(vers[0]);
  });
  it("CI 已纳入 logo/theme/docs 三道资产一致性门禁", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci.indexOf("verify:logo") >= 0).toBe(true);
    expect(ci.indexOf("verify:theme") >= 0).toBe(true);
    expect(ci.indexOf("verify:docs") >= 0).toBe(true);
    const stepIndents = ci.split("\n").filter(l => /^\s+- (name|uses):/.test(l)).map(l => l.length - l.trimStart().length);
    expect([...new Set(stepIndents)]).toEqual([6]);
  });
});
