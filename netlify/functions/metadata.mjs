import {
  METADATA_MAX_BODY_BYTES,
  createRateLimiter,
  metadataConfigured,
  parseJsonBody,
  processMetadataRequest,
} from "../../server/core/metadata-core.mjs";

const isRateLimited = createRateLimiter(120);

function clientIp(event) {
  const forwarded = event.headers?.["x-forwarded-for"] || event.headers?.["x-real-ip"] || "";
  return String(forwarded).split(",")[0].trim() || "unknown";
}

function json(status, body) {
  return {
    statusCode: status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "SAMEORIGIN",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
    body: JSON.stringify(body),
  };
}

export async function handler(event) {
  const method = event.httpMethod;
  if (method !== "POST" && method !== "DELETE") {
    return json(405, { ok: false, error: "Method not allowed" });
  }
  if (!metadataConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(event))) {
    return json(429, { ok: false, error: "Too many metadata requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const parsed = parseJsonBody(event.body || "", METADATA_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const params = new URLSearchParams(event.queryStringParameters || {});
  const installId = params.get("installId") || "";
  const result = await processMetadataRequest({ method, body, installId });
  return json(result.status, result.json);
}
