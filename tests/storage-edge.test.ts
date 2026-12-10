// tests/storage-edge.test.ts — storage 服务失败路径：损坏 JSON / 配额超限 / Vault 结构校验
// 真 WebCrypto + 可控 localStorage stub，不 vi.mock 生产模块。
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { hasVault, loadRaw, saveVault, decryptVault, eraseVault, vaultSizeBytes } from "../src/services/storage";
import { deriveKey, newSalt, encryptJSON } from "../src/services/crypto";
import type { VaultData, VaultEnvelope } from "../src/types";

const store = new Map<string, string>();
let setItemImpl: (k: string, v: string) => void = (k, v) => void store.set(k, v);
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => setItemImpl(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  configurable: true,
});

const toBytes = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64"));
const data: VaultData = { version: 1, demoMode: true, models: [], history: [] };
let key: CryptoKey;
let salt: string;

beforeAll(async () => {
  salt = newSalt();
  key = await deriveKey("口令", toBytes(salt));
});
beforeEach(() => {
  store.clear();
  setItemImpl = (k, v) => void store.set(k, v);
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => setItemImpl(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
    configurable: true,
  });
  globalThis.btoa = (s: string) => Buffer.from(s, "binary").toString("base64");
  globalThis.atob = (s: string) => Buffer.from(s, "base64").toString("binary");
});

function quotaError(name: string): Error {
  const e = new Error("quota") as Error & { name: string };
  e.name = name;
  return e;
}
async function corruptEnv(malformed: unknown): Promise<VaultEnvelope> {
  const { iv, ct } = await encryptJSON(malformed, key);
  return { v: 1, salt, iv, ct };
}

describe("storage 失败路径与结构校验", () => {
  it("loadRaw 遇到损坏 JSON 返回 null（不抛错）", () => {
    localStorage.setItem("pw_vault_v1", "{not-valid-json");
    expect(hasVault()).toBe(true);
    expect(loadRaw()).toBeNull();
  });

  it("saveVault 遇 QuotaExceededError 抛可操作中文提示", async () => {
    setItemImpl = () => { throw quotaError("QuotaExceededError"); };
    await expect(saveVault(data, key, salt)).rejects.toThrow("VaultQuotaExceeded：本地存储空间已满，请先导出备份并清理历史记录");
  });

  it("saveVault 遇 Firefox 配额错误 NS_ERROR_DOM_QUOTA_REACHED 同策略", async () => {
    setItemImpl = () => { throw quotaError("NS_ERROR_DOM_QUOTA_REACHED"); };
    await expect(saveVault(data, key, salt)).rejects.toThrow("VaultQuotaExceeded");
  });

  it("saveVault 遇非配额错误原样透传，不伪装成配额提示", async () => {
    setItemImpl = () => { throw new Error("disk-write-denied"); };
    await expect(saveVault(data, key, salt)).rejects.toThrow("disk-write-denied");
  });

  it("decryptVault 版本号非 1 抛 CorruptedVault", async () => {
    await expect(decryptVault(await corruptEnv({ version: 2, models: [], history: [] }), key)).rejects.toThrow("CorruptedVault");
  });

  it("decryptVault models 非数组抛 CorruptedVault", async () => {
    await expect(decryptVault(await corruptEnv({ version: 1, models: {}, history: [] }), key)).rejects.toThrow("CorruptedVault");
  });

  it("decryptVault history 非数组抛 CorruptedVault", async () => {
    await expect(decryptVault(await corruptEnv({ version: 1, models: [], history: {} }), key)).rejects.toThrow("CorruptedVault");
  });

  it("decryptVault demoMode 类型错误抛 CorruptedVault", async () => {
    await expect(decryptVault(await corruptEnv({ version: 1, models: [], history: [], demoMode: "yes" }), key)).rejects.toThrow("CorruptedVault");
  });

  it("vaultSizeBytes 在 Blob 不可用时返回 0", async () => {
    const orig = globalThis.Blob;
    globalThis.Blob = class { constructor() { throw new Error("no blob"); } } as unknown as typeof Blob;
    try { expect(vaultSizeBytes()).toBe(0); }
    finally { globalThis.Blob = orig; }
  });

  it("正常写入-擦除链路仍可用（回归护栏）", async () => {
    await saveVault(data, key, salt);
    expect(hasVault()).toBe(true);
    expect((await decryptVault(loadRaw()!, key)).version).toBe(1);
    eraseVault();
    expect(hasVault()).toBe(false);
  });
});
