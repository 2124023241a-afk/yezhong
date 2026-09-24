export const SHARED_FILES_MAX_BODY_BYTES: number;
export const SHARED_FILES_MAX_NAME: number;
export const SHARED_FILES_MAX_GROUP: number;
export function sharedFilesConfigured(): boolean;
export function uploadSharedFile(
  record: Record<string, unknown>
): Promise<{ status: number; json: Record<string, unknown> }>;
export function listSharedFiles(
  company: string,
  department: string
): Promise<{ status: number; json: Record<string, unknown> }>;
export function downloadSharedFile(
  id: string,
  company: string,
  department: string
): Promise<{ status: number; json: Record<string, unknown> }>;
export function deleteSharedFile(
  id: string,
  queryDid?: string,
  company?: string,
  department?: string
): Promise<{ status: number; json: Record<string, unknown> }>;
export function processSharedFilesRequest(input: {
  method: string;
  body?: Record<string, unknown> | null;
  query?: Record<string, string>;
  headers?: Headers | Record<string, string | string[] | undefined> | null;
}): Promise<{ status: number; json: Record<string, unknown> }>;
export { createRateLimiter, parseJsonBody } from "./http-core.mjs";
