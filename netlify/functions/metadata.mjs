import {
  METADATA_MAX_BODY_BYTES,
  createRateLimiter,
  metadataConfigured,
  parseJsonBody,
  processMetadataRequest,
} from "../../server/core/metadata-core.mjs";
import { clientIp, json } from "./helpers.mjs";

const isRateLimited = createRateLimiter(120);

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
