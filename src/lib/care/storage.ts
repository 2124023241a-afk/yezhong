// 介護事業所ボード専用の IndexedDB ストレージ（端内完結）。
// ボード単位で別 DB に保存し、データを分離して管理する。

import type { CareBillingDocument, CareCheck, CareClient, CareRecord } from "./types";
import { hasStringId, sanitizeArray } from "../sanitize";

const DB_NAME = "ft-care-ai";
const DB_VERSION = 1;
const STORE = "kv";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

async function dbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readonly");
    const request = transaction.objectStore(STORE).get(key);
    request.onsuccess = () => resolve((request.result as { value?: T } | undefined)?.value ?? null);
    request.onerror = () => reject(request.error || new Error("IndexedDB read failed"));
  });
}

async function dbPut<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).put({ key, value });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB write failed"));
  });
}

const CLIENTS_KEY = "clients";
const RECORDS_KEY = "records";
const CHECKS_KEY = "checks";
const BILLING_DOCUMENTS_KEY = "billing-documents";

export async function loadClientsAsync(): Promise<CareClient[]> {
  const existing = await dbGet<unknown>(CLIENTS_KEY).catch(() => null);
  return sanitizeArray<CareClient>(existing, (x) => hasStringId(x) && "name" in x);
}

export async function loadRecordsAsync(): Promise<CareRecord[]> {
  const existing = await dbGet<unknown>(RECORDS_KEY).catch(() => null);
  return sanitizeArray<CareRecord>(existing, (x) => hasStringId(x) && "clientId" in x);
}

export async function loadChecksAsync(): Promise<CareCheck[]> {
  const existing = await dbGet<unknown>(CHECKS_KEY).catch(() => null);
  return sanitizeArray<CareCheck>(existing, (x) => hasStringId(x) && "itemId" in x);
}

export async function loadBillingDocumentsAsync(): Promise<CareBillingDocument[]> {
  const existing = await dbGet<unknown>(BILLING_DOCUMENTS_KEY).catch(() => null);
  return sanitizeArray<CareBillingDocument>(existing, (x) => hasStringId(x) && "month" in x);
}

export async function saveClientsAsync(clients: CareClient[]): Promise<void> {
  await dbPut(CLIENTS_KEY, clients);
}

export async function saveRecordsAsync(records: CareRecord[]): Promise<void> {
  await dbPut(RECORDS_KEY, records);
}

export async function saveChecksAsync(checks: CareCheck[]): Promise<void> {
  await dbPut(CHECKS_KEY, checks);
}

export async function saveBillingDocumentsAsync(documents: CareBillingDocument[]): Promise<void> {
  await dbPut(BILLING_DOCUMENTS_KEY, documents);
}
