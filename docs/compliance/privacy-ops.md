# FormatToolkit Privacy Operations

Last updated: 2026-08-09

This document supports the public Privacy Policy with operational details for
serving EU and US customers. Replace placeholder identities, domains, and
retention values before launch.

## 1. Controller

- Name: [Founder/company name]
- Contact: support@formattoolkit.app
- Domain: https://formattoolkit.app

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
email to support@formattoolkit.app. Creem records can also be managed through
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
