# 業種AI Privacy Operations（日本市場向け）

Last updated: 2026-10-29

本文档支撑公开隐私政策，面向日本用户（個人情報の保護に関する法律，APPI）为主，
同时保留 GDPR / CCPA 兼容说明。上线前需替换占位身份、域名与保留期限。

本文件描述当前实现，不替代法律意见。功能级发送数据、目的地与代码位置以
[`../PRIVACY-DATA-FLOWS.md`](../PRIVACY-DATA-FLOWS.md) 为准；公开页面、环境变量和本文档必须同步更新。

## 1. Controller

- Name: [待填写: legal entity name / 法定主体名称]
- Contact: [待填写: same as VITE_SUPPORT_EMAIL / 与 VITE_SUPPORT_EMAIL 一致]
- Domain: [待填写: deployed domain / 上线后的真实域名]

作为处理日本用户个人信息的主体，需在隐私政策中明确利用目的、保存期限、
第三方提供（Creem、Supabase、用户选择的AI服务等）以及开示・订正・删除请求方式。
公开页面由 `src/components/LegalPage.tsx`、`src/components/PrivacyPage.tsx` 提供。

## 2. Processing scope

業種AI is local-first, not “network-free”.

- Standard OCR, conversion, invoice/ledger generation and audit report generation run in the browser.
- OCR language assets and application files are fetched from the site's static host.
- Optional AI extraction, AI monthly reports, shared files, WebDAV, self-hosted API, metadata and analytics can transmit data as described below.
- Enabling the product does not by itself send standard document content to the product's own API.
- The browser's local data remains until the user deletes it, the browser clears site data, or the device/storage is lost.

## 3. Data map

| Area | Examples | Purpose | Destination / transfer | Default and retention boundary |
|---|---|---|---|---|
| Standard documents | invoices, receipts, converted documents, extracted text | OCR, conversion, generation | Browser process; OCR assets from static host | Local until user deletes or browser storage is cleared |
| AI extraction | selected image plus extraction instruction | optional higher-accuracy extraction | User-configured OpenAI-compatible API | Off; provider terms control provider-side retention |
| AI monthly report | month, transaction count, income, expense, unpaid count, generation instruction | optional report drafting | User-configured OpenAI-compatible API | Explicit action; provider terms control retention |
| Shared files | file bytes, company, department, file name, MIME type, size, audit device identifier | internal file sharing | `/api/shared-files` then configured Supabase storage/audit table | Manual action; organization/Supabase policy controls retention |
| WebDAV backup | AES-GCM encrypted backup, WebDAV credentials | cross-device backup | User-configured WebDAV endpoint | Off; remote storage policy controls retention; password is not sent |
| Self-hosted API | ledger and business records | integration / BI | User-configured API | Off; original-image Base64 is excluded; endpoint operator controls retention |
| Improvement metadata | layout type, corrected field names and minimal technical fields | improve extraction quality | Configured metadata endpoint | Off; no document body, image or extracted full text intended |
| Analytics | anonymous device ID and UI/operation events | product usage analytics | Analytics endpoint when deployment enables it | Deployment-controlled; no document body/image intended |
| License | license key, instance information | entitlement validation | `/api/license`, Creem | On activation/validation; provider records follow contract/legal duties |
| Billing | order email, plan, receipts, payment status | payments, tax, support | Creem hosted checkout and API | Contract/legal retention by Creem |
| Technical logs | IP, request time, route, error identifier | security and debugging | hosting/API infrastructure | 30 days unless a provider or incident requires otherwise |

## 4. Subprocessors and external recipients

| Provider | Role | Region | Governance |
|---|---|---|---|
| Vercel / Netlify / container host | static app/API hosting | US/EU or deployment region | provider DPA and deployment configuration |
| Supabase | shared-file storage and audit records | deployment region | organization configuration, Supabase terms/DPA |
| Creem | Merchant of Record, payments, license keys | global | Creem terms/DPA, tax obligations |
| User-selected AI provider | AI extraction and report generation | provider-dependent | user configuration and provider terms/DPA |
| User-selected WebDAV/API | backup and integration | user-dependent | user/organization controls |

The product must not describe storage region, encryption-at-rest, deletion SLA or subcontractors more specifically than the actual provider configuration supports.

## 5. Retention and deletion

- Standard browser data is controlled by the user; clearing site data may remove local records and licenses may need reactivation.
- Shared files and audit records are deleted through the sharing UI/API where available, subject to Supabase and organization policy. Provider backups or legal holds are outside immediate deletion guarantees.
- AI payload retention is controlled by the selected AI provider; the product cannot promise immediate deletion there.
- WebDAV and self-hosted API retention are controlled by their operators.
- Analytics and metadata records require a documented retention period and deletion process before production analytics is enabled.
- Creem billing/license records are retained under its terms and tax obligations; deletion can be requested through support or the Creem customer portal.
- Server logs are targeted at 30 days; verify the actual hosting/API log setting at launch.

## 6. Cross-border transfers

- Standard in-browser processing has no product-server transfer of document content, but static assets and API requests can reach the hosting region.
- Supabase, Creem, AI providers, analytics endpoints and user-selected external services may process data outside Japan.
- Before launch, record each active recipient, region, transfer mechanism and DPA in this file and the public privacy policy.
- Where APPI requires disclosure or consent for cross-border provision, provide it before the transfer. Do not imply that all processing stays in Japan.
- For EU/UK transfers, retain the applicable SCC, adequacy decision or equivalent mechanism.

## 7. Data subject requests

There is no user account database for standard processing. Requests are handled by email to the configured `VITE_SUPPORT_EMAIL`; shared-files and Creem records may require organization/provider verification.

Workflow:

1. Verify identity using purchase email or another proportionate method.
2. Locate local, shared-file, license and provider records using the identifiers disclosed in the privacy policy.
3. For Japan, respond to 開示・訂正・削除 requests within a reasonable period and retain an operations record.
4. For GDPR, acknowledge within 5 working days and process within 30 days; for CCPA, acknowledge within 10 days and process within 45 days.
5. Direct Creem-side requests to the Creem customer portal or support when appropriate.

## 8. Incident response

- Contain: rotate keys, disable affected checkout/license credentials, preserve relevant logs and snapshots.
- Assess: identify affected users, data categories, active recipients and cross-border scope.
- Notify: follow APPI and applicable GDPR/state breach-notification duties; notify the 個人情報保護委員会 and affected persons where required.
- Recover and review: document cause, remediation, provider involvement and updates to this file.

## 9. Before launch

- Replace every `[待填写 ...]` value in this file and `.env`.
- Confirm production analytics/metadata are either disabled or covered by a retention and deletion process.
- Confirm the public privacy page lists AI image/text, shared-file metadata/audit identifier, WebDAV, self-hosted API, metadata, analytics, License and Creem.
- Verify hosting, Supabase, AI-provider and analytics regions/DPAs; update the cross-border section.
- Complete [JAPANESE-LAUNCH-CHECKLIST.md](../JAPANESE-LAUNCH-CHECKLIST.md).
- Keep `/#/legal`, `/#/privacy`, this file and `docs/PRIVACY-DATA-FLOWS.md` consistent.
