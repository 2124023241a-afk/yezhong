import { useState } from "react";
import { BUSINESS_ADDRESS, BUSINESS_NAME, BUSINESS_PHONE, SUPPORT_EMAIL } from "../config/billing";
import { useAppLocale } from "./useAppLocale";

type PolicyId = "privacy" | "terms" | "refunds" | "spec" | "disclaimer";
type BasePolicyId = "privacy" | "terms" | "refunds";
type Lang = "en" | "zh" | "ja";

interface Section {
  heading: string;
  body: string;
}

interface PolicyDoc {
  title: string;
  sections: Section[];
}

const POLICY_TABS: { id: PolicyId; label: string }[] = [
  { id: "privacy", label: "プライバシー" },
  { id: "terms", label: "利用規約" },
  { id: "refunds", label: "返金ポリシー" },
  { id: "spec", label: "特定商取引法に基づく表記" },
  { id: "disclaimer", label: "免責事項" },
];

const CONTACT_EMAIL = SUPPORT_EMAIL;
const contactPhrase = CONTACT_EMAIL || "サポートメールが設定されていません";


const CONTENT: Record<Lang, Record<BasePolicyId, PolicyDoc>> = {
  en: {
    privacy: {
      title: "Privacy Policy",
      sections: [
        {
          heading: "Data controller and contact",
          body: `The service is the data controller for personal data processed through this website. Privacy requests and data protection questions can be sent to ${contactPhrase}. Before we fulfil a request, we verify your identity using information you provide, such as the email address used for a purchase.`,
        },
        {
          heading: "What we process",
          body: "We process the minimum personal data needed to run the service: the email and order details Creem uses to issue receipts and license keys, license keys and device instance IDs, local preference data such as theme and trial state, and server logs limited to basic technical data such as IP address, request time, and error identifiers.",
        },
        {
          heading: "Local processing",
          body: "The service runs conversion in your browser. Your documents, images, extracted text, and converted files are not uploaded to our server, are not stored by us, and are not used for model training. If you close or refresh the page, in-progress local work is lost unless you have already downloaded the output. The one exception is company file sharing: when your workspace enables it, files you deliberately share with a company/department pool are uploaded to that organization's own storage (for example, a Supabase bucket you configure) and handled under its data-storage agreement. Locally processed files are never sent there automatically.",
        },
        {
          heading: "Data stored on your device",
          body: "The app stores small preference and entitlement records in your browser's local storage, including theme, trial usage, token balance, license key, and activation state. You can clear them at any time through your browser's site data controls. Clearing site data removes local entitlements and may require you to reactivate your license.",
        },
        {
          heading: "Payments, merchant of record, and licensing",
          body: "Payments are processed by Creem, which acts as merchant of record. Card details are handled by Creem and never pass through the service. Creem receives your email, plan, and order details to issue receipts, handle tax, send license keys, and support refunds. The app calls Creem's license validation service to confirm whether an entered key is valid.",
        },
        {
          heading: "Subprocessors and service providers",
          body: "The service uses the following categories of providers: hosting and edge delivery through Vercel, Netlify, or a container host; payment, receipt, tax, and license-key processing through Creem; and browser OCR software that runs from static assets served by this website. Each provider receives only the data required for its role and must process it under its own DPA or terms. No uploaded file or converted output is sent to any subprocessor.",
        },
        {
          heading: "International transfers",
          body: "The website may be hosted in the United States or Europe and is accessible from anywhere in the world. Creem may process payment and order data outside your country under its applicable safeguards. When EU or UK personal data is transferred outside the EEA or UK, we rely on the safeguards provided by the recipient, such as standard contractual clauses or an adequacy decision. File content stays on your device and is never transferred.",
        },
        {
          heading: "Legal bases",
          body: "Under the GDPR, we process data on the basis of performance of a contract (providing the tool, activating licenses, and processing purchases), legitimate interest (operating and securing the service, preventing abuse, and improving reliability), and legal obligation (records required for tax and payments, held by Creem). Local processing of your files is performed at your direction and does not involve transmission to us.",
        },
        {
          heading: "GDPR rights",
          body: `If you are in the EU or UK, you have the right to access, correct, erase, restrict, and port your personal data, and to object to processing based on legitimate interest. You also have the right to withdraw consent where consent is the legal basis. To exercise these rights, email ${contactPhrase}. We acknowledge requests within 5 working days and normally respond within 30 days, with one possible extension of two further months for complex requests.`,
        },
        {
          heading: "CCPA/CPRA rights",
          body: `California residents have the right to know what personal information we collect, to request deletion, to request correction of inaccurate information, to opt out of sale or sharing, and to limit use of sensitive personal information. The service does not sell or share personal information and does not use sensitive personal information for purposes other than those you request. We do not discriminate against you for exercising these rights. Submit requests to ${contactPhrase}; we respond within 45 days, with one possible extension of another 45 days.`,
        },
        {
          heading: "Retention and deletion",
          body: "Files and extracted content are not retained because conversion happens in the browser. Browser local storage is controlled by you. Creem retains order, receipt, tax, and license records as required by its terms and applicable law. You can request deletion or correction of your records through the Creem customer portal or through us, and we will work with Creem where we can.",
        },
        {
          heading: "Children",
          body: "The service is not directed at children under 16, and we do not knowingly collect personal data from children. If you believe a child has provided personal data, contact us and we will take reasonable steps to remove it.",
        },
        {
          heading: "Complaints",
          body: `If you believe your data protection rights have not been respected, please contact ${contactPhrase} first so we can investigate. You may also lodge a complaint with the data protection authority in your country, or, if you are in the UK, with the Information Commissioner's Office.`,
        },
        {
          heading: "Changes to this policy",
          body: "We will update this policy when the service or providers change. The date at the top of the page reflects the latest update, and material changes will be announced on the site before they take effect.",
        },
        {
          heading: "Japanese Act on the Protection of Personal Information (APPI)",
          body: "For users in Japan, we comply with the Act on the Protection of Personal Information. We collect only the minimum personal information needed for purchases, license activation, and support. Your documents, extracted text, and conversion results are processed on your device and are not provided to third parties. You may request disclosure, correction, or deletion of retained personal information through the contact address on this page, and we will respond within a reasonable period required by law.",
        },
        {
          heading: "Anonymous improvement metadata (optional)",
          body: "The InvoiceAI workspace can share anonymous layout metadata to improve recognition quality. Sharing is off by default and requires your explicit consent. When enabled, we send only layout fingerprints, corrected field names, and format-change categories; amounts, issuer names, dates, OCR text, and file content are never included. You can turn sharing off or delete previously shared data at any time from the InvoiceAI settings.",
        },
        {
          heading: "Cloud AI mode (off by default)",
          body: "Cloud AI processing is not part of the current version and is disabled by default. If a cloud AI option is added in the future, it will require your explicit per-use or global consent, will not use your files for training, and will delete processed content immediately after processing in accordance with the provider's no-retention terms.",
        },
      ],
    },
    terms: {
      title: "Terms of Service",
      sections: [
        {
          heading: "Agreement",
          body: "These terms govern your use of the service, its website, browser-based conversion tools, and paid plans. By using the service, you agree to these terms. If you are using the service on behalf of an organization, you represent that you have authority to bind that organization.",
        },
        {
          heading: "Service description",
          body: "The service provides browser-based file conversion tools. Files are processed locally on your device. We provide the service in its current form and may add, change, or remove tools over time.",
        },
        {
          heading: "No account or upload",
          body: "The service does not require a user account and does not upload files to us. Files you convert are processed locally on your device and are not sent to us. The one exception is company file sharing: when your workspace enables it, files you deliberately share with a company/department pool are uploaded to that organization's own storage (for example, a Supabase bucket you configure) and handled under its data-storage agreement. OCR engine and language data are served as static assets from this website, and license validation is performed through Creem as described in the Privacy Policy.",
        },
        {
          heading: "Free tier, trial, and limits",
          body: "Free users receive a daily conversion allowance, file-size limits, and access to basic tools. A 7-day full Pro trial starts on first use. Trial and free limits are described in the app and may change for new users without affecting entitlements you have already purchased.",
        },
        {
          heading: "Paid plans and checkout",
          body: "Pro Monthly, Pro Annual, 50 Conversions, and Lifetime plans are available through hosted checkout. Creem acts as merchant of record and handles payment processing, receipts, applicable sales tax, and related payment disputes. Your purchase is subject to the terms shown at checkout and our Refund Policy.",
        },
        {
          heading: "License keys",
          body: "Paid access is activated with a license key issued by Creem. A key is intended for the purchaser's personal use on devices they control. You may not share, resell, or publish keys, and you may not use automated methods to bypass or test limits. We may suspend access if a key is used fraudulently or in violation of these terms.",
        },
        {
          heading: "Acceptable use",
          body: "You may not use the service for unlawful activity, to process content you do not have the right to process, to interfere with the service, or to attempt to reverse engineer or bypass its limits. You are responsible for the content you convert and for complying with laws that apply to that content.",
        },
        {
          heading: "Intellectual property",
          body: "The service and its interface are provided under the terms of the project license. You retain ownership of the files you convert. We do not claim ownership of your documents, images, or extracted output.",
        },
        {
          heading: "Availability and changes",
          body: "We aim for reliable service but do not guarantee uninterrupted availability. We may pause or remove features for maintenance or security, and we will try to preserve access to paid entitlements you have already purchased.",
        },
        {
          heading: "No warranties",
          body: "The service is provided as-is and as-available, without warranties of any kind, including accuracy, fitness for a particular purpose, or non-infringement. Conversion output may differ from the source due to fonts, layout, or formatting limitations.",
        },
        {
          heading: "Limitation of liability",
          body: "To the maximum extent permitted by law, we are not liable for indirect, incidental, special, or consequential damages, or for loss of data, revenue, or profits, arising from your use of the service. This does not limit liability that cannot be excluded under applicable law.",
        },
        {
          heading: "Governing law and consumer rights",
          body: "Mandatory consumer protections in your country always apply and are not excluded. If no mandatory law applies, the terms will be governed by the law of the country where the service operator is established, which will be confirmed in the merchant records for your order. Any dispute will first be handled through our contact process and, where available, through the payment provider's dispute channel.",
        },
        {
          heading: "Changes to terms",
          body: "We may update these terms from time to time. Material changes will be shown on this page before they take effect. Continued use of the service after the effective date means you accept the updated terms.",
        },
        {
          heading: "Contact",
          body: `Questions about these terms can be sent to ${contactPhrase}.`,
        },
      ],
    },
    refunds: {
      title: "Refund Policy",
      sections: [
        {
          heading: "30-day refund window",
          body: "If a paid plan does not work as described, or you are not satisfied with the service, you may request a refund within 30 days of purchase. The 30-day window applies to Pro Monthly, Pro Annual, 50 Conversions, and Lifetime purchases.",
        },
        {
          heading: "How to request a refund",
          body: `Email ${contactPhrase} with the order number from your receipt and a short explanation. You can also open the Creem customer portal from your receipt email and use the order or support options available there. Include the email address used at checkout so we can verify the order.`,
        },
        {
          heading: "Review and processing",
          body: "We acknowledge refund requests within 5 working days and normally decide within 14 days. Approved refunds are returned to the original payment method. The exact processing time depends on the payment provider and card issuer, and can take several business days.",
        },
        {
          heading: "What happens after a refund",
          body: "When a refund is issued, the associated license key is deactivated and any remaining Pro or token entitlement is removed. You can keep using the free tier and the 7-day trial as described in the app.",
        },
        {
          heading: "Cancellation",
          body: "Monthly and Annual subscriptions can be cancelled at any time through the Creem customer portal or by contacting us. Cancellation stops future billing; access continues until the end of the already-paid period. One-time products do not renew.",
        },
        {
          heading: "Non-refundable cases",
          body: "We do not refund charges that were not made to your account, requests made after the 30-day window, or promotional gifts. The free tier and trial are not paid products and are not eligible for refunds.",
        },
        {
          heading: "Disputes and complaints",
          body: `If you believe a refund is owed, contact ${contactPhrase} first. If we cannot resolve the issue, you may raise a dispute through your card issuer or payment provider, and for EU/UK consumers through the European Commission's online dispute resolution platform where applicable.`,
        },
        {
          heading: "Contact",
          body: `Refund requests and questions can be sent to ${contactPhrase}.`,
        },
      ],
    },
  },
  zh: {
    privacy: {
      title: "隐私政策",
      sections: [
        {
          heading: "数据控制者与联系方式",
          body: `本服务是本网站所处理个人数据的控制者。隐私请求和数据保护问题请发送至 ${contactPhrase}。在处理请求前，我们会使用你提供的信息（例如购买时使用的邮箱）验证身份。`,
        },
        {
          heading: "我们处理哪些数据",
          body: "我们只处理运行服务所需的最少数据：Creem 开具收据和发放 License 时使用的邮箱及订单信息、License Key 和设备实例 ID、主题与试用状态等本地偏好，以及仅含 IP、请求时间和错误标识等基础技术数据的安全日志。",
        },
        {
          heading: "本地处理",
          body: "转换完全在你的浏览器中运行。你的文档、图片、提取文本和转换结果不会上传到我们的服务器，不会被我们保存，也不会用于模型训练。若未下载输出文件，刷新或关闭页面后未保存的本地处理结果会丢失。唯一例外是公司内文件共享：当工作区启用时，只有你主动上传到公司/部门共享池的文件才会保存到你所在组织自有的存储（例如你自己配置的 Supabase 存储桶），并按照该组织的数据存储协议处理。本地处理的文件绝不会被自动发送。",
        },
        {
          heading: "设备端存储",
          body: "应用会在浏览器本地存储中保存主题、试用用量、Token 余额、License Key 和激活状态等少量记录。你随时可以通过浏览器的站点数据设置清除；清除后本地权益会失效，可能需要重新激活 License。",
        },
        {
          heading: "支付、商户与 License",
          body: "支付由 Creem 处理，Creem 是订单的商户。卡号信息只经过 Creem，不会经过本服务。Creem 会收到你的邮箱、套餐和订单信息，用于开票、税务、发放 License 和退款。应用会调用 Creem 的 License 校验服务确认输入的 Key 是否有效。",
        },
        {
          heading: "子处理方与服务商",
          body: "服务使用以下服务商：Vercel、Netlify 或容器主机负责托管与边缘分发；Creem 负责支付、开票、税务和 License；OCR 引擎和语言数据作为本站静态资源提供。各服务商只获得完成其职责所需的数据，并受其 DPA 或条款约束。任何上传文件或转换结果都不会发送给子处理方。",
        },
        {
          heading: "跨境传输",
          body: "网站可能托管在美国或欧洲，并可从全球访问。Creem 可能在其适用保障措施下于你所在国家之外处理支付和订单数据。涉及欧盟或英国个人数据向 EEA 或英国以外传输时，我们依赖接收方提供的保障措施，例如标准合同条款或充分性认定。文件内容始终留在你的设备上，不会被传输。",
        },
        {
          heading: "法律依据",
          body: "根据 GDPR，我们处理数据的法律依据包括履行合同（提供工具、激活 License、处理购买）、合法利益（运营和保障服务、防止滥用、提升可靠性）和法律义务（Creem 保存的税务与支付记录）。你的文件在本地按你的指示处理，不会传输给我们。",
        },
        {
          heading: "GDPR 权利",
          body: `如果你位于欧盟或英国，你拥有访问、更正、删除、限制处理、数据可携带以及对基于合法利益的处理提出反对的权利。行使权利请发送邮件至 ${contactPhrase}。我们会在 5 个工作日内确认，通常 30 天内回复；复杂请求可依法延期一次，最长两个月。`,
        },
        {
          heading: "CCPA/CPRA 权利",
          body: `加州居民有权了解我们收集的个人信息、请求删除、请求更正不准确信息、选择退出出售或共享，并限制敏感个人信息的使用。本服务不出售或共享个人信息，也不会在请求用途之外使用敏感个人信息。行使权利请联系 ${contactPhrase}；我们会在 45 天内回复，可依法延长 45 天，且不会因行使权利而歧视你。`,
        },
        {
          heading: "保留与删除",
          body: "文件和提取内容不会保留，因为转换在浏览器中完成。浏览器本地存储由你控制。Creem 按其条款和适用法律保留订单、收据、税务和 License 记录。你可以通过 Creem 客户门户或通过我们请求删除或更正这些记录。",
        },
        {
          heading: "儿童",
          body: "本服务不面向 16 岁以下儿童，我们不会故意收集儿童的个人数据。如果你认为儿童提供了个人数据，请联系我们，我们将采取合理措施删除。",
        },
        {
          heading: "投诉",
          body: `如果你认为数据保护权利未得到尊重，请先联系 ${contactPhrase}，以便我们调查。你也可以向你所在国家或地区的数据保护机构投诉。`,
        },
        {
          heading: "政策更新",
          body: "当服务或服务商发生变化时，我们会更新本政策。页面顶部日期代表最近更新日期，重大变更将在生效前在网站上公布。",
        },
        {
          heading: "日本个人信息保护法（APPI）",
          body: "面向日本用户，我们遵守《个人信息保护法》。我们只收集购买、License 激活和支持所需的最少个人信息。你的文档、提取文本和转换结果均在设备端处理，不会提供给第三方。你可以通过本页的联系方式请求披露、更正或删除已保留的个人信息，我们会在法律要求的合理期限内响应。",
        },
        {
          heading: "匿名改进元数据（可选）",
          body: "書類AI 工作区可共享匿名版式元数据以提升识别质量。共享默认关闭，需要你明确同意。开启后仅发送版式指纹、修正字段名和格式变化类别；金额、发行方名称、日期、OCR 文本和文件内容绝不会被发送。你可以随时在書類AI 设置中关闭共享或删除已共享数据。",
        },
        {
          heading: "Cloud AI 模式（默认关闭）",
          body: "当前版本不提供 Cloud AI 处理，默认保持关闭。未来若增加云 AI 选项，将要求你逐次或全局明确同意，不会使用你的文件进行训练，并会按服务商的不留存条款在处理后立即删除内容。",
        },
      ],
    },
    terms: {
      title: "服务条款",
      sections: [
        {
          heading: "协议范围",
          body: "这些条款适用于你使用本服务网站、浏览器端转换工具和付费套餐的行为。使用服务即表示你同意这些条款。若你代表组织使用服务，你声明有权代表该组织。",
        },
        {
          heading: "服务说明",
          body: "本服务提供浏览器端文件格式转换工具。文件在你的设备上本地处理。服务按当前形态提供，我们可能随时间新增、变更或移除工具。",
        },
        {
          heading: "无需账户，不上传",
          body: "服务不需要用户账户，也不会向我们的服务器上传文件。你转换的文件会在本机处理，不会发送给我们。唯一例外是公司内文件共享：当工作区启用时，只有你主动上传到公司/部门共享池的文件才会保存到你所在组织自有的存储（例如你自己配置的 Supabase 存储桶），并按该组织的数据存储协议处理。部分功能（如 OCR 语言数据和 License 校验）会向隐私政策中说明的第三方服务发起网络请求。",
        },
        {
          heading: "免费额度、试用与限制",
          body: "免费用户拥有每日转换额度、文件大小限制和基础工具权限。首次使用时开始 7 天完整 Pro 试用。试用与免费限制会在应用内说明，未来可能针对新用户调整，但不会影响你已购买的权利。",
        },
        {
          heading: "付费套餐与结账",
          body: "Pro 月付、Pro 年付、50 次转换包和 Lifetime 通过托管结账购买。Creem 作为商户处理支付、收据、适用的销售税及相关支付争议。购买行为同时受结账时展示的条款和退款政策约束。",
        },
        {
          heading: "License Key",
          body: "付费权限通过 Creem 发放的 License Key 激活。Key 仅供购买者在自己控制的设备上个人使用。不得分享、转售或公开 Key，也不得使用自动化手段绕过或测试限制。若 Key 被欺诈使用或违反条款，我们可能暂停访问。",
        },
        {
          heading: "可接受使用",
          body: "不得将服务用于违法活动、处理无权处理的内容、干扰服务运行，或尝试逆向工程、绕过限制。你对你转换的内容及其适用法律负责。",
        },
        {
          heading: "知识产权",
          body: "本服务及其界面按项目许可证条款提供。你保留所转换文件的所有权。我们不主张拥有你的文档、图片或提取结果。",
        },
        {
          heading: "可用性与变更",
          body: "我们力求稳定服务，但不保证不间断可用。为维护或安全，我们可能暂停或移除功能，并会尽量保留你已购买的付费权益。",
        },
        {
          heading: "不提供担保",
          body: "服务按“现状”和“可用时”提供，不含任何明示或默示保证，包括准确性、特定用途适用性和不侵权。由于字体、排版或格式限制，转换结果可能与源文件不同。",
        },
        {
          heading: "责任限制",
          body: "在法律允许的最大范围内，我们不对间接、偶然、特殊或后果性损害，以及因使用服务导致的数据、收入或利润损失承担责任。此限制不排除适用法律不可排除的责任。",
        },
        {
          heading: "适用法律与消费者权利",
          body: "你所在国家的强制性消费者保护始终适用，不会被排除。若无强制法律适用，则按服务运营者所在地法律处理；具体所在地以订单商户记录为准。争议将首先通过联系流程处理，并在可用时使用支付渠道的争议机制。",
        },
        {
          heading: "条款更新",
          body: "我们可能不时更新这些条款。重大变更会在生效前显示在本页。生效后继续使用服务即表示接受更新后的条款。",
        },
        {
          heading: "联系",
          body: `关于这些条款的问题可以发送至 ${contactPhrase}。`,
        },
      ],
    },
    refunds: {
      title: "退款政策",
      sections: [
        {
          heading: "30 天退款期",
          body: "如果付费套餐与描述不符或你对服务不满意，可在购买后 30 天内申请退款。该政策适用于 Pro 月付、Pro 年付、50 次转换包和 Lifetime。",
        },
        {
          heading: "如何申请退款",
          body: `发送邮件至 ${contactPhrase}，附上收据中的订单号和简要说明。你也可以从收据邮件进入 Creem 客户门户，使用其中的订单或支持选项。请提供结账时使用的邮箱，以便我们核对订单。`,
        },
        {
          heading: "审核与处理",
          body: "我们会在 5 个工作日内确认退款请求，通常 14 天内作出决定。批准后退款原路返回，具体到账时间取决于支付渠道和发卡行，通常需要数个工作日。",
        },
        {
          heading: "退款后的处理",
          body: "退款发放后，对应的 License Key 会被停用，剩余 Pro 或 Token 权益将被移除。你仍可按应用说明使用免费额度和 7 天试用。",
        },
        {
          heading: "取消订阅",
          body: "月付和年付订阅可随时通过 Creem 客户门户或联系我们取消。取消后不会再产生后续账单，已支付周期内仍可使用。一次性产品不会续费。",
        },
        {
          heading: "不予退款的情形",
          body: "我们不退款未从你账户发生的扣款、超过 30 天后的请求或促销赠品。免费额度和试用不是付费产品，不适用退款。",
        },
        {
          heading: "争议与投诉",
          body: `如果你认为应当退款，请先联系 ${contactPhrase}。若无法解决，你可以通过发卡行或支付渠道发起争议；欧盟消费者在适用时还可使用欧盟委员会在线争议解决平台。`,
        },
        {
          heading: "联系",
          body: `退款申请和问题可以发送至 ${contactPhrase}。`,
        },
      ],
    },
  },
  ja: {
    privacy: {
      title: "プライバシーポリシー",
      sections: [
        {
          heading: "管理者と連絡先",
          body: `書類AI は、本ウェブサイトを通じて処理される個人データの管理者です。プライバシーに関する質問やデータ保護の請求は ${contactPhrase} までお送りください。請求に対応する前に、購入時に使用したメールアドレスなどの情報で本人確認を行います。`,
        },
        {
          heading: "処理するデータ",
          body: "サービス運営に必要な最小限の個人データのみを処理します。領収書とライセンスキー発行のために Creem が使用するメールアドレスと注文情報、ライセンスキーとデバイスインスタンス ID、テーマや試用状態などの端末上の設定、IP アドレス・リクエスト時間・エラー識別子などの基本技術データを含むサーバーログです。",
        },
        {
          heading: "端末内処理",
          body: "変換はすべてブラウザ内で実行されます。文書、画像、抽出テキスト、変換結果は当社のサーバーにアップロードされず、保存もされず、モデル学習にも使用されません。出力をダウンロードしていない場合、ページを更新または閉じると未保存の処理結果は失われます。唯一の例外は社内ファイル共有です。ワークスペースで有効化されている場合、会社・部署の共有プールに意図的にアップロードしたファイルのみが、その組織が管理するストレージ（例：ご自身で設定する Supabase バケット）に保存され、その組織のデータ管理規約に従って扱われます。ローカル処理されたファイルが自動的に送信されることはありません。",
        },
        {
          heading: "端末内保存",
          body: "アプリはテーマ、試用利用状況、トークン残高、ライセンスキー、有効化状態などの小さな記録をブラウザのローカルストレージに保存します。ブラウザのサイトデータ設定からいつでも消去できます。消去するとローカルの権利が失われ、ライセンスの再有効化が必要になる場合があります。",
        },
        {
          heading: "決済、販売事業者、ライセンス",
          body: "決済は Creem が処理し、Creem が注文の販売事業者となります。カード情報は Creem が扱い、書類AI を経由しません。Creem は領収書発行、税務、ライセンスキー送付、返金のためにメールアドレス、プラン、注文情報を受け取ります。アプリは Creem のライセンス検証サービスを呼び出してキーの有効性を確認します。",
        },
        {
          heading: "再委託先とサービスプロバイダー",
          body: "ホスティングと配信は Vercel、Netlify、またはコンテナホスト、決済・領収書・税務・ライセンスキーは Creem、OCR エンジンと言語データは本サイトの静的アセットとして提供されます。各事業者は役割に必要なデータのみを受け取り、自社の DPA または規約に従って処理します。アップロードされたファイルや変換結果が再委託先に送信されることはありません。",
        },
        {
          heading: "越境移転",
          body: "ウェブサイトは米国または欧州でホストされ、世界中からアクセスできます。Creem は適用される保護措置に基づき、お客様の国以外で決済・注文データを処理することがあります。EU または英国の個人データが EEA または英国外へ移転される場合、標準契約条項や十分性認定などの受領側の保護措置に依拠します。ファイル内容は端末に留まり、移転されません。",
        },
        {
          heading: "法的根拠",
          body: "GDPR 上、契約の履行（ツール提供、ライセンス有効化、購入処理）、正当な利益（サービスの運営・保護、不正防止、信頼性向上）、法的義務（Creem が保持する税務・決済記録）に基づいて処理します。ファイルのローカル処理はお客様の指示に基づき、当社への送信を伴いません。",
        },
        {
          heading: "GDPR 上の権利",
          body: `EU または英国にお住まいの場合、アクセス、訂正、消去、処理制限、データポータビリティ、正当な利益に基づく処理への異議申立ての権利があります。${contactPhrase} までご連絡ください。5 営業日以内に受領を確認し、通常 30 日以内に対応します。複雑な請求では法で認められた延長が一度可能です。`,
        },
        {
          heading: "CCPA/CPRA 上の権利",
          body: `カリフォルニア州居住者は、収集される個人情報の把握、削除、不正確な情報の訂正、販売・共有のオプトアウト、機微な個人情報の利用制限を求める権利があります。書類AI は個人情報を販売または共有せず、依頼された目的以外に機微な情報を使用しません。${contactPhrase} までご連絡ください。45 日以内に対応し、法で認められた 45 日の延長が一度可能です。権利行使を理由に差別することはありません。`,
        },
        {
          heading: "保持と削除",
          body: "変換はブラウザ内で行われるため、ファイルと抽出コンテンツは保持されません。ブラウザのローカルストレージはお客様が管理できます。Creem は規約と適用法令に基づき注文、領収書、税務、ライセンス記録を保持します。Creem のカスタマーポータルまたは当社を通じて削除や訂正を依頼できます。",
        },
        {
          heading: "子ども",
          body: "本サービスは 16 歳未満の子どもを対象としておらず、子どもの個人データを意図的に収集しません。子どもが個人データを提供したと思われる場合はご連絡ください。合理的な範囲で削除します。",
        },
        {
          heading: "苦情",
          body: `データ保護の権利が尊重されていないと思われる場合は、まず ${contactPhrase} にご連絡ください。解決しない場合は、居住国のデータ保護機関または英国の情報コミッショナー事務所に苦情を申し立てることができます。`,
        },
        {
          heading: "方針の変更",
          body: "サービスや事業者が変わった場合に本方針を更新します。ページ上部の日付が最新の更新日を示し、重要な変更は発効前にサイト上で告知します。",
        },
        {
          heading: "個人情報の保護に関する法律（個人情報保護法）",
          body: "日本国内の利用者に対しては、個人情報の保護に関する法律を遵守します。購入、ライセンス有効化、サポートに必要な最小限の個人情報のみを取得します。文書、抽出テキスト、変換結果は端末内で処理され、第三者に提供されません。保有する個人情報の開示・訂正・削除を希望される場合は、本ページの連絡先までご請求ください。法令で定められた合理的な期間内に対応します。",
        },
        {
          heading: "匿名改善データ（任意）",
          body: "請求書AIでは、認識精度の改善のために匿名のレイアウトメタデータを共有できます。共有は既定でオフであり、明示的な同意が必要です。有効にした場合も、レイアウトの特徴、修正した項目名、形式変更カテゴリのみを送信し、金額、発行元名、日付、OCRテキスト、ファイル内容は一切含みません。請求書AIの設定からいつでも共有を停止し、既に共有したデータを削除できます。",
        },
        {
          heading: "クラウドAI（既定でオフ）",
          body: "クラウドAI処理は現在のバージョンでは提供されておらず、既定でオフです。将来クラウドAIオプションを追加する場合は、利用の都度または設定画面で明示的な同意を求め、ファイルを学習に使用せず、処理完了後は事業者がデータを保持しない条件に従って直ちに削除します。",
        },
      ],
    },
    terms: {
      title: "利用規約",
      sections: [
        {
          heading: "規約の適用",
          body: "本規約は 書類AI のウェブサイト、ブラウザ内変換ツール、有料プランの利用に適用されます。サービスを利用することで本規約に同意したものとみなされます。組織を代表して利用する場合は、その組織を拘束する権限があることを表明するものとします。",
        },
        {
          heading: "サービス内容",
          body: "書類AI はブラウザ内でファイル形式を変換するツールを提供します。ファイルはお客様の端末上でローカル処理されます。サービスは現状のまま提供され、ツールの追加・変更・削除が行われることがあります。",
        },
        {
          heading: "アカウント不要・アップロードなし",
          body: "ユーザーアカウントは不要で、ファイルは当社にアップロードされません。変換するファイルはお客様の端末上でローカル処理され、当社へ送信されることはありません。唯一の例外は社内ファイル共有です。ワークスペースで有効化されている場合、会社・部署の共有プールに意図的にアップロードしたファイルのみが、その組織が管理するストレージ（例：ご自身で設定する Supabase バケット）に保存され、その組織のデータ管理規約に従って扱われます。OCR 言語データやライセンス検証など一部の機能は、プライバシーポリシーに記載の第三者サービスへのネットワークリクエストを行います。",
        },
        {
          heading: "無料枠、試用、制限",
          body: "無料ユーザーには毎日の変換枠、ファイルサイズ上限、基本ツールへのアクセスが提供されます。初回利用時に 7 日間の Pro 試用が開始されます。制限はアプリ内に表示され、新規ユーザー向けに変更される場合がありますが、購入済みの権利には影響しません。",
        },
        {
          heading: "有料プランと決済",
          body: "Pro 月額、Pro 年額、50 回変換パック、Lifetime はホスト型チェックアウトで購入できます。Creem が販売事業者として決済、領収書、適用される消費税、関連する支払い紛争を処理します。購入にはチェックアウト時に表示される規約と返金ポリシーが適用されます。",
        },
        {
          heading: "ライセンスキー",
          body: "有料アクセスは Creem が発行するライセンスキーで有効化されます。キーは購入者が管理する端末での個人利用を想定しています。キーの共有、転売、公開、自動化による制限回避や試験は禁止です。不正利用が判明した場合はアクセスを停止することがあります。",
        },
        {
          heading: "許容される利用",
          body: "違法行為、処理する権利のないコンテンツの処理、サービス妨害、制限のリバースエンジニアリングや回避にサービスを使用してはなりません。変換するコンテンツとその適用法令について責任を負います。",
        },
        {
          heading: "知的財産",
          body: "書類AI とそのインターフェースはプロジェクトのライセンス条件で提供されます。変換するファイルの所有権はお客様に帰属します。当社は文書、画像、抽出結果の所有権を主張しません。",
        },
        {
          heading: "可用性と変更",
          body: "安定した運用を目指しますが、中断のない可用性を保証しません。保守やセキュリティのために機能を一時停止・削除することがあり、購入済みの有料権利の維持に努めます。",
        },
        {
          heading: "保証の否認",
          body: "サービスは現状有姿で提供され、正確性、特定目的への適合性、非侵害を含むいかなる保証もありません。フォント、レイアウト、形式の制限により変換結果が元のファイルと異なる場合があります。",
        },
        {
          heading: "責任の制限",
          body: "法令で認められる最大限の範囲で、間接的・付随的・特別・結果的損害、およびデータ、収益、利益の損失について責任を負いません。適用法令で排除できない責任は制限されません。",
        },
        {
          heading: "準拠法と消費者保護",
          body: "お客様の国の強行的な消費者保護規定は常に適用され、排除されません。強行規定がない場合、注文の販売事業者記録に基づく事業者の設立国法が適用されます。紛争はまず連絡プロセスで処理し、利用可能な場合は決済事業者の紛争解決手段を利用します。",
        },
        {
          heading: "規約の変更",
          body: "本規約は随時更新されることがあります。重要な変更は発効前に本ページに表示されます。発効後にサービスを継続利用すると、更新後の規約に同意したものとみなされます。",
        },
        {
          heading: "連絡先",
          body: `本規約に関する質問は ${contactPhrase} までお送りください。`,
        },
      ],
    },
    refunds: {
      title: "返金ポリシー",
      sections: [
        {
          heading: "30 日間の返金期間",
          body: "有料プランが説明どおりに動作しない場合、またはサービスに満足できない場合、購入から 30 日以内に返金を申請できます。Pro 月額、Pro 年額、50 回変換パック、Lifetime が対象です。",
        },
        {
          heading: "返金の申請方法",
          body: `領収書の注文番号と簡単な理由を添えて ${contactPhrase} までメールをお送りください。領収書メールから Creem のカスタマーポータルを開き、注文またはサポートのオプションを使うこともできます。本人確認のため、購入時に使用したメールアドレスをご記入ください。`,
        },
        {
          heading: "審査と処理",
          body: "返金申請は 5 営業日以内に受領を確認し、通常 14 日以内に判断します。承認された返金は元の支払い方法に戻されます。実際の反映期間は決済事業者とカード会社により異なり、数営業日かかる場合があります。",
        },
        {
          heading: "返金後の処理",
          body: "返金が行われると、関連するライセンスキーは無効化され、残りの Pro またはトークン権利は削除されます。無料枠と 7 日間の試用は引き続きアプリの説明に従って利用できます。",
        },
        {
          heading: "解約",
          body: "月額・年額サブスクリプションは Creem のカスタマーポータルまたは当社への連絡でいつでも解約できます。解約後は将来の請求が停止し、支払済み期間の終了までアクセスできます。買い切り製品は自動更新されません。",
        },
        {
          heading: "返金対象外",
          body: "お客様のアカウントに発生していない請求、30 日経過後の申請、プロモーションによる贈呈品は返金対象外です。無料枠と試用は有料製品ではないため返金対象ではありません。",
        },
        {
          heading: "紛争と苦情",
          body: `返金が必要と思われる場合は、まず ${contactPhrase} にご連絡ください。解決しない場合はカード会社や決済事業者を通じて紛争を申し立てることができ、EU 消費者の場合は欧州委員会のオンライン紛争解決プラットフォームを利用できる場合があります。`,
        },
        {
          heading: "連絡先",
          body: `返金申請と質問は ${contactPhrase} までお送りください。`,
        },
      ],
    },
  },
};

