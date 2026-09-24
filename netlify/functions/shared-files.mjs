import {
  SHARED_FILES_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processSharedFilesRequest,
  sharedFilesConfigured,
} from "../../server/core/shared-files-core.mjs";
import { clientIp, json } from "./helpers.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(120);

export async function handler(event) {
  const method = (event.httpMethod || "GET").toUpperCase();
  if (!["POST", "GET", "DELETE"].includes(method)) {
    return json(405, { ok: false, error: "Method not allowed" });
  }
  if (!sharedFilesConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(event))) {
    return json(429, { ok: false, error: "Too many shared file requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const parsed = parseJsonBody(event.body || "", SHARED_FILES_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const url = new URL(event.rawUrl || `https://localhost${event.path || "/"}`, "https://localhost");
  const query = {
    action: url.searchParams.get("action") || (event.queryStringParameters || {}).action || "",
    id: url.searchParams.get("id") || (event.queryStringParameters || {}).id || "",
    company: url.searchParams.get("company") || (event.queryStringParameters || {}).company || "",
    department: url.searchParams.get("department") || (event.queryStringParameters || {}).department || "",
    did: url.searchParams.get("did") || (event.queryStringParameters || {}).did || "",
  };
  const result = await processSharedFilesRequest({
    method,
    body,
    query,
    headers: event.headers,
  });
  return json(result.status, result.json);
}
