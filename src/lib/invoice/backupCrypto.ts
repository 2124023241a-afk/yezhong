const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

export interface EncryptedBackupPayload {
  version: 1;
  algorithm: "AES-GCM";
  salt: string;
  iv: string;
  data: string;
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array<ArrayBuffer>): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    TEXT_ENCODER.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export function isEncryptedBackup(payload: unknown): payload is EncryptedBackupPayload {
  const record = payload as Partial<EncryptedBackupPayload> | null;
  return (
    !!record &&
    record.version === 1 &&
    record.algorithm === "AES-GCM" &&
    typeof record.salt === "string" &&
    typeof record.iv === "string" &&
    typeof record.data === "string"
  );
}

export async function encryptBackupJson(json: string, password: string): Promise<EncryptedBackupPayload> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    TEXT_ENCODER.encode(json)
  );
  return {
    version: 1,
    algorithm: "AES-GCM",
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipher)),
  };
}

export async function decryptBackupJson(
  payload: EncryptedBackupPayload,
  password: string
): Promise<string | null> {
  try {
    const key = await deriveKey(password, base64ToBytes(payload.salt));
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(payload.iv) },
      key,
      base64ToBytes(payload.data)
    );
    return TEXT_DECODER.decode(plain);
  } catch {
    return null;
  }
}
