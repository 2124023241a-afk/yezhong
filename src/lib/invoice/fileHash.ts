// 原票ファイル（PDF/画像）の SHA-256 を算出する。
// crypto.subtle は secure context でのみ利用できるため、利用できない環境では
// 空文字を返し、呼び出し側はハッシュなしで処理を継続する。

export async function hashFileSha256(file: File): Promise<string> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return "";
    const buffer = await file.arrayBuffer();
    const digest = await subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return "";
  }
}

export function hasHashSupport(): boolean {
  return !!globalThis.crypto?.subtle;
}
