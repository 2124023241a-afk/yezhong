export function parseJsonBody(text, maxBytes) {
  if (typeof text !== "string") {
    return { ok: false, status: 400, error: "Invalid request body" };
  }
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    return { ok: false, status: 413, error: "Request body is too large" };
  }
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400, error: "Invalid request body" };
  }
}

export function createRateLimiter(limit) {
  const hits = new Map();
  return function isRateLimited(key) {
    const now = Date.now();
    if (hits.size > 10000) {
      for (const [name, value] of hits) {
        if (now - value.start > 60000) hits.delete(name);
      }
    }
    const current = hits.get(key) || { count: 0, start: now };
    if (now - current.start > 60000) {
      current.count = 0;
      current.start = now;
    }
    current.count++;
    hits.set(key, current);
    return current.count > limit;
  };
}
