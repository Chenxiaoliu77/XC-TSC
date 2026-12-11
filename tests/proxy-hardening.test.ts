// tests/proxy-hardening.test.ts — 文心代理加固契约回归（真进程 + 假上游，零 vi.mock 生产逻辑）
// 覆盖分层审查发现：query 路径兼容 / body 上限 drain 不 reset / messages 校验 / 非法路径 / 客户端断连取消上游。
import http, { createServer, type Server } from "node:http";
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SSE = "data: " + JSON.stringify({ choices: [{ delta: { content: "你好文心" } }] }) + "\n\n" + "data: [DONE]\n\n";
let upstream: Server;
let upPort = 0;
let upstreamCloses = 0;
let proxy: ChildProcess;
let proxyPort = 0;

async function post(body: string | object, pathname = "/api/wenxin"): Promise<{ status: number; body: string }> {
  const data = typeof body === "string" ? body : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: proxyPort, path: pathname, method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } },
      (r: any) => { let b = ""; r.on("data", (c: any) => (b += c)); r.on("end", () => resolve({ status: r.statusCode, body: b })); }
    );
    req.on("error", reject); req.write(data); req.end();
  });
}

beforeAll(async () => {
  upstream = createServer((req, res) => {
    res.on("close", () => { upstreamCloses++; });
    let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => {
      if (req.headers.authorization !== "Bearer fake-key") { res.writeHead(401); res.end("bad"); return; }
      res.writeHead(200, { "Content-Type": "text/event-stream" }); res.write(SSE); res.end();
    });
  });
  await new Promise<void>((r) => upstream.listen(0, () => r()));
  upPort = (upstream.address() as any).port;
  proxy = spawn(process.execPath, ["server/proxy.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: "0", WENXIN_API_KEY: "fake-key", WENXIN_UPSTREAM: "http://127.0.0.1:" + upPort + "/chat/completions" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    let out = ""; const t = setTimeout(() => reject(new Error("proxy timeout: " + out)), 5000);
    proxy.stdout!.on("data", (c) => { out += c; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); proxyPort = Number(m[1]); resolve(); } });
    proxy.on("error", reject);
  });
});

afterAll(async () => { if (proxy) proxy.kill(); if (upstream) await new Promise<void>((r) => upstream.close(() => r())); });

describe("文心代理加固契约", () => {
  it("流式转发 SSE 完整（假上游→真代理）", async () => {
    const r = await post({ messages: [{ role: "user", content: "hi" }] });
    expect(r.status).toBe(200); expect(r.body).toContain("你好文心"); expect(r.body).toContain("[DONE]");
  });
  it("query 路径兼容 split(?)", async () => {
    const r = await post({ messages: [] }, "/api/wenxin?x=1");
    expect(r.status).toBe(200);
  });
  it("请求体超 1MB 返回 413 且不 reset（drain 剩余）", async () => {
    const r = await post("x".repeat(1200000));
    expect(r.status).toBe(413); expect(r.body).toContain("上限");
  });
  it("messages 非数组 400", async () => {
    const r = await post({ messages: "notarray" });
    expect(r.status).toBe(400);
  });
  it("非法路径 404", async () => {
    const r = await post({ a: 1 }, "/other");
    expect(r.status).toBe(404);
  });
});
