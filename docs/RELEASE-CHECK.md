# 書類AI Pre-Launch Validation

Last checked: 2026-08-11

This document records the browser and security checks run before deployment.
Commands and results below were produced from the production build served by
`server.cjs` at `http://127.0.0.1:4173` with Edge headless.

## 2026-08-14 increment

- Language switching is live again: `AppLocaleProvider` reads `ft-app-locale`
  instead of pinning `ja`, and the topnav exposes 日本語 / English / 中文.
- The 請求書AI workspace now follows the global locale instead of hardcoding `ja`.
- Invoice uploads enforce the plan file-size limit (20MB free / 200MB paid) on
  drop, paste, and camera paths; replacing a file clears stale OCR fields.
- New pure upload helpers live in `src/lib/invoice/upload.ts` and are covered by
  `npm test` (15 tests pass).
- Competitive analysis and optimization plan: `docs/COMPETITIVE-ANALYSIS.md`.

## 2026-08-14 second increment

- Pro quota is now consumed only after a conversion succeeds, not when a tool is
  opened. All 7 Pro tools call the shared `consumeProUse()` hook in their success
  paths, and direct deep links to Pro routes show a locked page when the free
  quota or token balance is empty.
- The 7-day Pro trial starts on the first successful Pro conversion instead of
  the first page load, matching the pricing-page wording.
- `FileDropZone` hints and size warnings now follow the global locale.
- New pure quota helpers in `src/lib/proQuota.ts` are covered by `npm test`
  (17 tests pass); lint, tsc, and `vite build` pass.
- `npm run test:e2e:tools` now seeds an exhausted free quota and asserts that
  `#/tool/ocr` renders the Pro lock page instead of bypassing the paywall, then
  resets the quota and re-runs all 16 tool routes.

## 2026-08-14 UI and layout pass

- Mobile topnav no longer squeezes the navigation links to a 48px clipped strip:
  the nav wraps to a full-width second row below the brand and actions, and a
  `max-width: 420px` rule tightens spacing so 320px screens stay intact.
- The home catalog grid now uses `minmax(0, 1fr)` columns on small screens, so
  tool rows no longer overflow the content area at 320px.
- The decorative hero watermark is positioned inside the hero bounds instead of
  extending past the right edge.
- New `npm run ui-audit:deep` checks home, pricing, legal, invoice (empty and
  seeded), all 16 tools, and the pricing/command/feedback overlays at 1440, 390,
  320, and 768 widths. It reports zero overflow, zero visible clipping, and zero
  interactive overlap after the pass.

## 2026-08-14 Japanese-only pass

- The topnav language selector was removed and the app is pinned to Japanese, so
  previously stored `en` / `zh` locale preferences can no longer switch the UI.
- The topnav feedback and theme buttons were restyled from bordered/accent-filled
  squares into clean transparent icon buttons; the generic button rule no longer
  paints the feedback button as a solid accent block.
- `npm run ui-audit:deep` now asserts that no language selector exists and that
  both topnav icon buttons use a transparent background with no border.

## 2026-08-14 OCR first-load pass

- OCR now loads language packs on demand: the OCR tool and 請求書AI default to
  `jpn` only, and the OCR tool exposes 日本語 / English / 中文 selection so extra
  language data is downloaded only when selected.
- New pure helpers in `src/lib/ocr.ts` are covered by `npm test` (18 tests pass).
- New `npm run ocr-audit` runs a real browser OCR pass, sums the transferred
  `/ocr/` bytes, and asserts the first load stays under 15MB. Measured result:
  Japanese-only first load is 5.77MB (`worker.min.js` 0.11MB,
  `tesseract-core-relaxedsimd-lstm.wasm.js` 3.91MB, `jpn.traineddata.gz` 2.03MB).

## 2026-08-14 pricing badge fix

- The `おすすめ` plan badge no longer inherits the legacy `position: absolute`
  offset from `App.css`; it is explicitly `static` with centered single-line
  typography (`line-height: 1.4`, `white-space: nowrap`, `letter-spacing: 0`).
- `npm run ui-audit:deep` now records the plan badge metrics and confirms it is
  in normal flow, does not wrap, and has no leftover letter-spacing.

## 2026-08-14 funnel analytics pass

