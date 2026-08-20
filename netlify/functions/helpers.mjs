// Shared request helpers for the Netlify function adapters.

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-eval' blob: data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self' https: http: data: blob:; worker-src 'self' blob:; child-src blob:; object-src 'none'; base-uri 'self'; form-action 'self' https: http:; frame-ancestors 'self'; manifest-src 'self'",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export function json(status, body) {
  return {
    statusCode: status,
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  };
}

// Best-effort client IP for rate limiting. Prefer x-real-ip; otherwise take
// the LAST x-forwarded-for value so a caller-supplied spoofed first entry
// cannot rotate the rate-limit key.
export function clientIp(event) {
  const headers = event.headers || {};
  const real = headers["x-real-ip"];
  if (real && String(real).trim()) return String(real).trim().slice(0, 64);
  const forwarded = headers["x-forwarded-for"] || "";
  if (forwarded) {
    const parts = String(forwarded).split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  return "unknown";
}
