import type { FieldPosition, InvoiceFieldKey } from "./types";

export interface SourceMapAudit {
  total: number;
  covered: number;
  percentage: number;
  missing: InvoiceFieldKey[];
  invalid: InvoiceFieldKey[];
}

export function sourcePageNumber(page?: number): number {
  return Number.isInteger(page) && (page as number) >= 1 ? (page as number) : 1;
}

export function auditSourceMap(
  sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>>,
  requiredFields: InvoiceFieldKey[],
  fieldValues?: Partial<Record<InvoiceFieldKey, string>>
): SourceMapAudit {
  const missing: InvoiceFieldKey[] = [];
  const invalid: InvoiceFieldKey[] = [];
  const relevantFields = fieldValues
    ? requiredFields.filter((field) => String(fieldValues[field] ?? "").trim() !== "")
    : requiredFields;
  for (const field of relevantFields) {
    const position = sourcePositions[field];
    if (!position) {
      missing.push(field);
      continue;
    }
    if (
      position.x < 0 ||
      position.y < 0 ||
      position.w <= 0 ||
      position.h <= 0 ||
      (position.page !== undefined && sourcePageNumber(position.page) !== position.page) ||
      position.x + position.w > 1.0001 ||
      position.y + position.h > 1.0001
    ) {
      invalid.push(field);
    }
  }
  const total = relevantFields.length;
  const covered = total - missing.length - invalid.length;
  return {
    total,
    covered,
    percentage: total ? Math.round((covered / total) * 100) : 0,
    missing,
    invalid,
  };
}

export function findFieldAtPosition(
  sourcePositions: Partial<Record<InvoiceFieldKey, FieldPosition>>,
  x: number,
  y: number,
  page = 1
): InvoiceFieldKey | null {
  let match: { field: InvoiceFieldKey; area: number } | null = null;
  const targetPage = sourcePageNumber(page);
  for (const [field, position] of Object.entries(sourcePositions) as [InvoiceFieldKey, FieldPosition][]) {
    if (sourcePageNumber(position.page) !== targetPage) continue;
    if (
      x < position.x ||
      x > position.x + position.w ||
      y < position.y ||
      y > position.y + position.h
    ) {
      continue;
    }
    const area = position.w * position.h;
    if (!match || area < match.area) {
      match = { field, area };
    }
  }
  return match?.field || null;
}
