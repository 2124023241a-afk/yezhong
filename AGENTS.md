# AGENTS.md

This project is a client-side tooling web app (Vite + React + TypeScript). File
processing happens in the browser; `server.cjs` only serves static `dist/` and
the small license/analytics APIs.

## Language

Reply to the user in Simplified Chinese unless they explicitly ask for another
language. Code, comments, and user-facing UI strings in this repo stay Japanese.

## Development loop (use this, do NOT invent your own)

1. Edit source under `src/`.
2. Run `npm run dev` (Vite dev server, port 5173). It has HMR — **changes
   apply automatically. Never restart the dev server to "apply" a change; just
   save the file and wait for HMR.**
3. If you need the API routes (`/api/license`, `/api/metadata`,
   `/api/analytics`, `/api/shared-files`), the Vite dev server exposes them via
   the plugins in `vite.config.ts`. `server.cjs` is not required for dev.

## The 4173 production server (起動_業種AI.cmd / node server.cjs)

`server.cjs` serves ONLY the prebuilt `dist/` directory. If you edit `src/`
and want the change on `http://127.0.0.1:4173`, you MUST run `npm run build`
first, then restart the server. Restarting the server without rebuilding will
show the old UI — that is expected, not a bug. After a rebuild, hard-refresh
the browser (Ctrl+Shift+R) because the service worker (`public/sw.js`) caches
assets; a normal refresh may show stale chunks.

## Verification (all green as of the last full run)

```bash
npm run lint          # oxlint
npm test              # unit tests (node --test)
npm run build         # tsc -b && vite build
npm run test:e2e      # headless Edge E2E (invoice workspace)
npm run test:e2e:tools
npm run test:e2e:pricing
npm run test:e2e:create
npm run test:e2e:data-safety
npm run test:api      # API smoke tests
npm run ocr-audit     # OCR worker reuse audit
npm run ui-audit:deep # layout overflow audit
npm run ocr-accuracy  # field-level OCR accuracy over samples/ocr (requires labels.json)
```

Run `npm test` and `npm run lint` for quick feedback; run the full list above
only when finishing a task. The E2E scripts spawn their own `vite preview`
server on ports 4180-4183 and their own headless Edge instance; they do not
conflict with the 4173 server, so do not kill it to run tests.
Run the E2E suites serially. They share the same browser/CDP discovery path and
can race if launched in parallel even though their preview ports differ.

## Environment / config

- `.env` is required; `check-env.cjs` fails fast when values are placeholders.
  `npm run preflight` = check:config + lint + build + check-dist.
- The invoice workspace (`/#/invoice`) is localized; E2E tests pin the locale
  to `ja` via `localStorage["ft-app-locale"]`.
- All file processing is client-side (IndexedDB/localStorage). No database.
