// 加密 Vault 存储 — docs/03 第 2/3 节（localStorage 单键 pw_vault_v1）
import type { VaultData, VaultEnvelope } from "../types";
import { decryptJSON, encryptJSON } from "./crypto";

const VAULT_KEY = "pw_vault_v1";

export function hasVault(): boolean {
  return localStorage.getItem(VAULT_KEY) !== null;
}

export function loadRaw(): VaultEnvelope | null {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as VaultEnvelope;
  } catch {
    return null;
  }
}

/** 整体加密写入（数据量小，无需增量；docs/03 第 2 节） */
export async function saveVault(data: VaultData, key: CryptoKey, salt: string): Promise<void> {
  const { iv, ct } = await encryptJSON(data, key);
  const envelope: VaultEnvelope = { v: 1, salt, iv, ct };
  localStorage.setItem(VAULT_KEY, JSON.stringify(envelope));
}

/** 解密 Vault；口令错误抛 InvalidPassphrase */
export async function decryptVault(env: VaultEnvelope, key: CryptoKey): Promise<VaultData> {
  const data = await decryptJSON<VaultData>(env, key);
  if (
    data.version !== 1 ||
    !Array.isArray(data.models) ||
    !Array.isArray(data.history) ||
    (data.demoMode !== undefined && typeof data.demoMode !== "boolean")
  ) {
    throw new Error("CorruptedVault");
  }
  return data;
}

/** 清空密文（忘记口令重置用；调用方须先二次确认） */
export function eraseVault(): void {
  localStorage.removeItem(VAULT_KEY);
}
