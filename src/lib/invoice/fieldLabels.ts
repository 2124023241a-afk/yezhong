import type { InvoiceI18nKey } from "./i18n";

export const FIELD_LABELS: Record<string, InvoiceI18nKey> = {
  docType: "docType",
  issuer: "issuer",
  invoiceNumber: "invoiceNumber",
  issueDate: "issueDate",
  dueDate: "dueDate",
  subtotal: "subtotal",
  tax: "tax",
  total: "total",
  registrationNumber: "registrationNumber",
  paymentMethod: "paymentMethod",
  bankInfo: "bankInfo",
  notes: "notes",
  receiptNumber: "receiptNumber",
  amount: "amount",
  taxIncluded: "taxIncluded",
  itemName: "itemName",
  category: "category",
  direction: "direction",
  taxRate: "taxRate",
};