- Added funnel events for the handover P1 checklist: `file_selected`,
  `conversion_success`, `conversion_error` (all 16 tools), `checkout_clicked`,
  `template_saved`, `invoice_export` (csv/excel/freee/moneyforward/kintone/
  yayoi/ebunsho), `invoice_backup`, and `invoice_files_selected`
  (paste/camera). Existing `tool_opened`, `checkout_success`, `upgrade_opened`,
  `license_activated`, and `feedback_submitted` remain.
- Events stay in localStorage by default and are only beaconed when
  `VITE_ANALYTICS_ENABLED=1` and `VITE_ANALYTICS_ENDPOINT` are configured.
- `npm run ocr-audit` now also asserts that a real OCR run records
  `file_selected` and `conversion_success` in the local event log.

## 2026-08-14 SEO landing pages and image memory guard

- Added two Japanese long-tail landing pages: `invoice-ocr-free.html`
  (請求書 OCR 無料) and `receipt-scan-freee-csv.html` (領収書 スキャン freee
  CSV). Both include FAQPage JSON-LD; the receipt page also includes HowTo
  schema. Added both to `vite.config.ts` SEO targets and `public/sitemap.xml`.
- Unified all 7 SEO landing pages to the product's green accent palette.
- Added `src/lib/imageGuard.ts` with dimension, pixel, and batch-memory limits
  (10000px / 40MP per image, 1.5GB estimated batch), covered by `npm test`.
- Applied guards to PDF-to-image rendering (auto scale-down), image convert,
  image compress, images-to-PDF, and OCR/image upload paths. Image Convert and
  Image Compress show a friendly Japanese error before starting a huge batch.

## 2026-08-14 template reasons, SEO batch, OCR trim

- Template matching now returns explicit reasons when it does not apply:
  `size`, `pageCount`, `layout`, `lowScore`, or `noTemplates`. The invoice
  workspace stores these per item and TemplatePanel shows a Japanese explanation
  plus the closest match score. Covered by `npm test` (20 tests).
- Japanese SEO second batch: added 6 landing pages via
  `scripts/generate-seo.mjs` (PDF split, PDF encrypt, Excel/CSV, image convert,
  Word→HTML/TXT, PDF table→Excel), all with FAQPage JSON-LD and sitemap
  regeneration. `vite.config.ts` now auto-includes every `public/seo/*.html`,
  and `check-dist.cjs` requires the new pages.
- OCR deployment trim: `dist/ocr/core` now keeps only LSTM core variants
  (lstm / simd-lstm / relaxedsimd-lstm with their `.wasm` and `.wasm.js`
  glue), removing the unused non-LSTM binaries. The service worker keeps
  cache-first runtime caching for `/ocr/` assets, so the measured Japanese-only
  first OCR load stays at 5.77MB.
- OCR worker reuse: `ocrFileDetailed` now keeps a singleton Tesseract worker
  and reinitializes it only when the language set changes. `npm run ocr-audit`
  runs OCR twice in one browser session and asserts the second run downloads no
  new `/ocr/` bytes (`reuseOk`), so repeat conversions are much faster.

## 2026-08-14 Pro batch + ZIP expansion

- Four Pro tools now support multi-file batch processing with a Pro-gated ZIP
  download: OCR文字認識 (multi-image OCR → .txt + ZIP), PDF透かし, PDF表抽出,
  and PDF暗号化・解除. Free users still get per-file downloads; Pro/trial/token
  users can download everything as one ZIP.
- Each batch consumes one Pro conversion and records `conversion_success` with
  the processed file count; failures are reported per batch with a friendly
  Japanese toast.

## 2026-08-14 security audit fixes

- `sanitizeHtml` now strips dangerous CSS payloads (`url(`, `@import`,
  `expression(`, `behavior:`, `-moz-binding`, `javascript:`) from `style`
  attributes before DOCX/HTML preview or PDF raster rendering. New pure helper
  `src/lib/css.ts` is covered by `npm test` (21 tests).
- Default Creem instance name changed from `format-toolkit-web` to
  `shorui-ai-web` in `api/license.mjs`, `server.cjs`, and
  `netlify/functions/license.mjs`.

## 2026-08-15 invoice workflow paid features