const LEGAL_EXTRA: Record<Lang, Record<Exclude<PolicyId, BasePolicyId>, PolicyDoc>> = {
  ja: {
    spec: {
      title: "特定商取引法に基づく表記",
      sections: [
        {
          heading: "事業者名・所在地・連絡先",
          body: `事業者名：${BUSINESS_NAME}。所在地：${BUSINESS_ADDRESS}。電話番号：${BUSINESS_PHONE}。メールアドレス：${contactPhrase}。`,
        },
        {
          heading: "販売価格",
          body: "プランページに表示する価格は参考価格です。実際の販売価格、消費税、手数料はCreemのチェックアウト画面で確認できます。価格は予告なく変更される場合があります。",
        },
        {
          heading: "支払方法",
          body: "クレジットカードなど、Creemが提供する決済方法を利用できます。カード情報はCreemが直接処理し、当サイトを経由しません。",
        },
        {
          heading: "商品の引渡時期",
          body: "デジタル商品のため、決済完了後にライセンスキーを購入時のメールアドレス宛に送付します。メールが届かない場合はサポートまでご連絡ください。",
        },
        {
          heading: "返品・返金",
          body: "デジタル商品ですが、購入から30日以内であれば返金ポリシーに基づき返金を検討します。詳細は返金ポリシーをご確認ください。",
        },
        {
          heading: "サポート窓口",
          body: `製品の使い方、ライセンス、返金に関するお問い合わせは ${contactPhrase} までお願いします。`,
        },
      ],
    },
    disclaimer: {
      title: "免責事項",
      sections: [
        {
          heading: "本ツールの位置づけ",
          body: "本ツールは請求書・領収書などの書類整理を補助するためのツールであり、法律、税務、会計上の助言を構成するものではありません。",
        },
        {
          heading: "OCRと入力内容の確認",
          body: "OCRや自動抽出には誤認識の可能性があります。出力内容は必ず元の書類と照合し、利用者の責任において確認してください。",
        },
        {
          heading: "登録番号の確認",
          body: "適格請求書発行事業者登録番号のチェックは形式上のものであり、登録の有効性を保証するものではありません。国税庁の公表情報で必ず確認してください。",
        },
        {
          heading: "電子帳簿保存法",
          body: "電子帳簿保存法対応パックは書類整理の補助として提供されます。保存形式、保存期間、検索要件などは法定要件を満たすか専門家または税務署に確認してください。",
        },
        {
          heading: "会計ソフトとの連携",
          body: "freee、マネーフォワード等へのCSV取り込みは各ソフトウェアの最新仕様に依存します。取り込み前に必ずテストし、科目や税区分を確認してください。",
        },
        {
          heading: "最終的な責任",
          body: "本ツールの利用により生じたいかなる損害についても、当方は法律で認められる範囲で責任を負いません。最終的な申告責任は利用者が負います。",
        },
      ],
    },
  },
  en: {
    spec: {
      title: "Information under the Specified Commercial Transactions Act",
      sections: [
        {
          heading: "Operator, address, and contact",
          body: `Operator: ${BUSINESS_NAME}. Address: ${BUSINESS_ADDRESS}. Phone: ${BUSINESS_PHONE}. Email: ${contactPhrase}. This page is a template and must be replaced with real business details before launch.`,
        },
        {
          heading: "Prices",
          body: "Prices shown on the pricing page are reference prices. The final price, consumption tax, and fees are confirmed on the Creem checkout screen and may change without notice.",
        },
        {
          heading: "Payment methods",
          body: "Payments are processed by Creem through its supported methods. Card details are handled by Creem and never pass through this site.",
        },
        {
          heading: "Delivery of digital goods",
          body: "License keys are delivered to the email address used at checkout immediately after payment. Contact support if the email does not arrive.",
        },
        {
          heading: "Returns and refunds",
          body: "Digital products are eligible for refund consideration within 30 days of purchase under the Refund Policy.",
        },
        {
          heading: "Support",
          body: `For product, license, or refund inquiries, contact ${contactPhrase}.`,
        },
      ],
    },
    disclaimer: {
      title: "Disclaimer",
      sections: [
        {
          heading: "Purpose of this tool",
          body: "This tool helps organize invoices and receipts and does not constitute legal, tax, or accounting advice.",
        },
        {
          heading: "OCR accuracy",
          body: "OCR and automatic extraction may contain errors. Always compare output with the original document and verify it under your own responsibility.",
        },
        {
          heading: "Registration numbers",
          body: "The qualified invoice registration number check is format-only and does not guarantee registration validity. Always verify against the NTA public list.",
        },
        {
          heading: "Electronic bookkeeping law",
          body: "The electronic bookkeeping pack is an organization aid. Confirm storage formats, retention periods, and search requirements with a professional or tax office.",
        },
        {
          heading: "Accounting software integration",
          body: "CSV imports for freee, Money Forward, and similar services depend on each product's latest specifications. Test before use and confirm accounts and tax categories.",
        },
        {
          heading: "Final responsibility",
          body: "To the maximum extent permitted by law, we are not liable for damages arising from use of this tool. The user is responsible for final filing.",
        },
      ],
    },
  },
  zh: {
    spec: {
      title: "特定商取引法标识",
      sections: [
        {
          heading: "经营者、地址与联系方式",
          body: `经营者：${BUSINESS_NAME}。地址：${BUSINESS_ADDRESS}。电话：${BUSINESS_PHONE}。邮箱：${contactPhrase}。本页为模板，上线前请替换为真实信息。`,
        },
        {
          heading: "销售价格",
          body: "定价页面显示的价格为参考价格。实际价格、消费税和手续费以 Creem 结账页面为准，并可能随时变更。",
        },
        {
          heading: "支付方式",
          body: "通过 Creem 支持的支付方式结算。卡号信息由 Creem 直接处理，不经过本网站。",
        },
        {
          heading: "交付时间",
          body: "数字商品将在支付完成后，将 License Key 发送至购买时使用的邮箱。未收到请联系客服。",
        },
        {
          heading: "退货与退款",
          body: "数字商品可在购买后 30 天内按退款政策申请退款。",
        },
        {
          heading: "客服窗口",
          body: `产品、License 或退款咨询请联系 ${contactPhrase}。`,
        },
      ],
    },
    disclaimer: {
      title: "免责声明",
      sections: [
        {
          heading: "工具定位",
          body: "本工具用于辅助整理请求书、收据等文件，不构成法律、税务或会计意见。",
        },
        {
          heading: "OCR 与输入内容确认",
          body: "OCR 和自动提取存在误识别可能。请务必与原始文件核对，并在使用者责任下确认输出。",
        },
        {
          heading: "注册编号",
          body: "合格请求书注册编号检查仅针对格式，不保证登记有效性。请务必以国税厅公开信息为准。",
        },
        {
          heading: "电子账簿保存法",
          body: "电子账簿支持包仅用于整理辅助。保存形式、保存年限和检索要件请向专业人士或税务署确认。",
        },
        {
          heading: "会计软件对接",
          body: "freee、Money Forward 等 CSV 导入依赖各软件最新规格，导入前请测试并确认科目与税区分。",
        },
        {
          heading: "最终责任",
          body: "在法律允许范围内，我们不承担因使用本工具造成的损失。最终申报责任由使用者承担。",
        },
      ],
    },
  },
};

