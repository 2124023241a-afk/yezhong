# 業種AI Payment Test

Status: TODO - requires a Creem account, test API key, test products, and the
four checkout links in `.env`.

This document is a reproducible walkthrough for the purchase, license
activation, Pro unlock, cancellation, and refund loop. It uses Creem Test Mode
only. No real card is charged. 部署前请同时参照
[JAPANESE-LAUNCH-CHECKLIST.md](JAPANESE-LAUNCH-CHECKLIST.md)。

## Preconditions

- [ ] Creem account exists and Test Mode is on.
- [ ] The four products from `docs/CREEM-SETUP.md` exist with License Keys
      enabled and default success URL set to
      `https://YOUR_DOMAIN/?checkout=success`.
- [ ] `.env` contains test checkout links, test API key, test product IDs, and
      `CREEM_API_BASE=https://test-api.creem.io/v1`.
- [ ] `.env` contains `VITE_SITE_URL` set to the local or deployed origin.
- [ ] `npm run check:config` exits 0.
- [ ] `npm run dev` is running.

## Test cards

Cards from the [official Creem Test Mode
guide](https://docs.creem.io/getting-started/test-mode):

| Card | Behavior |
| --- | --- |
| `4111 1111 1111 1111` | Successful payment |
| `4507 9900 0000 0028` | Card declined |
| `4507 9900 0000 0010` | Insufficient funds |
| `4507 9900 0000 0044` | Incorrect CVC |

Any future expiration date, any CVV, and any billing details work.

## Happy path: buy, activate, unlock Pro

Run this once per paid product. The table below keeps the results.

1. Open the app at the deployed local URL (or `http://localhost:5173`).
2. Clear site data/localStorage so trial and license state start fresh.
3. Open **Proプラン** and click the plan's checkout button.
4. Confirm you land on a Creem-hosted checkout page in Test Mode.
5. Pay with `4111 1111 1111 1111`, future expiry, any CVV.
6. Confirm the browser returns to `/?checkout=success` and the app shows
   **お支払いが完了しました**.
7. Open the purchase email or order page and copy the license key.
8. On the pricing page, paste the key into the license field and activate.
9. Confirm **Proが有効です** appears and a Pro tool is unlocked.
10. Reload the page; the app validates the stored key and keeps Pro active.

## Negative path

- [ ] `4507 9900 0000 0028` is declined and no license key is issued.
- [ ] `4507 9900 0000 0010` fails with insufficient funds.
- [ ] `4507 9900 0000 0044` fails with incorrect CVC.
- [ ] A key from a product not in `CREEM_PRODUCT_IDS`/`CREEM_TOKEN_PRODUCT_IDS`
      is rejected by the license API.
- [ ] A board product key unlocks only its mapped board; an unmapped or
      non-board key does not unlock any board.

## Cancellation and refund

For recurring products (Monthly and Annual):

- [ ] Open the Creem customer portal and cancel the subscription.
- [ ] Reload the app after the 24-hour offline grace period and confirm Pro no
      longer unlocks.
- [ ] Process a refund in the Creem dashboard.
- [ ] Confirm the order shows `refunded` and the customer sees the refund on
      the original payment method.

For one-time products (50 Conversions and Lifetime):

- [ ] Process a refund in the Creem dashboard.
- [ ] Confirm the license key is disabled or the order is marked refunded
      according to the policy in the Refund Policy.

## Results

Fill in the actual outcome and date after each test.

| Product | Checkout opens | Payment succeeds | Return URL works | Email/license received | Activation works | Pro/tokens unlock | Reload keeps access | Cancel/refund works |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Pro Monthly | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |
| Pro Annual | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |
| 50 Conversions | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |
| Lifetime | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |
| Board product (construction) | TODO | TODO | TODO | TODO | TODO | TODO | TODO | TODO |

## Escalation

- If checkout does not open: check `VITE_PAYMENT_*` links and Test Mode.
- If the license API returns 503: check `CREEM_API_KEY` and
  `CREEM_API_BASE=https://test-api.creem.io/v1`.
- If activation is rejected: check product IDs in `CREEM_PRODUCT_IDS` and
  `CREEM_TOKEN_PRODUCT_IDS`, and confirm License Key Management is enabled on
  the product.
- If a board does not unlock: check its `board=product` entry in
  `CREEM_BOARD_PRODUCT_IDS` (use `|` for multiple products) and confirm the
  license response includes the expected `boards` array.
- If the return URL does not show "お支払いが完了しました": check the product's
  default success URL in Creem.
