import {
  METADATA_MAX_BODY_BYTES,
  createRateLimiter,
  metadataConfigured,
  parseJsonBody,
  processMetadataRequest,
} from "../server/core/metadata-core.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(120);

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

async function handle(request, method) {
  if (!metadataConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(request))) {
    return json(429, { ok: false, error: "Too many metadata requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const text = await request.text().catch(() => "");
    const parsed = parseJsonBody(text, METADATA_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const url = new URL(request.url);
  const installId = url.searchParams.get("installId") || "";
  const result = await processMetadataRequest({ method, body, installId });
  return json(result.status, result.json);
}

export async function POST(request) {
  return handle(request, "POST");
}

export async function DELETE(request) {
  return handle(request, "DELETE");
}
