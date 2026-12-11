// tests/proxy-chat.test.ts — 文心代理客户端契约（零依赖，真 SSE 流解析）
import { describe, it, expect, vi, afterEach } from "vitest";
import { chatViaProxy } from "../src/services/proxyChat";
import type { ChatMessage } from "../src/types";

const msgs: ChatMessage[] = [{ role: "user", content: "写一个快速排序" }];
const frame=(content:string)=>"data: "+JSON.stringify({ choices: [{ delta: { content } }] })+String.fromCharCode(10)+String.fromCharCode(10);
const done="data: [DONE]"+String.fromCharCode(10)+String.fromCharCode(10);
const streamFrom=(text:string)=>new ReadableStream({
  start(c){ c.enqueue(new TextEncoder().encode(text)); c.close(); }
});

afterEach(()=>vi.unstubAllGlobals());

describe("chatViaProxy — 文心代理 SSE 解析", ()=>{
  it("正常流式：逐帧吐出并拼接完整文本", async ()=>{
    const body=streamFrom(frame("快速")+frame("排序")+done);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok:true, body }));
    const deltas:string[]=[];
    const out=await chatViaProxy(msgs,{ onDelta:(d)=>deltas.push(d) });
    expect(out).toBe("快速排序");
    expect(deltas.join("")).toBe("快速排序");
  });

  it("代理不可达返回 null（不发两次请求）", async ()=>{
    const f=vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    vi.stubGlobal("fetch", f);
    expect(await chatViaProxy(msgs,{})).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("HTTP 错误返回 null", async ()=>{
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok:false, status:503, body:null }));
    expect(await chatViaProxy(msgs,{})).toBeNull();
  });

  it("无正文流返回 null", async ()=>{
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok:true, body:null }));
    expect(await chatViaProxy(msgs,{})).toBeNull();
  });

  it("忽略非 JSON 帧与 [DONE]，只取有效 delta", async ()=>{
    const body=streamFrom("data: not-json"+String.fromCharCode(10)+String.fromCharCode(10)+frame("OK")+done);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok:true, body }));
    expect(await chatViaProxy(msgs,{})).toBe("OK");
  });

  it("请求体携带 model/messages/stream 且走 /api/wenxin", async ()=>{
    const f=vi.fn().mockResolvedValue({ ok:true, body:streamFrom(done) });
    vi.stubGlobal("fetch", f);
    await chatViaProxy(msgs,{});
    const args=f.mock.calls[0];
    expect(args[0]).toBe("/api/wenxin");
    expect(args[1].method).toBe("POST");
    const payload=JSON.parse(args[1].body);
    expect(payload.stream).toBe(true);
    expect(payload.messages).toEqual(msgs);
    expect(payload.model).toBeTruthy();
  });
});
