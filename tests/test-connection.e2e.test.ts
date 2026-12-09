// tests/test-connection.e2e.test.ts — v1.3 连通性测试真实 SSE 端到端（本地 OpenAI 兼容假服务）
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { chat } from "../src/services/llm";
import type { ModelConfig, ChatMessage } from "../src/types";

let server: Server;
let port = 0;
let hits = 0;
let lastBody: Record<string, unknown> = {};

beforeAll(async () => {
  server = createServer((req, res) => {
    hits++;
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url === "/v1/chat/completions" && req.method === "POST") {
        lastBody = JSON.parse(body);
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        // 模拟 OpenAI 兼容流式：分段 SSE + [DONE]
        const send = (delta: string) => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: delta } }] })}\n\n`);
        send("po"); send("ng");
        res.write("data: [DONE]\n\n");
        res.end();
      } else { res.writeHead(404); res.end("not found"); }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
});

afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });

describe("P2 连通性测试真实请求路径", () => {
  it("chat() 对本地 OpenAI 兼容端点发最小 ping 消息并收 SSE 返回（等价 store.testConnection 的请求路径）", async () => {
    const model: ModelConfig = {
      id: "test", name: "fake", baseURL: `http://127.0.0.1:${port}/v1`,
      apiKey: "sk-test", modelId: "fake-model", createdAt: 0,
    };
    const messages: ChatMessage[] = [{ role: "user", content: "ping，只回复 pong" }];
    const chunks: string[] = [];
    const result = await chat(model, messages, { onDelta: (t) => chunks.push(t) });
    expect(hits).toBe(1);
    expect(lastBody.messages).toEqual([{ role: "user", content: "ping，只回复 pong" }]);
    expect((lastBody as { stream: boolean }).stream).toBe(true);
    expect(result).toBe("pong");
    expect(chunks.join("")).toBe("pong");
  });
});
