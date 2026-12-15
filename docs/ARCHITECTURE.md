# 業種AI Architecture

This document describes the repository layout, the request path for server-side
features, and how to migrate the project to another hosting platform.

## Repository map

```text
.
|-- api/                     Vercel serverless function entry points
|-- netlify/functions/       Netlify function entry points
|-- server/
|   `-- core/                Platform-agnostic license, metadata, analytics, shared-files handlers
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

The license, metadata, analytics, and shared-files endpoints are implemented
once in `server/core/` and shared by every adapter:

```text
HTTP request
  -> adapter (api/, netlify/functions/, server.cjs, vite dev middleware)
  -> server/core/license-core.mjs | metadata-core.mjs
     | analytics-core.mjs | shared-files-core.mjs
  -> Creem / Supabase
```

Adapters are thin wrappers. They only handle request/response conversion,
client IP extraction, and in-memory rate limiting. Business rules, validation,
body size limits, provider calls, and response bodies live in `server/core/`.

## Platform matrix

| Runtime | Entry point | Notes |
| --- | --- | --- |
| Local Node | `server.cjs` | Static hosting plus `/api/license`, `/api/metadata`, `/api/analytics`, `/api/shared-files` |
| Vercel | `api/*.mjs` | Web-standard `Request`/`Response` per endpoint |
| Netlify | `netlify/functions/*.mjs` | AWS-style `event`/`handler` per endpoint |
| Vite dev | `vite.config.ts` plugins | Mirrors the same routes during development |

## Adding a new platform

1. Create an entry point that maps the platform request into a parsed JSON body
   and a client identifier.
2. Call `parseJsonBody` / `processLicense`,
   `processMetadataRequest`, `processAnalyticsRequest`, or
   `processSharedFilesRequest` from `server/core/`.
3. Convert the returned `{ status, json }` into the platform response object.
4. Add the endpoint to the SPA rewrite rules so `/api/*` is not served as
   `index.html`.
5. Run `npm run verify` and the browser audits listed below.

## Environment variables

Required values are documented in `.env.example` and enforced by
`scripts/check-env.cjs`. `VITE_*` values are public; `CREEM_*`, `SUPABASE_*`,
`METADATA_ENABLED`, and shared-files settings are server-only and must never
be exposed to the client.

## Verification

```bash
npm run verify        # config, lint, unit tests, production build, dist check, API smoke
npm run verify:full   # verify plus all E2E (invoice/tools/pricing/create/boards),
                      # OCR worker audit, React UI layout audit, static SEO layout audit
npm run verify:launch # verify:full plus ocr-accuracy (requires samples/ocr/labels.json)
```

## Stale build self-healing

Serving a new build never breaks tabs that were opened against an older build, and
never discards unsaved form input:

- `public/sw.js` bumps the cache version on every deploy (`ft-vN`). On activation it
  deletes all older caches and calls `clients.claim()`. A new worker does **not**
  call `skipWaiting()`, so it stays in `waiting` instead of taking over a page
  that may hold unsaved input.
- `src/lib/swUpdate.ts` registers the service worker with `updateViaCache: "none"`.
  When an already-controlled page has a waiting worker it shows the `更新` prompt;
  only that click posts `SKIP_WAITING`, and only the resulting `controllerchange`
  reloads the tab, once. A first install has no controller, so it claims the page
  silently, and a fallback timer reloads if the worker never takes control.
- `src/main.tsx` only wires the prompt; it never reloads the page by itself.
- `src/components/ErrorBoundary.tsx` detects `Failed to fetch dynamically imported
  module` / `Importing a module script failed` and auto-reloads the page instead of
  leaving the user on a stuck error screen.
- `scripts/check-dist.cjs` verifies that every asset referenced by `index.html` and
  every lazy-loaded chunk imported by the entry bundle actually exists in `dist/`, so
  a build that would break after deploy fails CI locally first.

## Invoice / finance feature notes

- **CSV dry-run import** (`src/lib/invoice/importers.ts`): parses freee,
  Money Forward, Yayoi, and generic CSV, then validates dates, amounts, account
  categories, tax rates, and debit/credit balance **without importing** anything.
  Wired into `src/components/invoice/ImportPanel.tsx`. Everything runs on-device.