export default function LegalPage() {
  const [policy, setPolicy] = useState<PolicyId>("privacy");
  const { locale } = useAppLocale();
  const lang: Lang = locale;
  const content = { ...CONTENT[lang], ...LEGAL_EXTRA[lang] }[policy];

  const isUnset = (value: string): boolean =>
    !value.trim() || /^\[.*\]$/.test(value.trim()) || /example\.|your-domain|YOUR_/i.test(value);
  const configChecks = [
    { label: "事業者名", value: BUSINESS_NAME },
    { label: "所在地", value: BUSINESS_ADDRESS },
    { label: "電話番号", value: BUSINESS_PHONE },
    { label: "サポートメール", value: CONTACT_EMAIL },
  ];
  const missingConfig = configChecks.filter((item) => isUnset(item.value)).map((item) => item.label);
  const configReady = missingConfig.length === 0;

  const updatedLabel = "最終更新: 2026-08-14";
  const contactLabel = "連絡先";

  return (
    <div className="legal-page">
      <div className="legal-tabs">
        {POLICY_TABS.map((t) => (
          <button key={t.id} className={policy === t.id ? "active" : ""} onClick={() => setPolicy(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <h2>{content.title}</h2>
      <p className="legal-updated">{updatedLabel}</p>
      {policy === "spec" &&
        (configReady ? (
          <p className="legal-config-ok">公開設定：完了。この情報を特定商取引法に基づく表記として表示しています。</p>
        ) : (
          <p className="legal-config-missing">公開設定：未完了。公開前に設定してください：{missingConfig.join("、")}。</p>
        ))}
      {CONTACT_EMAIL && (
        <p className="legal-contact">
          {contactLabel}: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      )}
      {content.sections.map((s) => (
        <section key={s.heading}>
          <h3>{s.heading}</h3>
          <p>{s.body}</p>
        </section>
      ))}
    </div>
  );
}
