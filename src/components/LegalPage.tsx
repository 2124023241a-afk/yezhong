import { useState } from "react";
import { SUPPORT_EMAIL } from "../config/billing";

type PolicyId = "privacy" | "terms" | "refunds";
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
  { id: "privacy", label: "Privacy" },
  { id: "terms", label: "Terms" },
  { id: "refunds", label: "Refunds" },
];

const LANG_TABS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "zh", label: "中文" },
  { id: "ja", label: "日本語" },
];

const CONTACT_EMAIL = SUPPORT_EMAIL;
const contactPhrase = CONTACT_EMAIL || "the support address configured for this deployment";

const CONTENT: Record<Lang, Record<PolicyId, PolicyDoc>> = {
  en: {
    privacy: {
      title: "Privacy Policy",
      sections: [
        {
          heading: "Data controller and contact",
          body: `FormatToolkit is the data controller for personal data processed through this website. Privacy requests and data protection questions can be sent to ${contactPhrase}. Before we fulfil a request, we verify your identity using information you provide, such as the email address used for a purchase.`,
        },
        {
          heading: "What we process",
          body: "We process the minimum personal data needed to run the service: the email and order details Creem uses to issue receipts and license keys, license keys and device instance IDs, local preference data such as theme and trial state, and server logs limited to basic technical data such as IP address, request time, and error identifiers.",
        },
        {
          heading: "Local processing",
          body: "FormatToolkit runs conversion in your browser. Your documents, images, extracted text, and converted files are not uploaded to our server, are not stored by us, and are not used for model training. If you close or refresh the page, in-progress local work is lost unless you have already downloaded the output.",
        },
        {
          heading: "Data stored on your device",
          body: "The app stores small preference and entitlement records in your browser's local storage, including theme, trial usage, token balance, license key, and activation state. You can clear them at any time through your browser's site data controls. Clearing site data removes local entitlements and may require you to reactivate your license.",
        },
        {
          heading: "Payments, merchant of record, and licensing",
          body: "Payments are processed by Creem, which acts as merchant of record. Card details are handled by Creem and never pass through FormatToolkit. Creem receives your email, plan, and order details to issue receipts, handle tax, send license keys, and support refunds. The app calls Creem's license validation service to confirm whether an entered key is valid.",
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
          body: `California residents have the right to know what personal information we collect, to request deletion, to request correction of inaccurate information, to opt out of sale or sharing, and to limit use of sensitive personal information. FormatToolkit does not sell or share personal information and does not use sensitive personal information for purposes other than those you request. We do not discriminate against you for exercising these rights. Submit requests to ${contactPhrase}; we respond within 45 days, with one possible extension of another 45 days.`,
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
      ],
    },
    terms: {
      title: "Terms of Service",
      sections: [
        {
          heading: "Agreement",
          body: "These terms govern your use of FormatToolkit, its website, browser-based conversion tools, and paid plans. By using the service, you agree to these terms. If you are using the service on behalf of an organization, you represent that you have authority to bind that organization.",
        },
        {
          heading: "Service description",
          body: "FormatToolkit provides browser-based file conversion tools. Files are processed locally on your device. We provide the service in its current form and may add, change, or remove tools over time.",
        },
        {
          heading: "No account or upload",
          body: "The service does not require a user account and does not upload files to us. OCR engine and language data are served as static assets from this website, and license validation is performed through Creem as described in the Privacy Policy.",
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
          body: "FormatToolkit and its interface are provided under the terms of the project license. You retain ownership of the files you convert. We do not claim ownership of your documents, images, or extracted output.",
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
          body: `FormatToolkit 是本网站所处理个人数据的控制者。隐私请求和数据保护问题请发送至 ${contactPhrase}。在处理请求前，我们会使用你提供的信息（例如购买时使用的邮箱）验证身份。`,
        },
        {
          heading: "我们处理哪些数据",
          body: "我们只处理运行服务所需的最少数据：Creem 开具收据和发放 License 时使用的邮箱及订单信息、License Key 和设备实例 ID、主题与试用状态等本地偏好，以及仅含 IP、请求时间和错误标识等基础技术数据的安全日志。",
        },
        {
          heading: "本地处理",
          body: "转换完全在你的浏览器中运行。你的文档、图片、提取文本和转换结果不会上传到我们的服务器，不会被我们保存，也不会用于模型训练。若未下载输出文件，刷新或关闭页面后未保存的本地处理结果会丢失。",
        },
        {
          heading: "设备端存储",
          body: "应用会在浏览器本地存储中保存主题、试用用量、Token 余额、License Key 和激活状态等少量记录。你随时可以通过浏览器的站点数据设置清除；清除后本地权益会失效，可能需要重新激活 License。",
        },
        {
          heading: "支付、商户与 License",
          body: "支付由 Creem 处理，Creem 是订单的商户。卡号信息只经过 Creem，不会经过 FormatToolkit。Creem 会收到你的邮箱、套餐和订单信息，用于开票、税务、发放 License 和退款。应用会调用 Creem 的 License 校验服务确认输入的 Key 是否有效。",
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
          body: `加州居民有权了解我们收集的个人信息、请求删除、请求更正不准确信息、选择退出出售或共享，并限制敏感个人信息的使用。FormatToolkit 不出售或共享个人信息，也不会在请求用途之外使用敏感个人信息。行使权利请联系 ${contactPhrase}；我们会在 45 天内回复，可依法延长 45 天，且不会因行使权利而歧视你。`,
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
      ],
    },
    terms: {
      title: "服务条款",
      sections: [
        {
          heading: "协议范围",
          body: "这些条款适用于你使用 FormatToolkit 网站、浏览器端转换工具和付费套餐的行为。使用服务即表示你同意这些条款。若你代表组织使用服务，你声明有权代表该组织。",
        },
        {
          heading: "服务说明",
          body: "FormatToolkit 提供浏览器端文件格式转换工具。文件在你的设备上本地处理。服务按当前形态提供，我们可能随时间新增、变更或移除工具。",
        },
        {
          heading: "无需账户，不上传",
          body: "服务不需要用户账户，也不会向服务器上传文件。部分功能（如 OCR 语言数据和 License 校验）会向隐私政策中说明的第三方服务发起网络请求。",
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
          body: "FormatToolkit 及其界面按项目许可证条款提供。你保留所转换文件的所有权。我们不主张拥有你的文档、图片或提取结果。",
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
          body: `FormatToolkit は、本ウェブサイトを通じて処理される個人データの管理者です。プライバシーに関する質問やデータ保護の請求は ${contactPhrase} までお送りください。請求に対応する前に、購入時に使用したメールアドレスなどの情報で本人確認を行います。`,
        },
        {
          heading: "処理するデータ",
          body: "サービス運営に必要な最小限の個人データのみを処理します。領収書とライセンスキー発行のために Creem が使用するメールアドレスと注文情報、ライセンスキーとデバイスインスタンス ID、テーマや試用状態などの端末上の設定、IP アドレス・リクエスト時間・エラー識別子などの基本技術データを含むサーバーログです。",
        },
        {
          heading: "端末内処理",
          body: "変換はすべてブラウザ内で実行されます。文書、画像、抽出テキスト、変換結果は当社のサーバーにアップロードされず、保存もされず、モデル学習にも使用されません。出力をダウンロードしていない場合、ページを更新または閉じると未保存の処理結果は失われます。",
        },
        {
          heading: "端末内保存",
          body: "アプリはテーマ、試用利用状況、トークン残高、ライセンスキー、アクティベーション状態などの小さな記録をブラウザのローカルストレージに保存します。ブラウザのサイトデータ設定からいつでも消去できます。消去するとローカルの権利が失われ、ライセンスの再アクティベーションが必要になる場合があります。",
        },
        {
          heading: "決済、販売事業者、ライセンス",
          body: "決済は Creem が処理し、Creem が注文の販売事業者となります。カード情報は Creem が扱い、FormatToolkit を経由しません。Creem は領収書発行、税務、ライセンスキー送付、返金のためにメールアドレス、プラン、注文情報を受け取ります。アプリは Creem のライセンス検証サービスを呼び出してキーの有効性を確認します。",
        },
        {
          heading: "再処理委託先とサービスプロバイダー",
          body: "ホスティングと配信は Vercel、Netlify、またはコンテナホスト、決済・領収書・税務・ライセンスキーは Creem、OCR エンジンと言語データは本サイトの静的アセットとして提供されます。各事業者は役割に必要なデータのみを受け取り、自社の DPA または規約に従って処理します。アップロードされたファイルや変換結果が再処理委託先に送信されることはありません。",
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
          body: `カリフォルニア州居住者は、収集される個人情報の把握、削除、不正確な情報の訂正、販売・共有のオプトアウト、機微な個人情報の利用制限を求める権利があります。FormatToolkit は個人情報を販売または共有せず、依頼された目的以外に機微な情報を使用しません。${contactPhrase} までご連絡ください。45 日以内に対応し、法で認められた 45 日の延長が一度可能です。権利行使を理由に差別することはありません。`,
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
      ],
    },
    terms: {
      title: "利用規約",
      sections: [
        {
          heading: "規約の適用",
          body: "本規約は FormatToolkit のウェブサイト、ブラウザ内変換ツール、有料プランの利用に適用されます。サービスを利用することで本規約に同意したものとみなされます。組織を代表して利用する場合は、その組織を拘束する権限があることを表明するものとします。",
        },
        {
          heading: "サービス内容",
          body: "FormatToolkit はブラウザ内でファイル形式を変換するツールを提供します。ファイルはお客様の端末上でローカル処理されます。サービスは現状のまま提供され、ツールの追加・変更・削除が行われることがあります。",
        },
        {
          heading: "アカウント不要・アップロードなし",
          body: "ユーザーアカウントは不要で、ファイルは当社にアップロードされません。OCR 言語データやライセンス検証など一部の機能は、プライバシーポリシーに記載の第三者サービスへのネットワークリクエストを行います。",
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
          body: "FormatToolkit とそのインターフェースはプロジェクトのライセンス条件で提供されます。変換するファイルの所有権はお客様に帰属します。当社は文書、画像、抽出結果の所有権を主張しません。",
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
          body: "お客様の国の強行的な消費者保護規定は常に適用され、排除されません。強行規定がない場合、注文の販売事業者記録に基づく事業者の設立国法が適用されます。紛争はまず連絡プロセスで処理し、利用可能な場合は決済事業者の紛争チャネルを使用します。",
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
          body: "月額・年額サブスクリプションは Creem のカスタマーポータルまたは当社への連絡でいつでも解約できます。解約後は将来の請求が停止し、支払済み期間の終了までアクセスできます。一回性の製品は自動更新されません。",
        },
        {
          heading: "返金対象外",
          body: "お客様のアカウントに発生していない請求、30 日経過後の申請、プロモーションの贈呈品は返金対象外です。無料枠と試用は有料製品ではないため返金対象ではありません。",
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

export default function LegalPage() {
  const [policy, setPolicy] = useState<PolicyId>("privacy");
  const [lang, setLang] = useState<Lang>("en");
  const content = CONTENT[lang][policy];

  return (
    <div className="legal-page">
      <div className="legal-tabs">
        {LANG_TABS.map((t) => (
          <button key={t.id} className={lang === t.id ? "active" : ""} onClick={() => setLang(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="legal-tabs">
        {POLICY_TABS.map((t) => (
          <button key={t.id} className={policy === t.id ? "active" : ""} onClick={() => setPolicy(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <h2>{content.title}</h2>
      <p className="legal-updated">Last updated: 2026-08-09</p>
      {CONTACT_EMAIL && (
        <p className="legal-contact">
          Contact: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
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
