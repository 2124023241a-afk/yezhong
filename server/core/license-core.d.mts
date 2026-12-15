export const DEFAULT_INSTANCE_NAME: string;
export const LICENSE_MAX_BODY_BYTES: number;
export const BOARD_IDS: string[];
export function splitEnvList(value: string | undefined): string[];
export function licenseProductsConfigured(): boolean;
export function boardProductMap(): Record<string, string[]>;
export function resolveBoardEntitlements(data: Record<string, unknown>): string[];
export function isAllowedProduct(data: Record<string, unknown>): boolean;
export function resolvePlan(data: Record<string, unknown>): string;
export function extractInstance(data: Record<string, unknown>): string;
export function providerError(data: Record<string, unknown>, fallback: string): string;
export function processLicense(
  body: Record<string, unknown> | null
): Promise<{ status: number; json: Record<string, unknown> }>;
export { createRateLimiter, parseJsonBody } from "./http-core.mjs";
