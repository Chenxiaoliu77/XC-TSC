// 访客态临时会话 — 刷新不丢、关标签即清（docs/06 第 2 节隐私纪律补充）
// 只承载「先逛逛」的界面草稿：不落 localStorage、不进 Vault、不打日志。
import type { HistoryItem, Iteration } from "../types";

export const GUEST_SESSION_KEY = "pw_guest_session_v1";

export interface GuestSession {
  guestMode: boolean;
  input: string;
  optimized: string;
  ruleId: string;
  iterations: Iteration[];
  history: HistoryItem[];
  savedAt: number;
}

/** 读取访客会话草稿；任何异常（无 sessionStorage / JSON 坏 / 结构不符）都视为没有 */
export function restoreGuestSession(): GuestSession | null {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const box = JSON.parse(raw) as Partial<GuestSession>;
    if (!box || typeof box !== "object") return null;
    if (!Array.isArray(box.history) || !Array.isArray(box.iterations)) return null;
    return {
      guestMode: box.guestMode === true,
      input: typeof box.input === "string" ? box.input : "",
      optimized: typeof box.optimized === "string" ? box.optimized : "",
      ruleId: typeof box.ruleId === "string" ? box.ruleId : "",
      iterations: box.iterations,
      history: box.history,
      savedAt: typeof box.savedAt === "number" ? box.savedAt : 0,
    };
  } catch {
    return null;
  }
}

/** 写入访客会话草稿（静默失败：隐私模式下 sessionStorage 可能不可写） */
export function saveGuestSession(s: Omit<GuestSession, "savedAt">): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    const payload: GuestSession = { ...s, savedAt: Date.now() };
    sessionStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(payload));
  } catch { /* 忽略：不阻断主流程 */ }
}

/** 关闭标签页 / 退出访客态时清除 */
export function clearGuestSession(): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    sessionStorage.removeItem(GUEST_SESSION_KEY);
  } catch { /* 忽略 */ }
}
