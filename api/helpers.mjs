// Shared request helpers for the Vercel serverless adapters.
// Kept dependency-free so each function stays a thin wrapper.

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
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

// Best-effort client IP extraction for rate limiting.
// Serverless platforms overwrite x-forwarded-for with their own value and
// provide the real client IP via x-real-ip (Vercel) or as the last entry of
// x-forwarded-for (Netlify). Prefer x-real-ip, then the LAST x-forwarded-for
// value so a caller-supplied spoofed first entry cannot rotate the key.
export function clientIp(request) {
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for") || "";
  if (forwarded) {
    const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1].slice(0, 64);
  }
  return "unknown";
}
