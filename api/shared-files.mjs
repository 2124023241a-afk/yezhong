import {
  SHARED_FILES_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processSharedFilesRequest,
  sharedFilesConfigured,
} from "../server/core/shared-files-core.mjs";
import { clientIp, json } from "./helpers.mjs";

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};

const isRateLimited = createRateLimiter(120);

async function handle(request, method) {
  if (!sharedFilesConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(request))) {
    return json(429, { ok: false, error: "Too many shared file requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const text = await request.text().catch(() => "");
    const parsed = parseJsonBody(text, SHARED_FILES_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const url = new URL(request.url);
  const query = {
    action: url.searchParams.get("action") || "",
    id: url.searchParams.get("id") || "",
    company: url.searchParams.get("company") || "",
    department: url.searchParams.get("department") || "",
    did: url.searchParams.get("did") || "",
  };
  const result = await processSharedFilesRequest({
    method,
    body,
    query,
    headers: request.headers,
  });
  return json(result.status, result.json);
}

export async function POST(request) {
  return handle(request, "POST");
}

export async function GET(request) {
  return handle(request, "GET");
}

export async function DELETE(request) {
  return handle(request, "DELETE");
}
