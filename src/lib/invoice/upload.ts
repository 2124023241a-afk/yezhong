const INVOICE_FILE_PATTERN = /\.(pdf|jpe?g|png|webp|bmp)$/i;

export const INVOICE_BATCH_LIMIT = 50;
export const INVOICE_BATCH_LIMIT_PRO = 200;

export interface InvoiceFileCandidate {
  name: string;
  type: string;
  size: number;
}

export function isInvoiceFileSupported(file: InvoiceFileCandidate): boolean {
  return (
    INVOICE_FILE_PATTERN.test(file.name) ||
    file.type.startsWith("image/") ||
    file.type === "application/pdf"
  );
}

export function isInvoiceFileWithinLimit(file: Pick<InvoiceFileCandidate, "size">, maxBytes: number): boolean {
  return file.size > 0 && file.size <= maxBytes;
}

export function invoiceBatchSizeLimit(unlimited: boolean): number {
  return unlimited ? INVOICE_BATCH_LIMIT_PRO : INVOICE_BATCH_LIMIT;
}
