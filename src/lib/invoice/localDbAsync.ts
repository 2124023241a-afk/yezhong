import type { InvoiceBatch, InvoiceClient, InvoiceItem, InvoiceTemplate } from "./types";
import type { CorrectionLogEntry } from "./localDb";
import type { IssuerProfile } from "./issuerMaster.ts";
import type { CustomCategoryMap } from "./categoryMaster.ts";
import {
  loadInvoiceBatches,
  loadInvoiceClients,
  loadInvoiceItems,
  loadInvoiceTemplates,
  loadCorrectionLog,
  loadIssuerMaster,
  loadCustomCategoryMap,
  saveInvoiceBatches,
  saveInvoiceClients,
  saveInvoiceItems,
  saveInvoiceTemplates,
  saveIssuerMaster,
  saveCustomCategoryMap,
} from "./localDb";

const DB_NAME = "ft-invoice-ai";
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

const ITEMS_KEY = "items";
const BATCHES_KEY = "batches";
const TEMPLATES_KEY = "templates";
const CLIENTS_KEY = "clients";
const CORRECTIONS_KEY = "corrections";
const ISSUER_MASTER_KEY = "issuerMaster";
const CUSTOM_CATEGORIES_KEY = "customCategories";

async function loadOrMigrate<T>(key: string, legacy: () => T, isItem: (x: unknown) => boolean): Promise<T> {
  try {
    const existing = await dbGet<unknown>(key);
    if (existing !== null && Array.isArray(existing)) {
      return existing.filter(isItem) as unknown as T;
    }
    const value = legacy();
    await dbPut(key, value).catch(() => {});
    return value;
  } catch {
    return legacy();
  }
}

const isValidItem = (x: unknown) => x !== null && typeof x === "object";

export async function loadInvoiceItemsAsync(): Promise<InvoiceItem[]> {
  return loadOrMigrate<InvoiceItem[]>(ITEMS_KEY, loadInvoiceItems, isValidItem);
}

export async function loadInvoiceBatchesAsync(): Promise<InvoiceBatch[]> {
  return loadOrMigrate<InvoiceBatch[]>(BATCHES_KEY, loadInvoiceBatches, isValidItem);
}

export async function loadInvoiceTemplatesAsync(): Promise<InvoiceTemplate[]> {
  return loadOrMigrate<InvoiceTemplate[]>(TEMPLATES_KEY, loadInvoiceTemplates, isValidItem);
}

export async function loadInvoiceClientsAsync(): Promise<InvoiceClient[]> {
  return loadOrMigrate<InvoiceClient[]>(CLIENTS_KEY, loadInvoiceClients, isValidItem);
}

export async function loadCorrectionsAsync(): Promise<CorrectionLogEntry[]> {
  return loadOrMigrate<CorrectionLogEntry[]>(CORRECTIONS_KEY, loadCorrectionLog, isValidItem);
}

export async function loadIssuerMasterAsync(): Promise<IssuerProfile[]> {
  return loadOrMigrate<IssuerProfile[]>(ISSUER_MASTER_KEY, loadIssuerMaster, isValidItem);
}

export async function loadCustomCategoryMapAsync(): Promise<CustomCategoryMap> {
  return loadOrMigrate<CustomCategoryMap>(CUSTOM_CATEGORIES_KEY, loadCustomCategoryMap, isValidItem);
}

export async function saveInvoiceItemsAsync(items: InvoiceItem[]): Promise<void> {
  try {
    await dbPut(ITEMS_KEY, items);
  } catch {
    saveInvoiceItems(items);
  }
}

export async function saveInvoiceBatchesAsync(batches: InvoiceBatch[]): Promise<void> {
  try {
    await dbPut(BATCHES_KEY, batches);
  } catch {
    saveInvoiceBatches(batches);
  }
}

export async function saveInvoiceTemplatesAsync(templates: InvoiceTemplate[]): Promise<void> {
  try {
    await dbPut(TEMPLATES_KEY, templates);
  } catch {
    saveInvoiceTemplates(templates);
  }
}

export async function saveInvoiceClientsAsync(clients: InvoiceClient[]): Promise<void> {
  try {
    await dbPut(CLIENTS_KEY, clients);
  } catch {
    saveInvoiceClients(clients);
  }
}

export async function saveCorrectionsAsync(entries: CorrectionLogEntry[]): Promise<void> {
  try {
    await dbPut(CORRECTIONS_KEY, entries);
  } catch {
    localStorage.setItem("ft-invoice-corrections-v1", JSON.stringify(entries));
  }
}

export async function saveIssuerMasterAsync(profiles: IssuerProfile[]): Promise<void> {
  try {
    await dbPut(ISSUER_MASTER_KEY, profiles);
  } catch {
    saveIssuerMaster(profiles);
  }
}

export async function saveCustomCategoryMapAsync(map: CustomCategoryMap): Promise<void> {
  try {
    await dbPut(CUSTOM_CATEGORIES_KEY, map);
  } catch {
    saveCustomCategoryMap(map);
  }
}

export async function clearInvoiceDatabase(): Promise<void> {
  const db = await openDb().catch(() => null);
  if (!db) return;
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    transaction.objectStore(STORE).clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("IndexedDB clear failed"));
  });
}
