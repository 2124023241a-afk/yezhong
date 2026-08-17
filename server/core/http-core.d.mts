export function parseJsonBody(
  text: string,
  maxBytes: number
): { ok: true; body: Record<string, unknown> } | { ok: false; status: number; error: string };
export function createRateLimiter(limit: number): (key: string) => boolean;
