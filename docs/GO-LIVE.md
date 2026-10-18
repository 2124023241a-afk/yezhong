# FormatToolkit Go-Live Checklist

> 日本市場向けの公開手順は [JAPANESE-LAUNCH-CHECKLIST.md](JAPANESE-LAUNCH-CHECKLIST.md)
> を最優先にしてください。この文書は旧欧美版の記録であり、製品名・価格・
> チャネルは現在の日本版と一致しない場合があります。

Status: TODO - fill every `[待填写 ...]` value, complete the payment test, and
deploy to a real domain.

This checklist is the executable path from this repository to a live,
collecting, indexable product. It does not invent credentials, domains, or
emails. Anything that requires an account or a purchase is left as a TODO.

## 1. Domain and identity

| Item | Value to fill |
| --- | --- |
| Main domain | `[待填写: primary domain]` |
| `www` behavior | `[待填写: redirect www to apex, or keep both]` |
| Support inbox | `[待填写: real public inbox, used as VITE_SUPPORT_EMAIL]` |
| Security contact | Same support inbox, already wired into `security.txt` |
| Legal entity / controller | `[待填写: legal entity name]` |

Then update these files with the real values:

- `docs/compliance/privacy-ops.md`: replace every `[待填写 ...]` marker.
- `.env` / deployment dashboard: set `VITE_SITE_URL` to the final origin,
  without a trailing slash.
- Rebuild and run the release checks in [RELEASE-CHECK.md](RELEASE-CHECK.md).

## 2. DNS

Decide the host plan first, then create the records at the domain registrar or
DNS provider.

| Purpose | Record | Value to fill |
| --- | --- | --- |
| Apex (`@`) | A/AAAA or ALIAS | `[待填写: Vercel/Netlify target]` |
| `www` | CNAME | `[待填写: Vercel/Netlify target]` |
| Platform verification | TXT | `[待填写: DNS verification value]` |
| Search Console | TXT | `[待填写: domain verification value]` |
| Email (if using custom-domain mail) | MX/SPF/DKIM | `[待填写: mail provider records]` |

Verify propagation with:

```powershell
Resolve-DnsName [待填写: domain] -Type A
Resolve-DnsName www.[待填写: domain] -Type CNAME
```

## 3. Hosting: Vercel or Netlify

### Vercel

1. Push the repository to GitHub/GitLab.
2. Import the project in Vercel.
3. Set build command `npm run build`, output directory `dist`.
4. Set the environment variables in the table below for Production.
5. Add the custom domain and enable automatic HTTPS.
6. Deploy and confirm `https://[待填写: domain]/#/tool/merge` and all 29 SEO
   pages return 200.

Automated deploy (requires login or `--token`):

```powershell
npm run deploy -- --platform vercel
```

### Netlify

1. Connect the repository in Netlify.
2. `netlify.toml` already sets build command, publish directory, redirects, and
   headers.
3. Set the same environment variables in the Netlify dashboard.
4. Add the custom domain and enable automatic HTTPS.
5. Deploy and confirm the same smoke paths.

Automated deploy:

```powershell
npm run deploy -- --platform netlify
```

The production bundle includes bundled OCR engine, WASM core, and language
data under `dist/ocr/`. Both platforms support static assets of this size, but
check your plan's asset/file limit before launch.

## 4. Environment variables

Copy `.env.example` to `.env` locally and mirror the values in the deployment
dashboard.

| Variable | Source |
| --- | --- |
| `VITE_PAYMENT_MONTHLY` | Creem product payment link |
| `VITE_PAYMENT_ANNUAL` | Creem product payment link |
| `VITE_PAYMENT_TOKENS` | Creem product payment link |
| `VITE_PAYMENT_LIFETIME` | Creem product payment link |
| `VITE_SUPPORT_EMAIL` | Real public support inbox |
| `VITE_CUSTOMER_PORTAL_URL` | Creem customer portal URL |
| `VITE_SITE_URL` | Final origin, no trailing slash |
| `CREEM_API_KEY` | Creem API key (test key first) |
| `CREEM_PRODUCT_IDS` | Comma-separated Pro product IDs |
| `CREEM_TOKEN_PRODUCT_IDS` | Comma-separated 50-conversion product ID |
| `CREEM_API_BASE` | `https://test-api.creem.io/v1` in test, empty in production |

