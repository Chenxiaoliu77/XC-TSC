// 文心一言推理代理 — 零依赖 Node 内置 http + fetch（用户解禁 NFR-1 后新增）
// 凭据只在服务端进程环境变量中，前端零配置、免登录、免用户自己的 key。
import http from "node:http";

const PORT = Number(process.env.PORT || 8787);
const WENXIN_KEY = process.env.WENXIN_API_KEY || process.env.WENXIN_ACCESS_TOKEN || "";
const QIANFAN_URL = "https://qianfan.baidubce.com/v2/chat/completions";
const MODEL = process.env.WENXIN_MODEL || "ernie-4.0-8k-latest";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...CORS });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); res.end(); return; }
  if (req.url !== "/api/wenxin" || req.method !== "POST") {
    json(res, 404, { error: "not found" });
    return;
  }
  if (!WENXIN_KEY) {
    json(res, 503, { error: "WENXIN_API_KEY 未配置，前端将回退内置演示" });
    return;
  }
  let raw = "";
  try { for await (const c of req) raw += c; } catch { json(res, 400, { error: "读取请求体失败" }); return; }
  let body;
  try { body = JSON.parse(raw); } catch { json(res, 400, { error: "请求体不是合法 JSON" }); return; }
  const payload = JSON.stringify({
    model: body.model || MODEL,
    messages: Array.isArray(body.messages) ? body.messages : [],
    stream: true,
  });
  try {
    const up = await fetch(QIANFAN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + WENXIN_KEY },
      body: payload,
    });
    if (!up.ok) {
      const t = await up.text().catch(() => "");
      json(res, up.status, { error: "文心返回 HTTP " + up.status + ": " + t.slice(0, 300) });
      return;
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      ...CORS,
    });
    const reader = up.body.getReader();
    const dec = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(dec.decode(value, { stream: true }));
    }
    res.end();
  } catch (e) {
    json(res, 502, { error: "连接文心失败: " + String((e && e.message) || e) });
  }
});

server.listen(PORT, () => {
  console.log("wenxin proxy listening on http://localhost:" + PORT);
  console.log(WENXIN_KEY ? "credential: configured" : "credential: MISSING (set WENXIN_API_KEY)");
});