- Added 月次集計レポート (monthly summary report) as a Pro/InvoiceAI export:
  aggregates items by month, issuer, and doc type with subtotal/tax/total,
  downloads a UTF-8 BOM CSV, and is gated behind Pro, trial, InvoiceAI Pro, or
  active invoice tokens. Free users see the Pro-gated button and are routed to
  the upgrade flow.
- Added 仕訳プレビュー (journal preview) in the export panel so users can verify
  debit/credit/amount before importing into accounting software.
- New pure helpers in `src/lib/invoice/summary.ts` are covered by `npm test`
  (22 tests); e2e invoice, deep layout audit, lint, and build all pass.

## 2026-08-15 Japan UI premium pass

- Homepage adds 最近使用したツール (recently used tools): the last 5 opened
  tools persist in localStorage and appear as quick-access chips above the
  catalog. Tool clicks keep recording this list.
- Premium polish: catalog rows get an accent rail on hover, the hero invoice
  stamp gets a soft shadow, recommended plan cards get a solid accent top edge,
  pricing status text becomes pill-shaped, shared buttons grow to a 42px touch
  target, and invoice numbers use tabular numerals.
- `npm run lint`, `npm test` (22), `npm run build`, e2e tools/pricing, and the
  deep layout audit all pass.

## 2026-08-15 invoice / receipt creator module

- New 請求書・領収書作成 page (`#/create`, topnav 作成): edit issuer, client,
  dates, payment/bank details, registration number, and line items with
  quantity / unit price / tax rate; totals update live in an A4-style preview.
- Drafts auto-save to localStorage (`ft-invoice-draft-v1`) and restore on
  return; PDF export is gated behind Pro / trial / InvoiceAI Pro / invoice
  tokens and renders via `htmlToPdf` (html2pdf) with all user fields HTML-escaped.
- Pure helpers in `src/lib/invoice/creator.ts` are covered by `npm test`
  (23 tests); the create page is included in the deep layout audit with zero
  issues, and lint / build / e2e tools / pricing all pass.

## 2026-08-15 creator multi-draft expansion

- The 作成 module now manages multiple drafts: create, rename, duplicate,
  delete, and switch between documents via a draft selector. Drafts are stored
  in `ft-invoice-drafts-v1`; the old single-draft key is migrated automatically.
- Line items support reorder (up/down), duplicate, and delete; CSV export of
  line items/totals is Pro-gated alongside PDF, and CSV import appends line
  items from a `品名,数量,単価,税率` file.
- Mobile layout was hardened for the expanded toolbar and live preview
  (no horizontal overflow at 390/320/768). `npm test` is 24/24; lint, build,
  e2e tools, and the deep layout audit pass.

## 2026-08-15 vulnerability check

- `npm audit` (full and `--omit=dev`): 0 known vulnerabilities.
- Hardened the 作成 module: parsed drafts cap at 50 documents and 200 line
  items, CSV import caps at 200 rows, download filenames are sanitized against
  path separators, and HTML escaping now also covers single quotes for any
  future attribute injection surface.

## Build and lint

- `npm run lint` passes. Two pre-existing fast-refresh warnings remain in
  `ThemeProvider.tsx` and `Toast.tsx` (`only-export-components`); they do not
  affect production output.
- `npm run build` passes with the required environment variables set. Vite
  reports large-chunk warnings for pdf.js, xlsx, and html2pdf bundles; they are
  expected for a client-side conversion app and do not block deployment.
- `node scripts/check-env.cjs` fails fast when payment, support, site URL, or
  Creem values are missing or still placeholder-shaped.
- `npm run preflight` chains config check, lint, build, and a final
  `dist/` placeholder/file check into one command.
- `npm run deploy -- --platform vercel|netlify` runs preflight first, then uses
  `npx` to deploy without requiring a global Vercel/Netlify CLI install.

## Tool smoke tests (16/16 pass)

Each tool was opened from its deep link, a valid fixture was uploaded, the
operation was triggered where required, and the page was checked for a
completed result without an error toast.

