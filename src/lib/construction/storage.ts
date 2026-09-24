// 建設業ボード専用の IndexedDB ストレージ（端内完結）。
// 共通エンジン（業種AI等）とは別 DB にすることで、ボード単位で
// データを分離して管理できる（プラットフォームのボード分離設計）。

import type {
  ConstructionCostDocument,
  ConstructionInspection,
  ConstructionLog,
  ConstructionPhase,
  ConstructionPhoto,
  ConstructionProject,
} from "./types";
import { hasStringId, sanitizeArray } from "../sanitize";
import { imageTooLarge } from "../imageGuard";

const DB_NAME = "ft-construction-ai";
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

const PROJECTS_KEY = "projects";
const PHOTOS_KEY = "photos";
const LOGS_KEY = "logs";
const PHASES_KEY = "phases";
const INSPECTIONS_KEY = "inspections";
const COSTS_KEY = "costs";

export async function loadProjectsAsync(): Promise<ConstructionProject[]> {
  const existing = await dbGet<unknown>(PROJECTS_KEY).catch(() => null);
  return sanitizeArray<ConstructionProject>(existing, (x) => hasStringId(x) && "name" in x);
}

export async function loadPhotosAsync(): Promise<ConstructionPhoto[]> {
  const existing = await dbGet<unknown>(PHOTOS_KEY).catch(() => null);
  return sanitizeArray<ConstructionPhoto>(existing, (x) => hasStringId(x) && "projectId" in x);
}

export async function loadLogsAsync(): Promise<ConstructionLog[]> {
  const existing = await dbGet<unknown>(LOGS_KEY).catch(() => null);
  return sanitizeArray<ConstructionLog>(existing, (x) => hasStringId(x) && "projectId" in x);
}

export async function loadPhasesAsync(): Promise<ConstructionPhase[]> {
  const existing = await dbGet<unknown>(PHASES_KEY).catch(() => null);
  return sanitizeArray<ConstructionPhase>(existing, (x) => hasStringId(x) && "projectId" in x);
}

export async function loadInspectionsAsync(): Promise<ConstructionInspection[]> {
  const existing = await dbGet<unknown>(INSPECTIONS_KEY).catch(() => null);
  return sanitizeArray<ConstructionInspection>(existing, (x) => hasStringId(x) && "projectId" in x);
}

export async function loadCostsAsync(): Promise<ConstructionCostDocument[]> {
  const existing = await dbGet<unknown>(COSTS_KEY).catch(() => null);
  return sanitizeArray<ConstructionCostDocument>(existing, (x) => hasStringId(x) && "projectId" in x);
}

export async function saveProjectsAsync(projects: ConstructionProject[]): Promise<void> {
  await dbPut(PROJECTS_KEY, projects);
}

export async function savePhotosAsync(photos: ConstructionPhoto[]): Promise<void> {
  await dbPut(PHOTOS_KEY, photos);
}

export async function saveLogsAsync(logs: ConstructionLog[]): Promise<void> {
  await dbPut(LOGS_KEY, logs);
}

export async function savePhasesAsync(phases: ConstructionPhase[]): Promise<void> {
  await dbPut(PHASES_KEY, phases);
}

export async function saveInspectionsAsync(inspections: ConstructionInspection[]): Promise<void> {
  await dbPut(INSPECTIONS_KEY, inspections);
}

export async function saveCostsAsync(costs: ConstructionCostDocument[]): Promise<void> {
  await dbPut(COSTS_KEY, costs);
}

// 画像を端内で縮小して dataURL 化する（写真台帳用・容量節約）。
export function resizeImage(file: File, maxDim = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        if (imageTooLarge(img.naturalWidth, img.naturalHeight)) {
          throw new Error("image too large");
        }
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no canvas");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch (err) {
        reject(err instanceof Error ? err : new Error("image resize failed"));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image load failed"));
    };
    img.src = url;
  });
}
