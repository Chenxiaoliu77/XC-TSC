/**
 * rAF 合帧写入器：高频 SSE delta 先入缓冲区，每个动画帧合并成一次提交，
 * 把「每 delta 一次 Vue 响应式更新」降为「每帧一次」。无 rAF 环境（Node/测试）降级为同步提交。
 * 用法：const w = createFrameWriter((v) => { store.optimized = v; }); w.push(delta); w.flush() 收尾。
 */
export function createFrameWriter(commit: (whole: string) => void) {
  let buf = "";
  let raf = 0;
  const write = () => { raf = 0; if (buf) { commit(buf); buf = ""; } };
  return {
    push(chunk: string) {
      buf += chunk;
      if (typeof requestAnimationFrame === "function") {
        if (!raf) raf = requestAnimationFrame(write);
      } else write();
    },
    flush() { if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf); raf = 0; write(); },
  };
}