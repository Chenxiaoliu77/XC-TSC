// tests/frame-and-utils.test.ts — rAF 合帧写入器 / uid 唯一 ID
import { describe, it, expect, vi, afterEach } from "vitest";
import { createFrameWriter } from "../src/utils/frameWriter";
import { uid } from "../src/utils/id";

afterEach(() => { vi.unstubAllGlobals(); });

describe("createFrameWriter", () => {
  it("无 rAF 环境：push 立即提交（Node 降级路径）", () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    vi.stubGlobal("cancelAnimationFrame", undefined);
    const commits: string[] = [];
    const w = createFrameWriter((v) => commits.push(v));
    w.push("He"); w.push("llo");
    expect(commits).toEqual(["He", "llo"]);
    w.flush();
    expect(commits.length).toBe(2); // flush 空缓冲不重复提交
  });

  it("有 rAF：多 chunk 合为一帧一次提交；flush 清未决帧", () => {
    let cb: (() => void) | null = null;
    const raf = vi.fn((fn: () => void) => { cb = fn; return 7; });
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const commits: string[] = [];
    const w = createFrameWriter((v) => commits.push(v));
    w.push("a"); w.push("b");
    expect(commits).toEqual([]);
    expect(raf).toHaveBeenCalledTimes(1);
    cb!(); // 模拟帧到达
    expect(commits).toEqual(["ab"]);
    w.push("c");
    w.flush();
    expect(cancel).toHaveBeenCalledWith(7);
    expect(commits).toEqual(["ab", "c"]);
  });
});

describe("uid", () => {
  it("crypto.randomUUID 可用时返回标准 UUID", () => {
    const stub = { randomUUID: () => "uuid-fixed" };
    vi.stubGlobal("crypto", stub);
    expect(uid()).toBe("uuid-fixed");
  });

  it("crypto 不可用时降级为带前缀的唯一串", () => {
    vi.stubGlobal("crypto", undefined);
    const a = uid();
    expect(a).toMatch(/^id-\d+-[a-z0-9]+$/);
  });
});
