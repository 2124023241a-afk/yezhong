# FormatToolkit Pre-Launch Validation

Last checked: 2026-08-09

This document records the browser and security checks run before deployment.
Commands and results below were produced from the production build served by
`server.cjs` at `http://127.0.0.1:4173` with Edge headless.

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

After the final build, `rg` reports no `example.com`, `formattoolkit.app`,
`prod_xxx`, `support@example.com`, `%SITE_URL%`, or `%SUPPORT_EMAIL%` in
`dist/`. The build rewrites the pdf.js vendor fallback URL to
`example.invalid` so no placeholder-shaped domain ships in the production
bundle.

## Still required before launch

- Fill real Creem product links, product IDs, support email, and
  `VITE_SITE_URL`, then rerun `npm run check:config`.
- Complete the Creem test purchase flow in [PAYMENT-TEST.md](PAYMENT-TEST.md).
- Replace the [待填写 ...] identity/domain values in
  [compliance/privacy-ops.md](compliance/privacy-ops.md).
- Run the same browser matrix against the deployed HTTPS domain once DNS and
  TLS are live.
