import {
  LICENSE_MAX_BODY_BYTES,
  createRateLimiter,
  parseJsonBody,
  processLicense,
} from "../../server/core/license-core.mjs";
import { clientIp, json } from "./helpers.mjs";

const isRateLimited = createRateLimiter(30);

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
