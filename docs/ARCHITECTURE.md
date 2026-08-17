# 書類AI Architecture

This document describes the repository layout, the request path for server-side
features, and how to migrate the project to another hosting platform.

## Repository map

```text
.
|-- api/                     Vercel serverless function entry points
|-- netlify/functions/       Netlify function entry points
|-- server/
|   `-- core/                Platform-agnostic license and metadata handlers
|-- server.cjs               Local Node static server with the same API routes
|-- vite.config.ts           Dev middleware, OCR assets, SEO metadata injection
|-- src/
|   |-- app/                 Route-level workspaces (invoice, create)
|   |-- components/          Shared React UI and feature components
|   |-- config/              Billing and module configuration
|   |-- lib/                 Domain logic: invoice, OCR, license, quotas
|   |-- tools/               Per-tool UI entry points
|   `-- utils/               Shared converters
|-- public/seo/              Generated Japanese long-tail landing pages
|-- scripts/                 Build checks, unit tests, and browser audits
|-- docs/                    Product, compliance, and release documentation
```

## Server-side request flow

The license and metadata endpoints are implemented once in
`server/core/` and shared by every adapter:

```text
HTTP request
  -> adapter (api/, netlify/functions/, server.cjs, vite dev middleware)
  -> server/core/license-core.mjs or metadata-core.mjs
  -> Creem / Supabase
```

Adapters are thin wrappers. They only handle request/response conversion,
client IP extraction, and in-memory rate limiting. Business rules, validation,
body size limits, provider calls, and response bodies live in `server/core/`.

## Platform matrix

| Runtime | Entry point | Notes |
| --- | --- | --- |
| Local Node | `server.cjs` | Static hosting plus `/api/license` and `/api/metadata` |
| Vercel | `api/license.mjs`, `api/metadata.mjs` | Web-standard `Request`/`Response` |
| Netlify | `netlify/functions/license.mjs`, `netlify/functions/metadata.mjs` | AWS-style `event`/`handler` |
| Vite dev | `vite.config.ts` plugins | Mirrors the same routes during development |

## Adding a new platform

1. Create an entry point that maps the platform request into a parsed JSON body
   and a client identifier.
2. Call `parseJsonBody` / `processLicense` or
   `processMetadataRequest` from `server/core/`.
3. Convert the returned `{ status, json }` into the platform response object.
4. Add the endpoint to the SPA rewrite rules so `/api/*` is not served as
   `index.html`.
5. Run `npm run verify` and the browser audits listed below.

## Environment variables

Required values are documented in `.env.example` and enforced by
`scripts/check-env.cjs`. `VITE_*` values are public; `CREEM_*`, `SUPABASE_*`,
and `METADATA_ENABLED` are server-only and must never be exposed to the client.

## Verification

```bash
npm run verify        # config, lint, unit tests, production build, dist check, API smoke
npm run verify:full   # verify plus all browser/e2e/OCR/UI audits
```

## Migration checklist

- Keep `server/core/` as the single source of truth for API behavior.
- Copy the platform adapter shape from `api/` or `netlify/functions/`.
- Preserve the security headers declared in `vercel.json`, `netlify.toml`,
  and `server.cjs`.
- Keep `/api/*` outside the SPA fallback rewrite.
- Copy `server/core/` into the runtime image when deploying `server.cjs`
  (see `Dockerfile`).
