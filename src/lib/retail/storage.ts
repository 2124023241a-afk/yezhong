// 小売・飲食経費ボード専用の IndexedDB ストレージ（端内完結）。

import type { RetailExpense, RetailRevenue } from "./types";
import { hasStringId, sanitizeArray } from "../sanitize";

const DB_NAME = "ft-retail-ai";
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

const EXPENSES_KEY = "expenses";
const REVENUES_KEY = "revenues";

export async function loadExpensesAsync(): Promise<RetailExpense[]> {
  const existing = await dbGet<unknown>(EXPENSES_KEY).catch(() => null);
  return sanitizeArray<RetailExpense>(existing, (x) => hasStringId(x) && "amount" in x);
}

export async function saveExpensesAsync(expenses: RetailExpense[]): Promise<void> {
  await dbPut(EXPENSES_KEY, expenses);
}

export async function loadRevenuesAsync(): Promise<RetailRevenue[]> {
  const existing = await dbGet<unknown>(REVENUES_KEY).catch(() => null);
  return sanitizeArray<RetailRevenue>(existing, (x) => hasStringId(x) && "amount" in x);
}

export async function saveRevenuesAsync(revenues: RetailRevenue[]): Promise<void> {
  await dbPut(REVENUES_KEY, revenues);
}