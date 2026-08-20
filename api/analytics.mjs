import {
  ANALYTICS_MAX_BODY_BYTES,
  createRateLimiter,
  analyticsConfigured,
  parseJsonBody,
  processAnalyticsRequest,
} from "../server/core/analytics-core.mjs";
import { clientIp, json } from "./helpers.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(120);

async function handle(request, method) {
  if (!analyticsConfigured()) {
    return json(200, { ok: true, disabled: true });
  }
  if (isRateLimited(clientIp(request))) {
    return json(429, { ok: false, error: "Too many analytics requests. Try again later." });
  }
  let body = null;
  if (method === "POST") {
    const text = await request.text().catch(() => "");
    const parsed = parseJsonBody(text, ANALYTICS_MAX_BODY_BYTES);
    if (!parsed.ok) {
      return json(parsed.status, { ok: false, error: parsed.error });
    }
    body = parsed.body;
  }
  const url = new URL(request.url);
  const token = url.searchParams.get("token") || "";
  const result = await processAnalyticsRequest({ method, body, token });
  return json(result.status, result.json);
}

export async function POST(request) {
  return handle(request, "POST");
}

export async function GET(request) {
  return handle(request, "GET");
}
