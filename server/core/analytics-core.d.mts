export const ANALYTICS_MAX_BODY_BYTES: number;
export const ANALYTICS_ALLOWED_EVENTS: Set<string>;
export const ANALYTICS_ALLOWED_KEYS: Set<string>;
export function analyticsAdminToken(
  headers: Headers | Record<string, string | string[] | undefined> | null
): string;
export function analyticsConfigured(): boolean;
export function sanitizeAnalyticsEvent(
  event: Record<string, unknown>
): Record<string, unknown> | null;
export function aggregateStats(
  events: Record<string, unknown>[]
): {
  total: number;
  uniqueDevices: number;
  byEvent: Record<string, number>;
  byDay: Record<string, number>;
  byTool: Record<string, number>;
};
export function writeAnalyticsEvent(record: Record<string, unknown>): Promise<boolean>;
export function readAnalyticsEvents(): Promise<Record<string, unknown>[]>;
export function processAnalyticsRequest(input: {
  method: string;
  body?: Record<string, unknown> | Array<Record<string, unknown>> | null;
  headers?: Headers | Record<string, string | string[] | undefined> | null;
}): Promise<{ status: number; json: Record<string, unknown> }>;
export { createRateLimiter, parseJsonBody } from "./http-core.mjs";
