// verify-docs.mjs — 零依赖跨文档口径一致性校验（防 docs/07 漂移复发）
// 责任边界：测试真值由 pnpm test 保证（真实运行用例）；本脚本保证文档之间「测试总用例数」口径一致、结构完整。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DOC_CASE_FILES, totalCaseCounts } from "./lib/doc-counts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const ok = [], errors = [];
function check(cond, msg) { (cond ? ok : errors).push(msg); }

const docCaseFiles = DOC_CASE_FILES;
const seen = new Map();
for (const f of docCaseFiles) {
  const c = totalCaseCounts(read(f));
  check(c.length === 1, f + " declares exactly one total case count (got " + (c.join(",") || "none") + ")");
  seen.set(f, c[0] || "");
}
const vals = [...new Set([...seen.values()])];
check(vals.length === 1, "total case counts consistent across docs (got " + vals.join(",") + ")");
check(Number(vals[0]) >= 200, "total case count baseline >= 200 (got " + vals[0] + ")");

for (const f of ["docs/01需求规格.md", "AGENTS.md", "README.md"]) {
  const t = read(f);
  for (let i = 1; i <= 12; i++) {
    const id = "F-" + (i < 10 ? "0" : "") + i;
    check(t.indexOf(id) >= 0, f + " has " + id);
  }
}

const rd = read("README.md");
let pos = 0;
const broken = [];
for (;;) {
  const i = rd.indexOf("](", pos);
  if (i < 0) break;
  const j = rd.indexOf(")", i + 2);
  if (j < 0) break;
  const raw = rd.slice(i + 2, j).split("#")[0];
  pos = j + 1;
  if (!raw || raw.indexOf("http:") === 0 || raw.indexOf("https:") === 0) continue;
  if (!fs.existsSync(path.join(root, raw))) broken.push(raw);
}
check(broken.length === 0, "README relative links all resolve" + (broken.length ? " (broken: " + broken.join(",") + ")" : ""));

// M4 增强：README 文档清单须覆盖 docs/00..docs/10 共 11 项（防漏列 docs/10 复发）
const missingDocs = [];
for (let i = 0; i <= 10; i++) {
  const needle = "](" + "docs/" + (i < 10 ? "0" : "") + i;
  if (rd.indexOf(needle) < 0) missingDocs.push("docs/" + (i < 10 ? "0" : "") + i);
}
check(missingDocs.length === 0, "README doc index covers docs/00..docs/10" + (missingDocs.length ? " (missing " + missingDocs.join(",") + ")" : ""));

const cl = read("CHANGELOG.md");
const vers = [];
pos = 0;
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
const missing = [];
for (let n = 1; n <= mx; n++) if (nums.indexOf(n) < 0) missing.push(n);
check(missing.length === 0, "CHANGELOG versions contiguous 1.0.1..1.0." + mx + (missing.length ? " (missing " + missing.join(",") + ")" : ""));

const pkg = JSON.parse(read("package.json"));
check(vers[0] === pkg.version, "package.json version " + pkg.version + " matches CHANGELOG top " + vers[0]);

const ci = read(".github/workflows/ci.yml");
for (const gate of ["verify:logo", "verify:theme", "verify:docs", "verify:client-only", "verify:test-count", "test:coverage"]) {
  check(ci.indexOf(gate) >= 0, "CI includes " + gate + " gate");
}

console.log("=== Docs consistency verification ===");
for (const m of ok) console.log("PASS " + m);
if (errors.length) { for (const m of errors) console.error("FAIL " + m); console.error("FAILED " + errors.length + " / " + (ok.length + errors.length)); process.exit(1); }
console.log("ALL PASS " + ok.length + " checks");
