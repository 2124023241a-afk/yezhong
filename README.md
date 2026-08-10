# FormatToolkit

All-in-one file format converter. Conversion runs 100% in the browser, so files
never leave the user's device. The product has a free tier, a 7-day full Pro
trial, a daily conversion cap, a hosted-checkout pricing page, and Creem
license-key activation for paid Pro access.

## Features

| Tool | Description |
|------|-------------|
| Word to PDF | Convert DOCX to PDF with formatting preserved |
| PDF to Word | Extract PDF text into editable DOCX |
| Word to HTML / TXT | Export Word as HTML or plain text |
| Merge PDFs | Combine multiple PDFs into one, drag to reorder |
| Split PDF | Split every page into its own PDF |
| PDF to Images | Render PDF pages as high-res PNG files |
| Images to PDF | Combine PNG, JPEG, WebP, and BMP images into one PDF |
| Image Convert | Convert between PNG, JPEG, WebP, and BMP |
| Image Compress | Reduce image file size while preserving quality |
| PDF Watermark | Add diagonal text watermarks to every page |
| PDF Table Extract | Extract tables from PDF into Excel |
| PDF Encrypt / Decrypt | Protect PDFs with a password or remove one |
| Web Image Extractor | Extract images from the current page or pasted HTML |
| Excel Tools | Convert between XLSX, CSV, and JSON |
| OCR Recognition | Extract text from scanned images with Tesseract |
| Document Diff | Compare two documents with added/removed highlights |

## Monetization Model

Free users get:

- 3 Pro tool conversions per day
- Files up to 20 MB
- All basic conversion tools
- A 7-day full Pro trial starting on first use

Pro users get:

- Unlimited conversions
- Files up to 200 MB
- Advanced batch workflows and ZIP downloads
- All OCR languages
- Priority support

Plans are defined in `src/config/billing.ts`:

- Pro Monthly: $6.99/month
- Pro Annual: $4.99/month, billed yearly
- 50 Conversion Pack: $9.99 one-time
- Lifetime: $99 one-time

The paywall is client-side, which is appropriate for a private, local-processing
tool. For stricter entitlement enforcement you would need to move processing or
at least the output generation to a server. The license API already validates
keys server-side against your Creem store and product IDs.

## Payment Setup

1. Create a Creem account and create products for the plans you want to sell.
   Enable License Keys for the Pro and token products. Creem supports personal
   merchant accounts, which keeps the compliance burden low for mainland-China
   developers selling to US/EU customers.
2. Copy the hosted checkout URLs into your environment. Copy `.env.example`
   to `.env`, fill every value, and keep the file out of git. `npm run dev`,
   `npm run build`, and `node server.cjs` fail fast while any required value is
   empty or still contains a placeholder.

   Also set `VITE_SITE_URL` to the real deployed origin without a trailing
   slash. It is used for canonical links, Open Graph/Twitter metadata,
   `sitemap.xml`, `robots.txt`, and the five SEO landing pages.

3. Configure the server-side license API:

```bash
CREEM_API_KEY=creem_xxxxxxxxxxxxxxxx
CREEM_PRODUCT_IDS=prod_pro_1,prod_pro_2
CREEM_TOKEN_PRODUCT_IDS=prod_tokens
CREEM_API_BASE=https://api.creem.io/v1
```

`CREEM_PRODUCT_IDS` and `CREEM_TOKEN_PRODUCT_IDS` are required by the startup
check. They prevent a key from another product from activating your Pro tier.
`CREEM_TOKEN_PRODUCT_IDS` lists the product ID of your 50-conversion pack, so a
token purchase returns a `tokens` entitlement instead of unlimited Pro. Use
`CREEM_API_BASE=https://test-api.creem.io/v1` while testing.

4. Run locally:

```bash
npm install
npm run dev
```

The hosted checkout buttons open your payment links. After checkout, the buyer
receives a license key by email and activates it on the pricing page.
Set each checkout's return URL to
`https://YOUR_DOMAIN/?checkout=success`, replacing `YOUR_DOMAIN` with the real
deployed domain, so buyers land on a "Payment successful" screen that guides
them to the license key field.

Before launch, replace the built-in Terms, Privacy, and Refunds content with
your own legal text if required by your jurisdiction or payment provider. The
pages are available from the sidebar footer.

Creem account setup and the payment test checklist live in
[docs/CREEM-SETUP.md](docs/CREEM-SETUP.md) and
[docs/PAYMENT-TEST.md](docs/PAYMENT-TEST.md).

## License Activation Flow

The app stores the license key and Creem instance ID in the browser and
keeps a 24-hour offline grace period after a successful validation.

Pro keys unlock unlimited access. Token keys grant 50 Pro conversions, counted
locally and deducted each time a Pro tool is opened. Token balances are stored
on the device because processing is client-side; strict server-authoritative
quotas would require moving processing to a server.

- `POST /api/license` with `{ action: "activate", key }` creates a device
  instance and activates the key.
- `POST /api/license` with `{ action: "validate", key, instanceId }` checks the
  key when the app loads.
