/** 统一 ID 生成（审查建议 1.2）：crypto.randomUUID 优先，降级时间戳+随机数。 */
export function uid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}