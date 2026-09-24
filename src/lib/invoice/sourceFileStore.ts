// 原票ファイル（PDF/画像）を端末内へ保持する独立 IndexedDB。
// 既存の ft-invoice-ai とは分離し、既存 DB の schema 変更を避ける。

const DB_NAME = "ft-invoice-source-docs";
const DB_VERSION = 1;
const STORE = "files";

interface StoredSourceFile {
  itemId: string;
  file: File;
  savedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "itemId" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        if (dbPromise) dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("source file DB open failed"));
  });
  return dbPromise;
}

export async function saveSourceFileAsync(itemId: string, file: File): Promise<void> {
  if (!itemId) throw new Error("itemId is required");
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put({
      itemId,
      file,
      savedAt: new Date().toISOString(),
    } satisfies StoredSourceFile);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("source file write failed"));
    transaction.onabort = () => reject(transaction.error || new Error("source file write aborted"));
  });
}

export async function loadSourceFilesAsync(ids?: Iterable<string>): Promise<Map<string, File>> {
  const targetIds = ids ? new Set(ids) : null;
  if (targetIds && targetIds.size === 0) return new Map();
  const db = await openDb();
  const records = await new Promise<StoredSourceFile[]>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readonly");
    const request = transaction.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as StoredSourceFile[]);
    request.onerror = () => reject(request.error || new Error("source file read failed"));
  });
  const result = new Map<string, File>();
  for (const record of records) {
    if (!record?.itemId || !record.file) continue;
    if (targetIds && !targetIds.has(record.itemId)) continue;
    result.set(record.itemId, record.file);
  }
  return result;
}

export async function deleteSourceFilesAsync(ids: Iterable<string>): Promise<void> {
  const list = [...new Set(ids)].filter(Boolean);
  if (!list.length) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    for (const id of list) store.delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("source file delete failed"));
    transaction.onabort = () => reject(transaction.error || new Error("source file delete aborted"));
  });
}

export async function clearSourceFilesAsync(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("source file clear failed"));
    transaction.onabort = () => reject(transaction.error || new Error("source file clear aborted"));
  });
}
