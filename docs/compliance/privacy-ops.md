# 書類AI Privacy Operations（日本市場向け）

Last updated: 2026-08-14

本文档支撑公开隐私政策，面向日本用户（個人情報の保護に関する法律，APPI）为主，
同时保留 GDPR / CCPA 兼容说明。上线前需替换占位身份、域名与保留期限。

## 1. Controller

- Name: [待填写: legal entity name / 法定主体名称]
- Contact: [待填写: same as VITE_SUPPORT_EMAIL / 与 VITE_SUPPORT_EMAIL 一致]
- Domain: [待填写: deployed domain / 上线后的真实域名]

作为处理日本用户个人信息的主体，需在隐私政策中明确利用目的、保存期限、
第三方提供（Creem）以及开示・订正・删除请求方式。公开页面已由
`src/components/LegalPage.tsx` 提供完整日文文案。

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

1. 用购买邮箱验证本人身份。
2. 日本用户的開示・訂正・削除请求，在合理期间内对应（并保留记录）。
3. GDPR 请求 5 工作日内确认、30 日内处理；CCPA 请求 10 日内确认、45 日内处理。
4. Creem 侧记录可通过 Creem 客户门户或支持邮箱处理。

## 6. Incident response

- 封堵：轮换密钥、停用受损的结算凭据、保留日志快照。
- 评估：确定受影响的日本用户范围与个人情报类别。
- 报告：APPI 下发生泄漏时，按法律规定向個人情報保護委員会报告并通知本人；
  同时评估 GDPR / 各州 breach-notification 的适用性。
- 复盘：记录原因与预防措施，并在本文件更新处置结论。

## 7. Cross-border transfers

- 文件与提取内容：不传输，始终留在浏览器端。
- 网站托管：Vercel、Netlify 或容器主机，部署时确认区域与 DPA。
- Creem：可能在全球处理订单与支付数据。上线前确认 Creem 商户协议覆盖日本销售。
- 日本用户个人信息向境外第三方提供时，在隐私政策中明示并取得必要同意；
  目前仅向 Creem 提供订单与 License 最小信息。
- EU/UK 数据向 EEA/UK 外转移时，继续依赖标准契约条款或充分性认定并留档。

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

- 替换本文件与 `.env` 中所有 `[待填写 ...]` 值。
- 按 [JAPANESE-LAUNCH-CHECKLIST.md](../JAPANESE-LAUNCH-CHECKLIST.md) 逐项验收。
- 在 `/#/legal` 的「特定商取引法に基づく表記」看到绿色「公開設定：完了」后再公开。
- 保持公开隐私政策、利用规约、返金政策与本文件一致。
- 确认托管区域与子处理方 DPA，确认 Creem 商户条款覆盖日本销售后再开启生产结算。
