import {
  ANALYTICS_MAX_BODY_BYTES,
  createRateLimiter,
  analyticsConfigured,
  parseJsonBody,
  processAnalyticsRequest,
} from "../../server/core/analytics-core.mjs";
import { clientIp, json } from "./helpers.mjs";

const isRateLimited = createRateLimiter(120);

export async function handler(event) {
  const method = event.httpMethod;
  if (method !== "POST" && method !== "GET") {
    return json(405, { ok: false, error: "Method not allowed" });
  }
  if (!analyticsConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(event))) {
    return json(429, { ok: false, error: "Too many analytics requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const parsed = parseJsonBody(event.body || "", ANALYTICS_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const params = new URLSearchParams(event.queryStringParameters || {});
  const token = params.get("token") || "";
  const result = await processAnalyticsRequest({ method, body, token });
  return json(result.status, result.json);
}
