import { useState } from "react";
import { SUPPORT_EMAIL } from "../config/billing";

type Tab = "privacy" | "terms" | "refunds";

const TABS: { id: Tab; label: string }[] = [
  { id: "privacy", label: "Privacy" },
  { id: "terms", label: "Terms" },
  { id: "refunds", label: "Refunds" },
];

const CONTENT: Record<Tab, { title: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        heading: "Local processing",
        body: "FormatToolkit runs file conversion entirely in your browser. Your documents, images, and extracted text are not uploaded to or stored on our servers.",
      },
      {
        heading: "Data stored on your device",
        body: "The app stores small preference and license records in your browser, including theme, trial usage, and your activation state. You can clear them at any time by removing the site's local storage.",
      },
      {
        heading: "Payments",
        body: "Payments are processed by Creem, our checkout and licensing provider. Card details are handled by Creem and never pass through FormatToolkit. Creem receives your email and order details to issue a receipt and license key.",
      },
      {
        heading: "Data retention and deletion",
        body: "We do not operate a user account database. License validation is performed with Creem, which retains the order and license records you need to access your purchase. You can request deletion of your Creem records through " + SUPPORT_EMAIL + " or the Creem customer portal.",
      },
      {
        heading: "Legal bases",
        body: "Under the GDPR we process data on the basis of performance of a contract (providing the tool and activating licenses), legitimate interest (operating and securing the service), and legal obligation (tax and payment records held by Creem).",
      },
      {
        heading: "Subprocessors",
        body: "The service is hosted on overseas infrastructure (Vercel, Netlify, or a container provider). Payment and license processing is handled by Creem. No files or extracted content are uploaded to any server.",
      },
      {
        heading: "International transfers",
        body: "The service is hosted in the United States or Europe. User data is not stored in mainland China. EU/UK users' payment records are processed by Creem under its applicable safeguards.",
      },
      {
        heading: "Your rights",
        body: "EU/UK residents may exercise GDPR rights (access, correction, erasure, restriction, portability, objection) by emailing " + SUPPORT_EMAIL + ". California residents may request access, deletion, and correction under the CCPA/CPRA and opt out of sale or sharing; FormatToolkit does not sell or share personal information. We respond within 30 days (GDPR) or 45 days (CCPA).",
      },
      {
        heading: "Children",
        body: "The service is not directed at children under 16, and we do not knowingly collect their data.",
      },
      {
        heading: "Complaints",
        body: "You may lodge a complaint with your local data protection authority. We ask that you contact " + SUPPORT_EMAIL + " first so we can resolve the issue directly.",
      },
      {
        heading: "Contact",
        body: "Questions about privacy can be sent to " + SUPPORT_EMAIL + ".",
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    sections: [
      {
        heading: "Service",
        body: "FormatToolkit provides browser-based file conversion tools. The service is provided as-is, without warranties of any kind.",
      },
      {
        heading: "Free and paid tiers",
        body: "Free users receive a daily conversion allowance and a 7-day trial. Pro and token plans grant the entitlements shown at checkout.",
      },
      {
        heading: "Licenses",
        body: "Paid access is activated with a license key. A license key is intended for personal use on the devices you control. Sharing, reselling, or automated abuse of license keys may result in suspension.",
      },
      {
        heading: "Payments",
        body: "Purchases are fulfilled by Creem as the merchant of record. Creem is responsible for payment processing, receipts, and applicable sales tax handling. Any disputes or refunds are subject to the Refund Policy.",
      },
      {
        heading: "Data protection requests",
        body: "GDPR and CCPA/CPRA requests can be submitted by emailing " + SUPPORT_EMAIL + ". We verify identity before fulfilling requests and do not discriminate against users who exercise their rights.",
      },
      {
        heading: "Acceptable use",
        body: "You may not use the service for unlawful activity, to process content you do not have the right to process, or to interfere with the operation of the service.",
      },
    ],
  },
  refunds: {
    title: "Refund Policy",
    sections: [
      {
        heading: "30-day refunds",
        body: "If a paid plan does not work as described, contact " + SUPPORT_EMAIL + " within 30 days of purchase and we will review your request.",
      },
      {
        heading: "How refunds are handled",
        body: "Approved refunds are returned to the original payment method. The associated license key may be deactivated when a refund is issued.",
      },
      {
        heading: "Trial and free tier",
        body: "The 7-day trial and free tier do not require payment and are not eligible for refunds.",
      },
    ],
  },
};

export default function LegalPage() {
  const [tab, setTab] = useState<Tab>("privacy");
  const content = CONTENT[tab];

  return (
    <div className="legal-page">
      <div className="legal-tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <h2>{content.title}</h2>
      {content.sections.map((s) => (
        <section key={s.heading}>
          <h3>{s.heading}</h3>
          <p>{s.body}</p>
        </section>
      ))}
    </div>
  );
}
