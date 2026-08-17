export const METADATA_MAX_BODY_BYTES: number;
export const METADATA_ALLOWED_KEYS: Set<string>;
export function metadataConfigured(): boolean;
export function sanitizeMetadata(
  record: Record<string, unknown>
): Record<string, unknown> | null;
export function writeMetadata(record: Record<string, unknown>): Promise<boolean>;
export function deleteMetadata(installId: string): Promise<boolean>;
export function processMetadataRequest(input: {
  method: string;
  body?: Record<string, unknown> | null;
  installId?: string;
}): Promise<{ status: number; json: Record<string, unknown> }>;
export { createRateLimiter, parseJsonBody } from "./http-core.mjs";
