import {
  METADATA_MAX_BODY_BYTES,
  createRateLimiter,
  metadataConfigured,
  parseJsonBody,
  processMetadataRequest,
} from "../server/core/metadata-core.mjs";
import { clientIp, json } from "./helpers.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(120);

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
  const deleteToken = request.headers.get("x-metadata-delete-token") || "";
  const result = await processMetadataRequest({ method, body, installId, deleteToken });
  return json(result.status, result.json);
}

export async function POST(request) {
  return handle(request, "POST");
}

export async function DELETE(request) {
  return handle(request, "DELETE");
}
