// verify-client-only.mjs — NFR-1 纯客户端红线：对构建产物静态取证（零依赖）
// 判定原则：产物内 URL 必须全部落在「用户自配端点」白名单或文档/命名空间占位符；禁止任何项目方出网地址（统计/字体/CDN/遥测）。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const ok = [], errors = [], warns = [];
function check(c, m) { (c ? ok : errors).push(m); }

function walk(d, base, out) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.push(path.relative(base, p).split(path.sep).join("/"));
  }
}
check(fs.existsSync(path.join(dist, "index.html")), "dist/index.html exists (build required)");
const files = [];
walk(dist, dist, files);
const text = files.filter(f => /\.(html|js|css|json|webmanifest|svg|txt)$/.test(f));

const urlRe = /https?:\/\/[A-Za-z0-9._~:\/?#\[\]@!$&'()*+,;=%-]+/g;
// 出网端点白名单：仅用户自配服务商 + 本地模型 + CV 错误文档 URL 片段 + W3C 命名空间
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
const hostOf = u => { const m = u.match(/^https?:\/\/([^\/]+)/); return m ? u.slice(0, m[1].length + 8) : u; };
const offenders = [];
let urlCount = 0;
for (const f of text) {
  const t = fs.readFileSync(path.join(dist, f), "utf8");
  const urls = [...new Set(t.match(urlRe) || [])];
  urlCount += urls.length;
  for (const u of urls) {
    const host = (u.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";
    // M1: hostname 精确匹配（含端口），拒绝 api.deepseek.com.attacker.evil 这类后缀伪装
    if (ALLOW.some(a => { const ah = (a.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || ""; return host === ah; })) continue;
    offenders.push(f + " -> " + u);
  }
}
// M1 负向自测：后缀伪装域名必须被判 offender（防前缀匹配回归）
const ALLOW_HOSTS = ALLOW.map(a => (a.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "");
for (const spoof of ["https://api.deepseek.com.attacker.evil/collect", "https://open.bigmodel.cn.evil.io/x"]) {
  const h = (spoof.match(/^https?:\/\/([^\/?#]+)/) || [])[1] || "";
  check(ALLOW_HOSTS.indexOf(h) < 0, "M1 negative: spoof domain rejected (" + h + ")");
}
check(offenders.length === 0, "no project-side egress URLs in dist" + (offenders.length ? " (offenders: " + offenders.slice(0, 8).join(" | ") + ")" : ""));

const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");
const csp = html.match(/Content-Security-Policy[^>]*content="([^"]+)"/);
check(!!csp, "CSP meta present in index.html");
if (csp) {
  const c = csp[1];
  check(c.indexOf("default-src 'self'") >= 0, "CSP default-src 'self'");
  check(c.indexOf("object-src 'none'") >= 0, "CSP object-src 'none'");
  check(c.indexOf("base-uri 'self'") >= 0, "CSP base-uri 'self'");
  check(c.indexOf("connect-src 'self' http: https: ws: wss:") >= 0, "CSP connect-src limited to self+user-config http/https/ws/wss");
  check(c.indexOf("script-src 'self'") >= 0, "CSP script-src 'self' (no remote scripts)");
}
check(!/<script[^>]+src="https?:/.test(html), "no remote <script src> in index.html");
check(!/<link[^>]+href="https?:[^"]*\.css/.test(html), "no remote stylesheet in index.html");

// 运行时依赖最小集：产物 JS 中不得打包 axios/统计 SDK 等特征
const jsFiles = files.filter(f => f.endsWith(".js"));
const allJs = jsFiles.map(f => fs.readFileSync(path.join(dist, f), "utf8")).join("\n");
for (const sig of ["axios", "gtag(", "google-analytics", "segment.io", "sentry", "mixpanel"]) {
  check(allJs.toLowerCase().indexOf(sig) < 0, "no telemetry/http-lib signature: " + sig);
}

console.log("=== Client-only (NFR-1) dist verification ===");
console.log("dist files: " + files.length + ", text files: " + text.length + ", URLs scanned: " + urlCount);
for (const m of ok) console.log("PASS " + m);
for (const w of warns) console.log("WARN " + w);
if (errors.length) { for (const m of errors) console.error("FAIL " + m); console.error("FAILED " + errors.length + " / " + (ok.length + errors.length)); process.exit(1); }
console.log("ALL PASS " + ok.length + " checks");
