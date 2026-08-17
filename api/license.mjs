import {
  LICENSE_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processLicense,
} from "../server/core/license-core.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(30);

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  return forwarded.split(",")[0].trim() || "unknown";
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "SAMEORIGIN",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
  });
}

export async function POST(request) {
  const text = await request.text().catch(() => "");
  const parsed = parseJsonBody(text, LICENSE_MAX_BODY_BYTES);
  if (!parsed.ok) {
    return json(parsed.status, { valid: false, error: parsed.error });
  }
  if (isRateLimited(clientIp(request))) {
    return json(429, { valid: false, error: "Too many license requests. Try again later." });
  }
  const result = await processLicense(parsed.body);
  return json(result.status, result.json);
}