- **Industry templates** (`INDUSTRY_TEMPLATES` in `src/lib/invoice/creator.ts`):
  one-click presets (construction, IT, consulting, retail, medical, education,
  freelance) that pre-fill payment method, payment term, notes, and item rows in
  `InvoiceCreator`.
- **Compliance trust messaging**: the Home trust strip and pricing page surface
  qualified-invoice (インボイス), e-Bookkeeping Act (電子帳簿保存法), and accounting
  software integration as trust points. The privacy policy notes the shared-files
  exception to local-only processing.

## Industry template packs

The app targets multiple industries through reusable "industry packs"
(`src/config/industryPacks.ts`) instead of separate products. Each pack defines
supported document types, ledger categories, and compliance considerations for
one industry (accounting/tax, hospitality, real estate, manufacturing,
logistics, customer support, recruiting/HR, legal, medical admin, translation).
Ready packs are surfaced on the home page by `src/components/IndustryPacks.tsx`;
choosing one stores `ft-industry` and routes to the invoice workspace.

`InvoiceCreator` reads `ft-industry` on mount, applies the matching preset from
`INDUSTRY_TEMPLATES` (`src/lib/invoice/creator.ts`, which also carries
hospitality / real estate / manufacturing / logistics presets), and shows an
industry badge in the toolbar. Compliance copy in packs is deliberately
conservative (e.g. "confirm with a professional") and never promises legal or
tax outcomes.

## Localization

- `src/components/AppLocaleProvider.tsx` holds the active locale (ja / en / zh),
  persisted in `localStorage` under `ft-app-locale` and defaulting to the
  browser language. A selector in the top navigation calls `setLocale`.
- `src/lib/i18n.ts` (app) and `src/lib/invoice/i18n.ts` (invoice) define all
  strings in three languages; `LegalPage` reads the same locale so policies
  render in the user's language.

## Shared files

- `server/core/shared-files-core.mjs` writes an `audit_log` array on each row
  (upload / delete events with actor and timestamp) so operations are traceable.
  Delete appends a `delete` event before removing the row.
- An optional `SUPABASE_SHARED_FILES_ACCESS_KEY` gates every shared-files request
  (401 without a matching `?key=`), a lightweight ACL on top of the
  company/department namespace. The client collects it in `SharedFiles.tsx` and
  stores it in `localStorage` (`ft-share-access-key`).
- The client renders audit and data-residency notes in `SharedFiles.tsx` so users
  understand that shared files live in their organization's own storage while
  OCR/conversion stays on-device.

## Hardening

- Serverless adapters (`api/*.mjs`, `netlify/functions/*.mjs`) share helpers
  (`api/helpers.mjs`, `netlify/functions/helpers.mjs`): `clientIp` prefers
  `x-real-ip` and otherwise takes the LAST `x-forwarded-for` entry so a spoofed
  first entry cannot rotate the rate-limit key; `json()` applies the full CSP,
  HSTS, COOP, and CORP headers in addition to the base four.
- `xlsx` is pinned to the SheetJS CDN tarball in `package-lock.json` (the official
  npm release is retired), keeping the supply-chain pin but documenting it.

## CSV import into the ledger

`ImportPanel` runs a dry-run (`validateInvoiceCsv`) then lets the user confirm
before `parseInvoiceCsvToItems` converts validated rows (freee / Money Forward /
Yayoi / generic) into ledger items via `importCsvItems` in `InvoiceWorkspace`.
Only rows that pass validation are imported, so preview and result stay in sync.

## InvoiceCreator ↔ workspace interop

`InvoiceCreator` loads workspace clients from IndexedDB
(`loadInvoiceClientsAsync`) and shows a "業種AIの顧客から選択" selector, so a
client managed in the invoice workspace can be reused when creating documents.

## Migration checklist

- Keep `server/core/` as the single source of truth for API behavior.
- Copy the platform adapter shape from `api/` or `netlify/functions/`.
- Preserve the security headers declared in `vercel.json`, `netlify.toml`,
  and `server.cjs`.
- Keep `/api/*` outside the SPA fallback rewrite.
- Copy `server/core/` into the runtime image when deploying `server.cjs`
  (see `Dockerfile`).
