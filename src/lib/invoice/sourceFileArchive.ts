import type { InvoiceItem } from "./types";
import type { SourceDocumentBackup } from "./backup";

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): ArrayBuffer {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

export async function collectSourceDocumentBackups(
  items: InvoiceItem[],
  sourceFiles: Map<string, File>,
): Promise<SourceDocumentBackup[]> {
  const documents: SourceDocumentBackup[] = [];
  for (const item of items) {
    const file = sourceFiles.get(item.id);
    if (!file) continue;
    documents.push(await sourceFileToBackup(item.id, file, item.fileName, item.sourceFileMime));
  }
  return documents;
}

async function sourceFileToBackup(
  itemId: string,
  file: File,
  fallbackName = "",
  fallbackType = "",
): Promise<SourceDocumentBackup> {
  return {
    itemId,
    name: file.name || fallbackName,
    type: file.type || fallbackType,
    size: file.size,
    lastModified: file.lastModified || 0,
    dataBase64: arrayBufferToBase64(await file.arrayBuffer()),
  };
}

export async function collectAllSourceDocumentBackups(sourceFiles: Map<string, File>): Promise<SourceDocumentBackup[]> {
  const documents: SourceDocumentBackup[] = [];
  for (const [itemId, file] of sourceFiles) {
    documents.push(await sourceFileToBackup(itemId, file));
  }
  return documents;
}

export function sourceDocumentBackupToFile(document: SourceDocumentBackup): File {
  const bytes = base64ToBytes(document.dataBase64);
  if (bytes.byteLength !== document.size) {
    throw new Error(`source document size mismatch: ${document.itemId}`);
  }
  return new File([bytes], document.name, {
    type: document.type,
    lastModified: document.lastModified,
  });
}
