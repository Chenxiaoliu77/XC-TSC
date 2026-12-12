// verify-test-count.mjs — 用真实 vitest 运行结果核对文档声明用例数（补上 verify:docs 只做自洽的盲区）
// 口径来源：.test-report.json（vitest --reporter=json --outputFile 产物），不是静态正则计数。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DOC_CASE_FILES, totalCaseCounts } from "./lib/doc-counts.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const reportPath = path.join(root, process.env.VITEST_JSON || ".test-report.json");
const ok = [], errors = [];
const check = (cond, msg) => (cond ? ok : errors).push(msg);

if (!fs.existsSync(reportPath)) {
  console.error("FAIL missing vitest JSON report at " + reportPath);
  console.error("     先运行: pnpm run test:count  （或 vitest run --reporter=json --outputFile=.test-report.json）");
  process.exit(1);
}

const rep = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const real = Number(rep.numTotalTests);
check(Number.isFinite(real) && real > 0, "vitest report has a positive numTotalTests (got " + rep.numTotalTests + ")");
// H1 真值门禁：不能只看「数达标」，必须确认这次运行真的全绿（否则失败用例会被假绿掩盖）
check(rep.success === true, "vitest report success === true (got " + rep.success + ")");
check(Number(rep.numFailedTests) === 0, "vitest report numFailedTests === 0 (got " + rep.numFailedTests + ")");
check(Number(rep.numPassedTests) === real, "vitest report numPassedTests === numTotalTests (got " + rep.numPassedTests + "/" + real + ")");

for (const f of DOC_CASE_FILES) {
  const c = totalCaseCounts(read(f));
  check(c.length === 1, f + " declares exactly one total case count (got " + (c.join(",") || "none") + ")");
  if (c.length === 1) check(Number(c[0]) === real, f + " declares " + c[0] + " but vitest ran " + real + " tests");
}

// 测试文件数与报告一致（防止某文件被静默跳过）
// 注意：vitest JSON 的 numTotalTestSuites 是 describe 块数，不是文件数；文件级口径用 testResults.length。
const fileCount = Array.isArray(rep.testResults) ? rep.testResults.length : NaN;
const onDisk = fs.readdirSync(path.join(root, "tests")).filter((n) => n.endsWith(".test.ts")).length;
check(fileCount === onDisk, "report files " + fileCount + " == test files on disk " + onDisk);

console.log("=== Test count truth verification ===");
for (const m of ok) console.log("PASS " + m);
if (errors.length) { for (const m of errors) console.error("FAIL " + m); console.error("FAILED " + errors.length + " / " + (ok.length + errors.length)); process.exit(1); }
console.log("ALL PASS " + ok.length + " checks (real tests = " + real + ")");
