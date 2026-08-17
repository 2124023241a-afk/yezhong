import {
  LICENSE_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processLicense,
} from "../../server/core/license-core.mjs";

const isRateLimited = createRateLimiter(30);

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
  if (event.httpMethod !== "POST") {
    return json(405, { valid: false, error: "Method not allowed" });
  }
  const parsed = parseJsonBody(event.body || "", LICENSE_MAX_BODY_BYTES);
  if (!parsed.ok) {
    return json(parsed.status, { valid: false, error: parsed.error });
  }
  if (isRateLimited(clientIp(event))) {
    return json(429, { valid: false, error: "Too many license requests. Try again later." });
  }
  const result = await processLicense(parsed.body);
  return json(result.status, result.json);
}
