// 帳票フィールドの検証層。「速くて正確、かつ間違えない」ための防錯機構。
// OCRの誤読を前提に、形式・算術・信頼度で矛盾を検出し、自動確定を防ぐ。
import type { InvoiceDetailRow, InvoiceFields } from "./types";

export type ValidationLevel = "error" | "warn";

export interface ValidationIssue {
  field: string;
  level: ValidationLevel;
  message: string;
  code?: string;
}

export interface ValidationReport {
  issues: ValidationIssue[];
  errors: number;
  warns: number;
  ok: boolean;
}

const CONF_MIN = 70;
const KEY_FIELDS: { key: keyof InvoiceFields; label: string }[] = [
  { key: "issuer", label: "取引先" },
  { key: "issueDate", label: "発行日" },
  { key: "total", label: "合計金額" },
];

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = parseInt(String(v).replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : null;
}

function dateParts(s: string): { y: number; m: number; d: number } | null {
  const m = String(s).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!m) return null;
  return { y: +m[1], m: +m[2], d: +m[3] };
}

function validDate(s: string): boolean {
  const p = dateParts(s);
  if (!p) return false;
  return p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= 31 && p.y >= 2000 && p.y <= 2100;
}

// 信頼度は 0-1 と 0-100 の両方の保存形式が存在するため、百分率に正規化する。
function confidencePercent(score: number): number {
  return score > 0 && score <= 1 ? score * 100 : score;
}

// 金額の誤読らしさ: 桁落ち、余分な先頭ゼロ、区切り文字だけの値など。
function suspiciousAmount(raw: unknown): boolean {
  if (raw === null || raw === undefined) return false;
  const s = String(raw).trim();
  if (!s) return false;
  if (/^[.,]+/.test(s)) return true;
  if (/^0\d{2,}$/.test(s.replace(/[^\d]/g, ""))) return true;
  return false;
}

// OCR 誤読を含む帳票を「そのまま確定させない」ための検証。
export function validateInvoice(
  fields: InvoiceFields,
  confidence: Partial<Record<keyof InvoiceFields, number>> = {},
  detailRows?: InvoiceDetailRow[]
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const add = (field: string, level: ValidationLevel, message: string, code?: string) =>
    issues.push({ field, level, message, code });

  // 1) 必須項目の存在
  for (const { key, label } of KEY_FIELDS) {
    const value = fields[key];
    if (!value) add(String(key), "error", `${label}を読み取れませんでした。手入力を確認してください。`);
  }

  // 2) 登録番号（適格請求書発行事業者）の形式
  const reg = fields.registrationNumber;
  if (reg && !/^T\d{13}$/.test(String(reg).replace(/\s/g, ""))) {
    add("registrationNumber", "error", "登録番号の形式が不正です（T+13桁）。誤読の可能性があります。");
  }

  // 3) 日付の妥当性と前後関係
  for (const key of ["issueDate", "dueDate"] as const) {
    const value = fields[key];
    if (value && !validDate(String(value))) {
      add(key, "error", "日付として解釈できません。誤読の可能性があります。");
    }
  }
  if (validDate(String(fields.issueDate || "")) && validDate(String(fields.dueDate || ""))) {
    const a = dateParts(String(fields.issueDate))!;
    const b = dateParts(String(fields.dueDate))!;
    const ta = a.y * 10000 + a.m * 100 + a.d;
    const tb = b.y * 10000 + b.m * 100 + b.d;
    if (tb < ta) add("dueDate", "warn", "支払期限が発行日より前になっています。");
  }

  // 4) 算術整合: 合計 = 小計 + 消費税
  const subtotal = num(fields.subtotal);
  const tax = num(fields.tax);
  const total = num(fields.total);
  if (subtotal !== null && tax !== null && total !== null) {
    const expected = subtotal + tax;
    const diff = Math.abs(expected - total);
    if (diff > 2) {
      add("total", "error", `合計が一致しません（小計+税=${expected.toLocaleString()} / 合計=${total.toLocaleString()}）。誤読の可能性があります。`);
    }
  }

  // 5) 金額の不自然さ: 桁落ちや余分なゼロは自動確定させない
  for (const key of ["subtotal", "tax", "total"] as const) {
    if (suspiciousAmount(fields[key])) {
      add(key, "warn", "金額の桁が不自然です。桁落ちや余分な数字がないか確認してください。");
    }
  }
  if (subtotal !== null && tax !== null && total !== null) {
    const amounts = [subtotal, tax, total];
    if (amounts.some((v) => v > 0) && amounts.some((v) => v === 0)) {
      const zeroField = subtotal === 0 ? "subtotal" : tax === 0 ? "tax" : "total";
      add(zeroField, "warn", "他の金額が入力されているのに0円になっています。読み取り漏れの可能性があります。");
    }
  }

  // 6) 消費税率の妥当性（8% / 10%）
  if (subtotal !== null && subtotal > 0 && tax !== null && tax > 0) {
    const rate = tax / subtotal;
    if (rate < 0.04 || rate > 0.15) {
      add("tax", "warn", "消費税率が想定外です（8%または10%を確認してください）。");
    }
  }

  // 7) 明細合計と小計の整合
  if (detailRows && detailRows.length && subtotal !== null) {
    const sum = detailRows.reduce((acc, row) => acc + (num(row.amount) || 0), 0);
    if (sum > 0 && Math.abs(sum - subtotal) > 2) {
      add("subtotal", "warn", `明細合計（${sum.toLocaleString()}）と小計が一致しません。`);
    }
  }

  // 8) 信頼度ゲート: 低信頼の確定済みフィールドは必ず確認させる
  for (const [key, score] of Object.entries(confidence)) {
    const value = fields[key as keyof InvoiceFields];
    const percent = typeof score === "number" ? confidencePercent(score) : null;
    if (value && percent !== null && percent > 0 && percent < CONF_MIN) {
      add(key, "warn", `認識信頼度が低い項目です（${Math.round(percent)}%）。確認してください。`, "low-confidence");
    }
  }

  const errors = issues.filter((i) => i.level === "error").length;
  const warns = issues.filter((i) => i.level === "warn").length;
  return { issues, errors, warns, ok: errors === 0 };
}

export interface ConfirmGate {
  blocked: boolean;
  needsAcknowledgement: boolean;
  errors: number;
  warns: number;
}

// 確定操作のゲート: エラーが残る帳票は確定させず、要確認だけなら明示同意を求める。
export function confirmGate(
  fields: InvoiceFields,
  confidence: Partial<Record<keyof InvoiceFields, number>> = {}
): ConfirmGate {
  const report = validateInvoice(fields, confidence);
  return {
    blocked: report.errors > 0,
    needsAcknowledgement: report.errors === 0 && report.warns > 0,
    errors: report.errors,
    warns: report.warns,
  };
}
