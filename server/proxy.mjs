// 文心一言推理代理 — 零依赖 Node 内置 http + fetch（用户解禁 NFR-1 后新增）
// 凭据只在服务端进程环境变量中，前端零配置、免登录、免用户自己的 key。
// 加固项（分层审查）：请求体上限 / 客户端断连取消上游 / headersSent 保护 / CORS 白名单 / query 路径兼容。
import http from "node:http";

// 零依赖加载 server/.env（仅服务端，凭据不进前端/dist）
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
try {
  const __dir = fileURLToPath(new URL(".", import.meta.url));
  const envText = readFileSync(__dir + ".env", "utf8");
  for (const line of envText.split(String.fromCharCode(10))) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (k && !(k in process.env)) process.env[k] = v;
  }
} catch { /* 无 .env 时依赖外部环境变量 */ }

const PORT = Number(process.env.PORT || 8787);
const WENXIN_KEY = process.env.WENXIN_API_KEY || process.env.WENXIN_ACCESS_TOKEN || "";
const UPSTREAM_URL = process.env.WENXIN_UPSTREAM || "https://open.bigmodel.cn/api/paas/v4/chat/completions"; // 默认智谱 GLM；可覆盖为任意 OpenAI 兼容端点 / 本地假上游冒烟
const MODEL = process.env.WENXIN_MODEL || "glm-4-flash";
const MAX_BODY = Number(process.env.PROXY_MAX_BODY || 1048576); // 1MB 上限，防 OOM
const ALLOW_ORIGIN = process.env.PROXY_ALLOW_ORIGIN || ""; // 逗号分隔白名单；空=不回显 CORS（同源足够）

function corsHeaders(req) {
  if (!ALLOW_ORIGIN) return {};
  const origin = String(req.headers.origin || "");
  const allowed = ALLOW_ORIGIN.split(",").map((s) => s.trim());
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

function json(req, res, status, obj) {
  if (res.headersSent) { res.end(); return; }
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(req) });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const pathname = String(req.url || "").split("?")[0];
  if (req.method === "OPTIONS") { res.writeHead(204, corsHeaders(req)); res.end(); return; }
  // 健康探针：前端静默探测代理是否就绪（不泄露任何凭据信息）
  if (pathname === "/api/health") {
    json(req, res, 200, {
      ok: true,
      upstream: UPSTREAM_URL.replace(/^https?:\/\//, "").split("/")[0],
      model: MODEL,
      hasCredential: Boolean(WENXIN_KEY),
    });
    return;
  }
  if (pathname !== "/api/wenxin" || req.method !== "POST") {
    json(req, res, 404, { error: "not found" });
    return;
  }
  if (!WENXIN_KEY) {
    json(req, res, 503, { error: "WENXIN_API_KEY 未配置，前端将回退内置演示" });
    return;
  }
  let raw = "";
  let tooBig = false;
  try {
    for await (const chunk of req) {
      // 超限后继续 drain 剩余请求体，避免 for-await 中断导致 socket reset（客户端可能仍在写）
      if (tooBig) continue;
      raw += chunk;
      if (Buffer.byteLength(raw) > MAX_BODY) { tooBig = true; raw = ""; }
    }
  } catch { json(req, res, 400, { error: "读取请求体失败" }); return; }
  if (tooBig) { json(req, res, 413, { error: "请求体超过 " + MAX_BODY + " 字节上限" }); return; }
  let body;
  try { body = JSON.parse(raw); } catch { json(req, res, 400, { error: "请求体不是合法 JSON" }); return; }
  if (!Array.isArray(body.messages)) { json(req, res, 400, { error: "messages 必须是数组" }); return; }
  const payload = JSON.stringify({
    model: body.model || MODEL,
    messages: body.messages,
    stream: true,
  });
  // 客户端断连时取消上游请求，避免后台继续烧 token 与连接泄漏
  const ctrl = new AbortController();
  let clientGone = false;
  res.on("close", () => { if (!res.writableFinished) { clientGone = true; ctrl.abort(); } });
  try {
    const up = await fetch(UPSTREAM_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + WENXIN_KEY },
      body: payload,
      signal: ctrl.signal,
    });
    if (!up.ok) {
      const t = await up.text().catch(function(){ return ""; });
      json(req, res, up.status, { error: "文心返回 HTTP " + up.status + ": " + t.slice(0, 300) });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      ...corsHeaders(req),
    });
    const reader = up.body.getReader();
    const dec = new TextDecoder();
    while (true) {
      if (clientGone) { try { await reader.cancel(); } catch {} break; }
      const r = await reader.read();
      if (r.done) break;
      if (!res.write(dec.decode(r.value, { stream: true }))) {
        // 背压：等待 drain 或客户端断开
        await new Promise(function(resolve) {
          res.once("drain", resolve);
          res.once("close", resolve);
        });
      }
    }
    res.end();
  } catch (e) {
    if (clientGone) { res.end(); return; }
    json(req, res, 502, { error: "连接文心失败: " + String((e && e.message) || e) });
  }
});

server.listen(PORT, function() {
  const addr = server.address();
  const listenPort = addr && typeof addr === "object" ? addr.port : PORT;
  console.log("wenxin proxy listening on http://localhost:" + listenPort);
  console.log(WENXIN_KEY ? "credential: configured" : "credential: MISSING (set WENXIN_API_KEY)");
  console.log("body limit: " + MAX_BODY + " bytes; CORS: " + (ALLOW_ORIGIN || "same-origin only"));
});
