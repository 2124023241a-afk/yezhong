# FormatToolkit Privacy Operations

Last updated: 2026-08-09

This document supports the public Privacy Policy with operational details for
serving EU and US customers. Replace placeholder identities, domains, and
retention values before launch.

## 1. Controller

- Name: [待填写: legal entity name / 法定主体名称]
- Contact: [待填写: same as VITE_SUPPORT_EMAIL / 与 VITE_SUPPORT_EMAIL 一致]
- Domain: [待填写: deployed domain / 上线后的真实域名]

## 2. Data map

| Data category | Examples | Purpose | Legal basis |
|---|---|---|---|
| Files | user documents/images | conversion | processed in-browser only, never uploaded |
| Local preferences | theme, trial usage, token balance | product experience | legitimate interest |
| License data | license key, instance ID, order email | entitlement enforcement | contract |
| Billing | order email, plan, receipts | payments, tax | contract, legal obligation |
| Technical | server logs, IP | security, debugging | legitimate interest |

## 3. Retention

- Files and extracted content: not retained; conversion happens in the browser.
- Browser local storage: controlled by the user and clearable at any time.
- Creem billing/license records: retained by Creem under its terms and tax
  obligations; deletion can be requested through support or the Creem customer
  portal.
- Server logs: 30 days.

## 4. Subprocessors and DPAs

| Provider | Role | Region | DPA/legal basis |
|---|---|---|---|
| Vercel / Netlify / container host | hosting, edge delivery | US/EU | provider DPA |
| Creem | Merchant of Record, payments, license keys | global | Creem terms/DPA |

## 5. Data subject requests

There is no user account database. GDPR and CCPA/CPRA requests are handled by
email to the `VITE_SUPPORT_EMAIL` address configured at deployment. Creem records can also be managed through
the Creem customer portal.

Workflow:

1. Verify identity using the purchase email.
2. Acknowledge within 5 working days (GDPR) or 10 days (CCPA).
3. Fulfil within 30 days (GDPR) or 45 days (CCPA); extendable once with notice.

## 6. Incident response

- Contain: rotate keys, disable compromised checkout credentials, snapshot logs.
- Assess: determine categories and number of affected EU/UK residents.
- Notify: competent authority within 72 hours when required; notify affected
  individuals without undue delay; follow applicable US state breach-notification
  laws.
- Review: document root cause and preventive measures.

## 7. Cross-border transfers

- File and extracted content: never transmitted; stays in the browser.
- Website hosting: Vercel, Netlify, or container host in US/EU. Confirm the
  provider region and DPA when the domain is deployed.
- Creem: may process order and payment data globally. Confirm that the Creem
  merchant agreement and DPA cover the jurisdictions you sell into before going
  live.
- When EU/UK personal data is transferred outside the EEA/UK, rely on the
  recipient's safeguards (standard contractual clauses or adequacy decision)
  and keep a record of the legal basis.

## 8. Refund and complaint workflow

- Refund requests arrive at the `VITE_SUPPORT_EMAIL` inbox or through the Creem
  customer portal.
- Acknowledge within 5 working days; decide within 14 days for routine refunds.
- Issue refunds through Creem and deactivate the associated license key.
- If unresolved, direct the customer to the card issuer's dispute channel and,
  for EU/UK customers, the applicable data protection or consumer complaint
  authority.
- Keep a log of refund requests, decisions, and resolutions for accounting and
  provider reconciliation.

## 9. Before launch

- Replace every [待填写 ...] value in this file with the real legal identity,
  support inbox, and deployed domain.
- Keep the public Privacy Policy, Terms, and Refunds in sync with this document.
- Confirm the hosting region and provider DPA names in the subprocessor table.
- Confirm Creem's merchant terms cover your target markets before enabling
  production checkout.
