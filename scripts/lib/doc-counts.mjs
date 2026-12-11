// 文档「总用例数」口径提取（verify-docs 与 verify-test-count 共用，避免两份实现漂移）
/** 仅统计声明式「<数字> 用例」；局部计数（如「F-12 闭环 7 用例」）按紧邻前缀排除 */
export function totalCaseCounts(text) {
  const out = new Set();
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
/** 需要互相对齐的文档清单 */
export const DOC_CASE_FILES = ["AGENTS.md", "docs/07项目结构.md", "docs/10部署运维.md"];
