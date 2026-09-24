import { memo } from "react";
import type { InvoiceItem } from "../../lib/invoice/types";
import type { InvoiceT } from "./InvoiceHeader";

interface Props {
  t: InvoiceT;
  item: InvoiceItem;
  clientName: string;
  printedAt: string;
  operator?: string;
}

function value(input?: string): string {
  return input?.trim() || "-";
}

function InvoicePrintSheet({ t, item, clientName, printedAt, operator }: Props) {
  const fields = item.fields;
  const title =
    fields.docType === "invoice"
      ? t("invoice")
      : fields.docType === "receipt"
        ? t("receipt")
        : t("unknown");
  const documentNumber = fields.invoiceNumber || fields.receiptNumber;
  const amount = fields.total || fields.amount;
  const printedAtLabel = new Date(printedAt).toLocaleString("ja-JP");

  return (
    <article className="invoice-print-sheet" aria-hidden="true">
      <header className="invoice-print-sheet-head">
        <div>
          <p>{clientName}</p>
          <h1>{title}</h1>
        </div>
        <span>
          {t("printedAt")}: {printedAtLabel}
        </span>
      </header>

      <dl className="invoice-print-sheet-meta">
        <div>
          <dt>{t("issuer")}</dt>
          <dd>{value(fields.issuer)}</dd>
        </div>
        <div>
          <dt>{t("printDocumentNumber")}</dt>
          <dd>{value(documentNumber)}</dd>
        </div>
        <div>
          <dt>{t("issueDate")}</dt>
          <dd>{value(fields.issueDate)}</dd>
        </div>
        <div>
          <dt>{t("dueDate")}</dt>
          <dd>{value(fields.dueDate)}</dd>
        </div>
        <div>
          <dt>{t("registrationNumber")}</dt>
          <dd>{value(fields.registrationNumber)}</dd>
        </div>
        <div>
          <dt>{t("category")}</dt>
          <dd>{value(fields.category)}</dd>
        </div>
        <div>
          <dt>{t("paymentMethod")}</dt>
          <dd>{value(fields.paymentMethod)}</dd>
        </div>
        <div>
          <dt>{t("bankInfo")}</dt>
          <dd>{value(fields.bankInfo)}</dd>
        </div>
      </dl>

      {item.detailRows?.length ? (
        <table className="invoice-print-sheet-table">
          <thead>
            <tr>
              <th>{t("detailItemName")}</th>
              <th>{t("detailQuantity")}</th>
              <th>{t("detailUnitPrice")}</th>
              <th>{t("taxRate")}</th>
              <th>{t("detailAmount")}</th>
            </tr>
          </thead>
          <tbody>
            {item.detailRows.map((row, index) => (
              <tr key={index}>
                <td>{value(row.itemName)}</td>
                <td>{value(row.quantity)}</td>
                <td>{value(row.unitPrice)}</td>
                <td>{value(row.taxRate)}</td>
                <td>{value(row.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <div className="invoice-print-sheet-totals">
        {fields.subtotal ? (
          <div>
            <span>{t("subtotal")}</span>
            <strong>{fields.subtotal}</strong>
          </div>
        ) : null}
        {fields.tax ? (
          <div>
            <span>{t("tax")}</span>
            <strong>{fields.tax}</strong>
          </div>
        ) : null}
        <div className="total">
          <span>{t("total")}</span>
          <strong>{value(amount)}</strong>
        </div>
      </div>

      {fields.notes || fields.itemName ? (
        <section className="invoice-print-sheet-notes">
          <h2>{t("notes")}</h2>
          <p>{[fields.itemName, fields.notes].filter(Boolean).join("\n")}</p>
        </section>
      ) : null}

      <footer className="invoice-print-sheet-foot">
        <span>
          {t("printOperator")}: {operator || t("operatorUnset")}
        </span>
      </footer>
    </article>
  );
}

export default memo(InvoicePrintSheet);