| Tool | Route | Result |
| --- | --- | --- |
| Word to PDF | `#/tool/docx2pdf` | Pass |
| PDF to Word | `#/tool/pdf2docx` | Pass |
| Word to HTML/TXT | `#/tool/docx2html` | Pass |
| Merge PDFs | `#/tool/merge` | Pass |
| Split PDF | `#/tool/split` | Pass |
| PDF to Images | `#/tool/pdf2img` | Pass |
| Images to PDF | `#/tool/img2pdf` | Pass |
| Image Convert | `#/tool/imgconvert` | Pass |
| Web Image Extractor | `#/tool/webimages` | Pass |
| OCR Recognition | `#/tool/ocr` | Pass |
| PDF Watermark | `#/tool/watermark` | Pass |
| PDF Table Extract | `#/tool/tableextract` | Pass |
| Excel Tools | `#/tool/excel` | Pass |
| Document Diff | `#/tool/diff` | Pass |
| Image Compress | `#/tool/compress` | Pass |
| PDF Encrypt / Decrypt | `#/tool/pdfencrypt` | Pass |

Batch image workflows now pass an additional headless Edge smoke test: two PNG
files uploaded to `#/tool/compress` produce two compressed result rows and a
Pro-gated ZIP action; two PNG files uploaded to `#/tool/imgconvert` produce two
converted preview tiles and the same ZIP action.

書類AI（`#/invoice`）Phase 1 smoke test: a generated Japanese invoice PNG is
uploaded, OCR runs with `jpn+eng+chi_sim`, and the workspace lands in review
with document type, issuer, invoice number, dates, amounts, and registration
number extracted. Template save and the export buttons are also verified.

書類AI Phase 2 smoke test (2026-08-11, headless Edge CDP against the built app):
client creation and editing via the UI, metadata consent default OFF and
on/off toggle, A/B client isolation (documents and registration statistics stay
per client), registration-number format badge, freee / Money Forward CSV export
success toasts, and electronic-bookkeeping ZIP export success are verified.
`/api/metadata` returns `{ ok: true, disabled: true }` when the metadata envs
are empty. `npm test` covers registration validation, tax math, CSV
escaping/headers, and metadata sanitization.

Japan localization and compliance smoke: the app shell, dashboard, tool cards,
pricing, license manager, and tool pages render in Japanese; `/#/legal` is
fixed to Japanese and exposes プライバシー / 利用規約 / 返金ポリシー /
特定商取引法に基づく表記 / 免責事項 tabs. The 特定商取引法 page shows a
「公開設定：完了 / 未完了」status bar and lists missing business details so
placeholder values are never mistaken for final legal copy.

P1 increment checks (2026-08-11): `npm test` now covers kintone CSV structure and
NTA CSV registration lookup (9 cases). lint, tsc, and build pass. Headless Edge
verified the kintone export button, clear-all-data button, and registration
lookup file input. Automated E2E (`npm run test:e2e`, 2026-08-12) now covers
template copy to another client and post-trial multi-client gating against the
production build. `npm run test:e2e:tools` (2026-08-12) visits all 16 tool
routes against the production build and verifies the expected heading, no
horizontal overflow, and no error boundary.

Japan UI pass (2026-08-11): hero tagline, three trust badges, and the active
sidebar accent line render correctly at desktop width; the stylesheet contains
no negative letter-spacing values.

Full redesign pass (2026-08-11): the dashboard hero is now an asymmetric split
layout with a hanko data card, the sidebar and cards use the Japan 2.0 system,
and the invoice header uses a deep-blue workbench header. Headless Edge confirms
the new hero structure, 3 assurance badges, one-line headline, and zero
horizontal overflow at desktop width.

Japan 3.0 pass (2026-08-11): single vermilion accent applied consistently,
hero preview now uses a faux application window with three fields and a stamp,
cards use 8px radius with subtle inner highlights, and `--accent` equals
`--accent2` everywhere. Headless Edge confirms the window hero, two-line
headline, zero desktop overflow, and zero mobile overflow at 375px.

Full redesign pass 2 (2026-08-11): sidebar removed in favor of a top navigation
shell; tool cards render as horizontal list rows; pricing and invoice routes
keep the same shell with zero overflow. Headless Edge confirms 4 topnav links,
the active home link, row-oriented cards, and 375px mobile overflow of zero.