Never commit `.env`, `.env.local`, API keys, or product IDs.

## 5. Creem account and checkout

Follow [CREEM-SETUP.md](CREEM-SETUP.md) and [PAYMENT-TEST.md](PAYMENT-TEST.md):

- [ ] Create Creem account and complete merchant/payout setup.
- [ ] Create Monthly, Annual, 50 Conversions, and Lifetime products.
- [ ] Enable License Key Management and set each success URL to
      `https://[待填写: domain]/?checkout=success`.
- [ ] Pass every row in the payment test with Test Mode.
- [ ] Switch to live mode, create/activate live products, and set live payment
      links, product IDs, and API key.
- [ ] Make one small real purchase with your own card and verify receipt,
      license email, activation, cancellation, and refund.

## 6. Search Console and indexing

1. Add a Domain property in Google Search Console using
   `https://[待填写: domain]`.
2. Verify the domain with DNS TXT.
3. Submit `https://[待填写: domain]/sitemap.xml`.
4. Check `robots.txt` and the canonical/OG tags on the homepage and all 29
   SEO pages.
5. Use URL Inspection to request indexing for these representative pages (the
   full list is in `public/sitemap.xml`):
   - `/`
   - `/seo/convert-pdf-to-word-without-uploading.html`
   - `/seo/free-image-compressor-online.html`
   - `/seo/merge-pdf-files-without-uploading.html`
   - `/seo/pdf-to-images-without-uploading.html`
   - `/seo/ocr-scanned-pdf-to-text.html`

## 7. First seed users

- [ ] Define the 2-3 most concrete use cases (contracts, receipts, reports,
      marketing images) and write one sentence for each.
- [ ] Hand-pick 20-30 people from relevant communities: r/SaaS, r/productivity,
      r/pdf, Indie Hackers, X, LinkedIn, and small business forums.
- [ ] Contact them individually with a specific, personal reason, not a bulk
      message.
- [ ] Offer a free Pro trial or a Creem discount code in exchange for testing
      and feedback.
- [ ] Log every response, bug, and pricing comment in a private tracker.
- [ ] Ask permission before quoting any user as a testimonial.

## 8. Product Hunt launch assets

Prepare before launch day:

- [ ] Product name: FormatToolkit
- [ ] Tagline: `[待填写: one-line value proposition]`
- [ ] First comment: `[待填写: maker story, privacy angle, and what was tested]`
- [ ] 6-8 product screenshots at 1200+ px width
- [ ] 1 demo GIF showing a file being converted entirely in-browser
- [ ] 1 cover image / thumbnail
- [ ] Link list: homepage, pricing, privacy policy, and the SEO pages
- [ ] Launch time: Tuesday-Thursday morning Pacific Time
- [ ] Pre-arranged 5-10 friends/customers who will test and leave honest comments
- [ ] Post-launch plan: reply to every comment in the first 24 hours, then post
      one build-in-public recap on X and Indie Hackers

## 9. Final gate

Before announcing:

- [ ] `npm run lint` passes.
- [ ] `npm run build` passes with real environment variables.
- [ ] `npm run check:config` exits 0.
- [ ] `npm run preflight` exits 0.
- [ ] No `example.com`, `prod_xxx`, `support@example.com`,
      `formattoolkit.app`, `%SITE_URL%`, or `%SUPPORT_EMAIL%` remains in
      `dist/`.
- [ ] Payment test table in [PAYMENT-TEST.md](PAYMENT-TEST.md) is complete.
- [ ] Legal entity, support email, and deployed domain are filled in
      [compliance/privacy-ops.md](compliance/privacy-ops.md).
- [ ] A personal real-card purchase completes end to end.