- `POST /api/license` with `{ action: "deactivate", key, instanceId }` releases
  the device instance when the user removes the license.

The API is implemented in `api/license.mjs` for Vercel. The Vite dev server also
exposes the same route through a local middleware so the whole flow works
without deploying.

## Deployment

### Vercel (recommended)

1. Push this repository to GitHub/GitLab.
2. Import the project in Vercel.
3. Set `CREEM_API_KEY`, `CREEM_PRODUCT_IDS`, `CREEM_TOKEN_PRODUCT_IDS`, and
   the `VITE_PAYMENT_*` and `VITE_SITE_URL` variables.
4. Deploy. Vercel builds `dist/` and runs `api/license.mjs` automatically.

### Netlify

```bash
npm run build
# Deploy the repository to Netlify.
```

`netlify.toml` builds `dist/`, serves the SPA fallback, and exposes the license
API through `netlify/functions/license.mjs`. Set the same Creem
environment variables in the Netlify dashboard.

### Node Server / VPS

```bash
npm run build
CREEM_API_KEY=... CREEM_PRODUCT_IDS=... node server.cjs
```

`server.cjs` serves `dist/` and includes the same license API.

### Docker

```bash
docker build -t formattoolkit .
docker run -p 5173:5173 \
  -e CREEM_API_KEY=... \
  -e CREEM_PRODUCT_IDS=... \
  -e CREEM_TOKEN_PRODUCT_IDS=... \
  formattoolkit
```

### Chrome Extension

```bash
npm run build
# Open chrome://extensions, enable Developer mode, and load dist/.
# public/manifest-chrome.json is the extension manifest; rename it to
# manifest.json before packaging if you want the extension-specific manifest.
```

## Development

```bash
npm run dev      # Start Vite at http://localhost:5173
npm run build    # Type-check and build dist/
npm run lint     # Run oxlint
npm run preflight # Check config, lint, build, and verify dist files/placeholders
npm run deploy -- --platform vercel   # Preflight, then deploy to Vercel
npm run deploy -- --platform netlify  # Preflight, then deploy to Netlify
```

Deploy commands use `npx` and do not require a global CLI install. Pass
`--token=YOUR_TOKEN` for non-interactive Vercel/Netlify deploys.

Every tool is deep-linkable: `/#/tool/merge`, `/#/tool/ocr`, etc. Pricing and
legal pages live at `/#/pricing` and `/#/legal`. Page titles and descriptions
update as you navigate, and the public site ships `sitemap.xml`, `robots.txt`,
Open Graph, JSON-LD metadata, and five static SEO landing pages under
`public/seo/` for search engines and social sharing. The SEO pages are written
to `dist/seo/` by the Vite build and use the `VITE_SITE_URL` origin for their
canonical and Open Graph URLs.

## Privacy

All file processing happens locally. The only network requests are:

- OCR engine and English/Chinese language data served from the site's own
  static assets (no OCR content is sent to a CDN)
- Hosted payment pages when a user chooses to buy
- License validation through `/api/license`

No uploaded file, converted document, or extracted text is sent to the app's
server.

## Security Notes

- Document HTML previews are sanitized in the browser before rendering, and
  generated HTML is escaped in document diffs.
- `server.cjs`, `vercel.json`, and `netlify.toml` send Content Security Policy
  plus `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Permissions-Policy`, `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy`, and HSTS headers. License API responses
  include the same core headers, and `server.cjs` adds basic per-IP rate
  limiting and request-size limits. Vercel and Netlify apply their
  platform-level request limits.
- The paywall and token balance live in the browser because processing is
  client-side. A determined user can bypass these limits by editing local
  storage. Server-side processing is required for strict entitlement
  enforcement.

## Launch Checklist

- Create Creem products for Monthly, Annual, 50 Conversions, and Lifetime,
  with License Keys enabled.
- Fill all `VITE_PAYMENT_*` links, `VITE_SUPPORT_EMAIL`, and
  `VITE_CUSTOMER_PORTAL_URL` in `.env` or the deployment dashboard, and set
  `VITE_SITE_URL` to the real deployed origin.
- Set `CREEM_API_KEY`, `CREEM_PRODUCT_IDS`, and `CREEM_TOKEN_PRODUCT_IDS` in
  the deployment platform.
- Set every checkout's return URL to
  `https://YOUR_DOMAIN/?checkout=success`, using the real domain.
- Review and replace the Terms, Privacy, and Refunds text.
- Run `npm run build` and `npm run lint`, then deploy to Vercel, Netlify, or
  Docker.
- Make one real test purchase with a test card, confirm the license key email,
  activate it in the app, and verify Pro unlocks.

## 30-Day Launch Plan

See [docs/launch-plan-30days.md](docs/launch-plan-30days.md) for a week-by-week
plan covering preparation, payment testing, seed users, Product Hunt / Indie
Hackers / Reddit / SEO distribution, feedback loops, and pricing experiments
for a solo operator.

For the day-of deployment checklist, see
[docs/GO-LIVE.md](docs/GO-LIVE.md).
