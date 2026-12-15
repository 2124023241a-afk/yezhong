import { createRateLimiter, parseJsonBody } from "./http-core.mjs";

export const DEFAULT_INSTANCE_NAME = "shorui-ai-web";
export const LICENSE_MAX_BODY_BYTES = 65536;
export const BOARD_IDS = ["accounting", "construction", "care", "logistics", "retail"];

export function splitEnvList(value) {
  return (value || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function licenseProductsConfigured() {
  return [
    process.env.CREEM_PRODUCT_IDS,
    process.env.CREEM_TOKEN_PRODUCT_IDS,
    process.env.CREEM_INVOICE_PRODUCT_IDS,
    process.env.CREEM_INVOICE_TOKEN_PRODUCT_IDS,
    process.env.CREEM_BOARD_PRODUCT_IDS,
  ].some((value) => splitEnvList(value).length > 0);
}

// Format: accounting=prod_a,construction=prod_b,care=prod_c
// A board may have multiple product IDs separated by "|".
export function boardProductMap() {
  const map = Object.fromEntries(BOARD_IDS.map((id) => [id, []]));
  for (const entry of splitEnvList(process.env.CREEM_BOARD_PRODUCT_IDS)) {
    const separator = entry.includes("=") ? "=" : ":";
    const splitAt = entry.indexOf(separator);
    if (splitAt < 1) continue;
    const boardId = entry.slice(0, splitAt).trim();
    const productIds = entry.slice(splitAt + 1).split("|").map((id) => id.trim()).filter(Boolean);
    if (!BOARD_IDS.includes(boardId) || !productIds.length) continue;
    map[boardId].push(...productIds);
  }
  return map;
}

export function resolveBoardEntitlements(data) {
  const productId = String(data?.product_id || "");
  if (!productId) return [];
  const map = boardProductMap();
  return BOARD_IDS.filter((boardId) => map[boardId].includes(productId));
}

export function isAllowedProduct(data) {
  const allowed = [
    ...splitEnvList(process.env.CREEM_PRODUCT_IDS),
    ...splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS),
    ...splitEnvList(process.env.CREEM_INVOICE_PRODUCT_IDS),
    ...splitEnvList(process.env.CREEM_INVOICE_TOKEN_PRODUCT_IDS),
    ...Object.values(boardProductMap()).flat(),
  ];
  if (!allowed.length) return false;
  return allowed.includes(String(data?.product_id));
}

export function resolvePlan(data) {
  const productId = String(data?.product_id || "");
  if (resolveBoardEntitlements(data).length) return "board";
  const invoiceProductIds = splitEnvList(process.env.CREEM_INVOICE_PRODUCT_IDS);
  const invoiceTokenProductIds = splitEnvList(process.env.CREEM_INVOICE_TOKEN_PRODUCT_IDS);
  const tokenProductIds = splitEnvList(process.env.CREEM_TOKEN_PRODUCT_IDS);
  if (invoiceProductIds.length && invoiceProductIds.includes(productId)) return "invoice_pro";
  if (invoiceTokenProductIds.length && invoiceTokenProductIds.includes(productId)) return "invoice_tokens";
  return tokenProductIds.length && tokenProductIds.includes(productId) ? "tokens" : "pro";
}

export function extractInstance(data) {
  const instance = Array.isArray(data?.instance) ? data.instance[0] : data?.instance;
  return instance?.id || "";
}

export function providerError(data, fallback) {
  return data?.error?.message || data?.message || data?.error || fallback;
}

export async function processLicense(body) {
  const apiKey = process.env.CREEM_API_KEY;
  if (!apiKey) {
    return { status: 503, json: { valid: false, error: "License service is not configured" } };
  }
  if (!licenseProductsConfigured()) {
    return { status: 503, json: { valid: false, error: "License products are not configured" } };
  }

  let { action, key, instance, instanceId } = body || {};
  if (!["activate", "validate", "deactivate"].includes(action)) {
    return { status: 400, json: { valid: false, error: "Unsupported action" } };
  }
  if (typeof key !== "string" || !key.trim()) {
    return { status: 400, json: { valid: false, error: "License key is required" } };
  }

  const payload = { key: key.trim() };
  if (action === "activate") {
    payload.instance_name = typeof instance === "string" && instance.trim()
      ? instance.trim()
      : DEFAULT_INSTANCE_NAME;
  }
  if (action === "validate") {
    if (typeof instanceId === "string" && instanceId) {
      payload.instance_id = instanceId;
    } else {
      action = "activate";
      payload.instance_name = typeof instance === "string" && instance.trim()
        ? instance.trim()
        : DEFAULT_INSTANCE_NAME;
    }
  }
  if (action === "deactivate") {
    if (typeof instanceId !== "string" || !instanceId) {
      return { status: 400, json: { valid: false, error: "Instance ID is required" } };
    }
    payload.instance_id = instanceId;
  }

  let data;
  try {
    const apiBase = process.env.CREEM_API_BASE || "https://api.creem.io/v1";
    const res = await fetch(`${apiBase}/licenses/${action}`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: res.status >= 500 ? 502 : 400,
        json: { valid: false, error: providerError(data, "License provider error") },
      };
    }
  } catch {
    return { status: 502, json: { valid: false, error: "License provider is unreachable" } };
  }

  if (action !== "deactivate" && !isAllowedProduct(data)) {
    return { status: 403, json: { valid: false, error: "License does not belong to this product" } };
  }

  return {
    status: 200,
    json: {
      activated: action === "activate" && data.status === "active",
      deactivated: action === "deactivate",
      valid: action !== "deactivate" && data.status === "active",
      instanceId: extractInstance(data) || instanceId || "",
      plan: action === "deactivate" ? null : resolvePlan(data),
      boards: action === "deactivate" ? [] : resolveBoardEntitlements(data),
      error: providerError(data, ""),
    },
  };
}

export { createRateLimiter, parseJsonBody };
