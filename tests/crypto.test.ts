import { describe, it, expect } from "vitest";
import { deriveKey, newSalt, encryptJSON, decryptJSON } from "../src/services/crypto";
import type { VaultData } from "../src/types";

const toBytes = (b64: string) => Uint8Array.from(Buffer.from(b64, "base64"));

const sample: VaultData = {
  version: 1,
  demoMode: false,
  models: [{ id: "m1", name: "测试模型", baseURL: "https://api.test.com", apiKey: "sk-test", modelId: "gpt-x", createdAt: 1 }],
  history: []
};

describe("crypto", () => {
  it("加密解密往返无损", async () => {
    const salt = toBytes(newSalt());
    const key = await deriveKey("口令abc", salt);
    const env = await encryptJSON(sample, key);
    const back = await decryptJSON<VaultData>(env, key);
    expect(back).toEqual(sample);
  });

  it("每次加密 IV 不同", async () => {
    const salt = toBytes(newSalt());
    const key = await deriveKey("口令abc", salt);
    const a = await encryptJSON(sample, key);
    const b = await encryptJSON(sample, key);
    expect(a.iv).not.toBe(b.iv);
  });

  it("错误口令抛 InvalidPassphrase", async () => {
    const salt = toBytes(newSalt());
    const key = await deriveKey("正确口令", salt);
    const env = await encryptJSON(sample, key);
    const wrong = await deriveKey("错误口令", salt);
    await expect(decryptJSON(env, wrong)).rejects.toThrow("InvalidPassphrase");
  });

  it("newSalt base64 解出 16 字节且随机", () => {
    const a = newSalt();
    const b = newSalt();
    expect(Buffer.from(a, "base64").length).toBe(16);
    expect(a).not.toBe(b);
  });
});
