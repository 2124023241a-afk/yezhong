import {
  LICENSE_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processLicense,
} from "../server/core/license-core.mjs";
import { clientIp, json } from "./helpers.mjs";

export const config = {
  runtime: "nodejs",
};

const isRateLimited = createRateLimiter(30);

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
