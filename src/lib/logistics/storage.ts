// 物流・運送ボード専用の IndexedDB ストレージ（端内完結）。

import type { LogisticsTrip, LogisticsVehicle } from "./types";
import { hasStringId, sanitizeArray } from "../sanitize";

const DB_NAME = "ft-logistics-ai";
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

const VEHICLES_KEY = "vehicles";
const TRIPS_KEY = "trips";

export async function loadVehiclesAsync(): Promise<LogisticsVehicle[]> {
  const existing = await dbGet<unknown>(VEHICLES_KEY).catch(() => null);
  return sanitizeArray<LogisticsVehicle>(existing, (x) => hasStringId(x) && "plate" in x);
}

export async function loadTripsAsync(): Promise<LogisticsTrip[]> {
  const existing = await dbGet<unknown>(TRIPS_KEY).catch(() => null);
  return sanitizeArray<LogisticsTrip>(existing, (x) => hasStringId(x) && "client" in x);
}

export async function saveVehiclesAsync(vehicles: LogisticsVehicle[]): Promise<void> {
  await dbPut(VEHICLES_KEY, vehicles);
}

export async function saveTripsAsync(trips: LogisticsTrip[]): Promise<void> {
  await dbPut(TRIPS_KEY, trips);
}