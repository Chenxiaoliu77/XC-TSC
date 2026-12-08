import { describe, it, expect, beforeEach } from "vitest";
import { hasVault, loadRaw, saveVault, decryptVault, eraseVault, VAULT_KEY } from "../src/services/storage";
import { deriveKey, newSalt, encryptJSON } from "../src/services/crypto";
import type { VaultData } from "../src/types";

// node 环境 stub localStorage（storage 服务只依赖 getItem/setItem/removeItem）
const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k)
};
Object.defineProperty(globalThis, "localStorage", { value: localStorageStub, configurable: true });

const toBytes = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64"));

const data: VaultData = { version: 1, demoMode: true, models: [], history: [] };

describe("storage", () => {
  beforeEach(() => {
    store.clear();
    globalThis.btoa = (s: string) => Buffer.from(s, "binary").toString("base64");
    globalThis.atob = (s: string) => Buffer.from(s, "base64").toString("binary");
  });

  it("空库 hasVault=false，loadRaw 返回 null", () => {
    expect(hasVault()).toBe(false);
    expect(loadRaw()).toBeNull();
  });

  it("保存后 hasVault=true，解密往返含 demoMode", async () => {
    const salt = newSalt();
    const key = await deriveKey("口令", toBytes(salt));
    await saveVault(data, key, salt);
    expect(hasVault()).toBe(true);
    const env = loadRaw()!;
    expect(env.v).toBe(1);
    const back = await decryptVault(env, key);
    expect(back.demoMode).toBe(true);
    expect(back.version).toBe(1);
  });

  it("解密后错误口令抛 InvalidPassphrase", async () => {
    const salt = newSalt();
    const key = await deriveKey("正确", toBytes(salt));
    await saveVault(data, key, salt);
    const wrong = await deriveKey("错误", toBytes(salt));
    await expect(decryptVault(loadRaw()!, wrong)).rejects.toThrow("InvalidPassphrase");
  });

  it("旧数据（无 demoMode 字段）可解密且 demoMode 归 false", async () => {
    const salt = newSalt();
    const key = await deriveKey("口令", toBytes(salt));
    const legacy: VaultData = { version: 1, models: [], history: [] };
    await saveVault(legacy, key, salt);
    const back = await decryptVault(loadRaw()!, key);
    expect(back.demoMode).toBeUndefined();
  });

  it("eraseVault 清除后回到空库", async () => {
    const salt = newSalt();
    const key = await deriveKey("口令", toBytes(salt));
    await saveVault(data, key, salt);
    eraseVault();
    expect(hasVault()).toBe(false);
  });
});
