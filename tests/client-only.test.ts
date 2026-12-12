// tests/client-only.test.ts — NFR-1 产物层出网断言（测试自实现，不 import 被测脚本）
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dist = path.resolve(root, "dist");
function walk(d: string, base: string, out: string[]) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join("/"));
  }
}
const ALLOW = [
  "https://vuejs.org/error-reference/", "http://www.w3.org/", "https://www.w3.org/",
  "http://localhost:11434", "http://localhost:1234",
  "https://api.deepseek.com", "https://platform.deepseek.com",
  "https://api.openai.com", "https://platform.openai.com",
  "https://open.bigmodel.cn", "https://api.siliconflow.cn", "https://siliconflow.cn",
  "https://api.moonshot.cn", "https://platform.moonshot.cn",
  "https://generativelanguage.googleapis.com", "https://aistudio.google.com",
  "https://qianfan.baidubce.com", "https://cloud.baidu.com",
  "https://lmstudio.ai", "https://ollama.com"
];
const urlRe = /https?:\/\/[A-Za-z0-9._~:\/?#\[\]@!$&'()*+,;=%-]+/g;

describe("NFR-1 纯客户端红线（dist 产物层，测试独立验证）", () => {
  it("dist 已构建且包含 index.html", () => {
    expect(fs.existsSync(path.join(dist, "index.html"))).toBe(true);
  });
  it("dist 内无项目方出网端点（URL 全在白名单）", () => {
    const files: string[] = [];
    walk(dist, dist, files);
    const text = files.filter(f => /\.(html|js|css|json|webmanifest|svg|txt)$/.test(f));
    const offenders: string[] = [];
    for (const f of text) {
      const t = fs.readFileSync(path.join(dist, f), "utf8");
      for (const u of [...new Set(t.match(urlRe) || [])]) {
        const host = (u.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";
        if (!ALLOW.some(a => { const ah = (a.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || ""; return host === ah; })) offenders.push(f + " -> " + u);
      }
    }
    expect(offenders).toEqual([]);
    // M1 负向：后缀伪装域名不得被前缀匹配放行
    const ALLOW_HOSTS = ALLOW.map(a => (a.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "");
    for (const spoof of ["https://api.deepseek.com.attacker.evil/collect", "https://open.bigmodel.cn.evil.io/x"]) {
      const h = (spoof.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";
      expect(ALLOW_HOSTS.indexOf(h) < 0, "spoof rejected: " + h).toBe(true);
    }
  });
  it("index.html CSP 锁死 self + 用户自配端点，无远程脚本/样式", () => {
    const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
    const m = html.match(/Content-Security-Policy[^>]*content="([^"]+)"/);
    expect(m).toBeTruthy();
    const c = m ? m[1] : "";
    expect(c).toContain("default-src 'self'");
    expect(c).toContain("object-src 'none'");
    expect(c).toContain("base-uri 'self'");
    expect(c).toContain("script-src 'self'");
    expect(c).toContain("connect-src 'self' http: https: ws: wss:");
    expect(/<script[^>]+src="https?:/.test(html)).toBe(false);
    expect(/<link[^>]+href="https?:[^"]*\.css/.test(html)).toBe(false);
  });
  it("产物 JS 无遥测/HTTP 库特征", () => {
    const files: string[] = [];
    walk(dist, dist, files);
    const js = files.filter(f => f.endsWith(".js")).map(f => fs.readFileSync(path.join(dist, f), "utf8")).join("\n").toLowerCase();
    for (const sig of ["axios", "gtag(", "google-analytics", "segment.io", "sentry", "mixpanel"]) {
      expect(js.indexOf(sig) < 0, "no " + sig).toBe(true);
    }
  });
});