Zero-based redesign pass (2026-08-11): a new self-contained stylesheet
`src/japan.css` now defines the full visual system instead of overriding the old
one; the homepage is a new `Home.tsx` component with a catalog layout. Headless
Edge confirms the new home, 3 points, 2 catalog columns with 16 rows, no legacy
dashboard classes, and zero desktop/mobile overflow; pricing, invoice, and legal
routes render under the same shell.

Usability pass (2026-08-11): shared progress bars and tool action rows are now
styled, mobile topnav collapses more tightly, the home hero is shorter on small
screens, and catalog rows have a 52px tap target. Headless Edge confirms the
upgrade CTA navigates to pricing, tool and invoice pages keep their drop zones,
and no JS exceptions or horizontal overflow occur. Preview screenshots were
written to `.ui-preview-home.png` and `.ui-preview-invoice.png`.

Color pass (2026-08-11): the accent is now deep forest green (#1f5c45 light /
#5fa985 dark) with cool white-gray surfaces, and the default theme is light.
Headless Edge confirms the light theme renders with those tokens and both
preview screenshots were regenerated.

Readability pass (2026-08-11): body type is 15px with 1.7 line-height, secondary
text is at least 12px, catalog rows are 64px cards with larger padding and type,
and form/status/pricing/legal typography was raised across the app. Muted text
was darkened in light mode. Preview screenshots for home, invoice, and a tool
page were regenerated.

OCR now loads its worker, WASM core, and English/Simplified-Chinese language
data from `dist/ocr/` instead of a third-party CDN. Tesseract prints
`Parameter not found` warnings for a few optional legacy settings; these are
informational and the recognition result is produced successfully.

## Edge cases

| Scenario | Tool | Result |
| --- | --- | --- |
| Empty PDF | PDF to Word | Error toast, page stays usable |
| Corrupt PDF | PDF to Word / PDF to Images | `Invalid PDF structure` toast, page stays usable |
| Empty second PDF | Merge PDFs | `No PDF header found` toast, page stays usable |
| Empty image | Image Compress | User-friendly compression error toast |
| 21 MB PDF on expired free tier | PDF to Word | `1 file(s) exceed 20MB. Skipped.` warning, no crash |

## Mobile

All 16 tool routes were checked at a 375 x 667 mobile viewport. Every page
rendered its tool heading and had no horizontal overflow
(`scrollWidth - innerWidth <= 1`).

## PWA, manifest, and service worker

- `/manifest.json` returns 200 and contains valid name, display, theme, and
  icon entries.
- `/sw.js` returns 200 and registers successfully on localhost.
- Service worker uses network-first navigation and cache-first hashed assets.
- SEO pages, sitemap, and robots are emitted to `dist/` with the configured
  `VITE_SITE_URL` origin.

## Security headers

`server.cjs`, `vercel.json`, and `netlify.toml` now send:

- `Content-Security-Policy`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `X-Frame-Options: SAMEORIGIN`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`
- `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`

The CSP allows `blob:` workers for PDF.js/Tesseract, `data:`/`blob:` image
previews, inline styles used by the React components, and `https:`/`http:`
connections needed by the Web Image Extractor. Before changing the CSP, rerun
the 16-tool smoke test because worker loading and image extraction are the
most sensitive paths.

## Placeholder sweep

After the final build, `rg` reports no `example.com`, `your-domain.example`,
`prod_xxx`, `support@example.com`, `%SITE_URL%`, or `%SUPPORT_EMAIL%` in
`dist/`. The build rewrites the pdf.js vendor fallback URL to
`example.invalid` so no placeholder-shaped domain ships in the production
bundle.

## Still required before launch

- Fill real Creem product links, product IDs, support email, and
  `VITE_SITE_URL`, then rerun `npm run check:config`.
- Complete the Creem test purchase flow in [PAYMENT-TEST.md](PAYMENT-TEST.md).
- Follow [JAPANESE-LAUNCH-CHECKLIST.md](JAPANESE-LAUNCH-CHECKLIST.md) for the
  Japan-market launch gate.
- Replace the [待填写 ...] identity/domain values in
  [compliance/privacy-ops.md](compliance/privacy-ops.md).
- Run the same browser matrix against the deployed HTTPS domain once DNS and
  TLS are live.
