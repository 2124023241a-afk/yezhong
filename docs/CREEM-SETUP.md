# Creem Backend Setup Checklist

Status: TODO - requires a real Creem account and a real deployed domain.

This checklist mirrors the app's billing config in
`src/config/billing.ts` and the license API in `api/license.mjs`. Fill in the
values below, then `npm run check:config` should pass. 面向日本市场的完整验收
请同时参照 [JAPANESE-LAUNCH-CHECKLIST.md](JAPANESE-LAUNCH-CHECKLIST.md)。

## 1. Account and test mode

- [ ] Create a Creem account at <https://creem.io>.
- [ ] Complete merchant/payout setup for the account you will use.
- [ ] Open the Creem dashboard and switch **Test Mode** on using the toggle at
      the bottom of the left sidebar. Test and production data are isolated.
- [ ] In **Developers**, copy the test API key. Do not commit it.

## 2. Products

Create these four products in **Products > Create New Product**. Prices are the
same values the app displays on the pricing page（日元）。

| App plan | Creem product name | Billing type | Price | Billing period | License keys |
| --- | --- | --- | --- | --- | --- |
| Pro Monthly | 業種AI Pro 月額 | Recurring | ¥980 | Every month | Enabled |
| Pro Annual | 業種AI Pro 年額 | Recurring | ¥9,800 | Every year | Enabled |
| 50 Conversions | 業種AI 50回パック | One-time | ¥1,980 | - | Enabled |
| Lifetime | 業種AI Lifetime | One-time | ¥29,800 | - | Enabled |

For every product:

- [ ] Enable **License Key Management** in the product settings.
- [ ] Set an activation limit you want to allow per key (3 devices is a
      sensible default).
- [ ] Set **default success URL** to
      `https://YOUR_DOMAIN/?checkout=success`, replacing `YOUR_DOMAIN` with the
      real deployed domain. This is what makes the app show the "Payment
      successful" screen that points buyers to the license key field.
- [ ] Copy the payment link from the product's **Share** button.
- [ ] Copy the product ID from the product's options menu (**Copy ID**).

## 3. Environment variables

Fill `.env` locally and the equivalent dashboard variables on Vercel/Netlify:

| Variable | Value to fill |
| --- | --- |
| `VITE_PAYMENT_MONTHLY` | Creem payment link for Pro Monthly |
| `VITE_PAYMENT_ANNUAL` | Creem payment link for Pro Annual |
| `VITE_PAYMENT_TOKENS` | Creem payment link for 50 Conversions |
| `VITE_PAYMENT_LIFETIME` | Creem payment link for Lifetime |
| `VITE_SUPPORT_EMAIL` | Real public support inbox |
| `VITE_CUSTOMER_PORTAL_URL` | `https://www.creem.io/my-orders/login` or your store portal URL |
| `VITE_SITE_URL` | Real deployed origin without a trailing slash (used by canonical/OG/sitemap metadata) |
| `CREEM_API_KEY` | Test API key from Developers (test mode) |
| `CREEM_PRODUCT_IDS` | Product IDs for Pro Monthly, Pro Annual, and Lifetime |
| `CREEM_TOKEN_PRODUCT_IDS` | Product ID for 50 Conversions |
| `CREEM_BOARD_PRODUCT_IDS` | Optional board product map, e.g. `construction=prod_x,care=prod_y` |
| `CREEM_API_BASE` | `https://test-api.creem.io/v1` while testing |

`CREEM_PRODUCT_IDS` and `CREEM_TOKEN_PRODUCT_IDS` are used by the license API to
reject keys that belong to a different product. The token product ID is what
makes a 50-conversion key return the `tokens` plan instead of Pro.

`CREEM_BOARD_PRODUCT_IDS` maps paid industry-board products to the board IDs
used by the app. Use `,` between boards, `=` or `:` after a board ID, and `|`
between multiple products for the same board:

```env
CREEM_BOARD_PRODUCT_IDS=construction=prod_build,care=prod_care_monthly|prod_care_annual
```

The license API returns only the verified `boards` array. The browser caches
that server result, so a checkout by itself or a hand-written local flag does
not unlock a board. Board product mappings are optional until the paid board
products exist in Creem.

## 4. Verification

- [ ] `npm run check:config` exits 0.
- [ ] `npm run dev` starts and the pricing page opens the Creem checkout links.
- [ ] Follow [PAYMENT-TEST.md](PAYMENT-TEST.md) and complete every test row.

## 5. Production switch (after test pass)

- [ ] Deploy the app to the real domain and update `YOUR_DOMAIN` in this file
      to the actual domain.
- [ ] In Creem, switch **Test Mode** off.
- [ ] Create or activate the live versions of the four products.
- [ ] Set each live product's default success URL to
      `https://YOUR_DOMAIN/?checkout=success`.
- [ ] Copy the live payment links and live product IDs into deployment
      environment variables.
- [ ] Put the production API key in `CREEM_API_KEY` and set `CREEM_API_BASE`
      to empty (the license API defaults to `https://api.creem.io/v1`).
- [ ] Run `npm run check:config` and `npm run build` with the live variables.
- [ ] Make one small real purchase with a personal card to verify the email,
      license key, activation, refund, and payout loop before public launch.

## Do not commit

- `CREEM_API_KEY`
- `CREEM_PRODUCT_IDS`
- `CREEM_TOKEN_PRODUCT_IDS`
- `CREEM_BOARD_PRODUCT_IDS`
- `.env`, `.env.local`, or any file containing real keys
