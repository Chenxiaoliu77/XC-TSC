// 代理健康探针 + 前端静默探测（P3）— 真进程，零 vi.mock
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

let proxy, proxyPort;
let upstream, upstreamPort;

function waitPort(proc, ms = 8000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout waiting proxy port")), ms);
    const onData = (buf) => {
      const m = String(buf).match(/localhost:(\d+)/);
      if (m) { clearTimeout(t); proc.stdout.off("data", onData); resolve(Number(m[1])); }
    };
    proc.stdout.on("data", onData);
    proc.on("exit", (c) => { clearTimeout(t); reject(new Error("proxy exited " + c)); });
  });
}

function get(port, path) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: "127.0.0.1", port, path }, (res) => {
      let b = "";
      res.on("data", (c) => (b += c));
      res.on("end", () => resolve({ status: res.statusCode, body: b, headers: res.headers }));
    });
    req.on("error", reject);
  });
}

beforeAll(async () => {
  upstream = http.createServer((req, res) => { res.writeHead(200); res.end("ok"); });
  await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
  upstreamPort = upstream.address().port;
  proxy = spawn(process.execPath, ["server/proxy.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: "0", WENXIN_API_KEY: "test-key-for-health", WENXIN_UPSTREAM: "http://127.0.0.1:" + upstreamPort + "/v1/chat/completions" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proxyPort = await waitPort(proxy);
}, 20000);

afterAll(() => {
  try { proxy?.kill(); } catch {}
  try { upstream?.close(); } catch {}
});

describe("代理 /api/health 探针", () => {
  it("就绪时返回 ok + hasCredential，且不泄露密钥原文", async () => {
    const r = await get(proxyPort, "/api/health");
    expect(r.status).toBe(200);
    const box = JSON.parse(r.body);
    expect(box.ok).toBe(true);
    expect(box.hasCredential).toBe(true);
    expect(box.model).toBeTruthy();
    expect(r.body).not.toContain("test-key-for-health");
  });

  it("不暴露完整上游 URL 路径（仅主机名）", async () => {
    const r = await get(proxyPort, "/api/health");
    const box = JSON.parse(r.body);
    expect(box.upstream).toContain("127.0.0.1");
    expect(box.upstream).not.toContain("/v1/chat/completions");
  });

  it("未配置凭据时 hasCredential=false 但 ok 仍 true（代理进程健康）", async () => {
    const p2 = spawn(process.execPath, ["server/proxy.mjs"], {
      cwd: ROOT,
      env: { ...process.env, PORT: "0", WENXIN_API_KEY: "" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const port2 = await waitPort(p2);
    try {
      const r = await get(port2, "/api/health");
      const box = JSON.parse(r.body);
      expect(box.ok).toBe(true);
      expect(box.hasCredential).toBe(false);
    } finally { p2.kill(); }
  }, 20000);

  it("未知路径仍 404（health 不扩大路由面）", async () => {
    const r = await get(proxyPort, "/api/nope");
    expect(r.status).toBe(404);
  });
});
