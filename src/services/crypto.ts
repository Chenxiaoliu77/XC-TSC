// WebCrypto 加密服务 — docs/06 第 2 节（AES-GCM-256 + PBKDF2-SHA256 ×250k）

const PBKDF2_ITERATIONS = 250_000;

function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function b64ToBuf(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/** 口令 → AES-GCM-256 CryptoKey（盐由调用方持有并随密文存明文） */
export async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const passKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase) as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    passKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** 生成 16 字节随机盐（base64） */
export function newSalt(): string {
  return bufToB64(crypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer);
}

/** 加密任意可序列化数据 → { iv, ct }（base64）；GCM 认证加密 */
export async function encryptJSON(data: unknown, key: CryptoKey): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const plain = encoder.encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    plain as BufferSource
  );
  return { iv: bufToB64(iv.buffer as ArrayBuffer), ct: bufToB64(cipher) };
}

/** 解密 { iv, ct } → 数据；口令错误/密文被篡改时 GCM 认证失败 → InvalidPassphrase */
export async function decryptJSON<T>(env: { iv: string; ct: string }, key: CryptoKey): Promise<T> {
  try {
    const iv = b64ToBuf(env.iv);
    const ct = b64ToBuf(env.ct);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    throw new Error("InvalidPassphrase");
  }
}
