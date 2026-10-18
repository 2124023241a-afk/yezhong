// Shared field normalization / matching for OCR evaluation harnesses.
// Both scripts/ocr-accuracy.mjs (Tesseract) and scripts/ocr-paddle-poc.mjs
// (PaddleOCR) must judge fields the same way, otherwise the two engines are
// not comparable. Exact normalized equality only; amounts allow a 1-unit /
// 1% tolerance bucket ("close").

export const ACCURACY_FIELDS = [
  "docType",
  "issuer",
  "invoiceNumber",
  "issueDate",
  "dueDate",
  "subtotal",
  "tax",
  "total",
  "taxable8Amount",
  "taxable10Amount",
  "registrationNumber",
  "paymentMethod",
  "amount",
  "taxIncluded",
  "itemName",
];

/** Base OCR text normalization: full-width digits, separators, whitespace. */
export const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，,、]/g, "")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, "")
    .trim();

export function normalizeDate(value) {
  const text = normalize(value);
  const era = text.match(/^(令和|平成|昭和|R)(\d{1,2})[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/i);
  if (era) {
    let year = Number(era[2]);
    if (/^(令和|R)$/i.test(era[1])) year += 2018;
    else if (era[1] === "平成") year += 1988;
    else if (era[1] === "昭和") year += 1925;
    return `${year}-${String(Number(era[3])).padStart(2, "0")}-${String(Number(era[4])).padStart(2, "0")}`;
  }
  const match = text.match(/^(\d{2,4})[年/.-](\d{1,2})[月/.-](\d{1,2})日?$/);
  if (!match) return text;
  let year = Number(match[1]);
  if (year < 100) year += 2000;
  return `${year}-${String(Number(match[2])).padStart(2, "0")}-${String(Number(match[3])).padStart(2, "0")}`;
}

export function normalizeAmount(value) {
  const text = normalize(value).replace(/[¥￥$]/g, "");
  if (!text) return "";
  const match = text.match(/^-?\d[\d,]*(?:\.\d+)?$/);
  if (!match) return text;
  const amount = Number(text.replace(/,/g, ""));
  return Number.isFinite(amount) ? String(amount) : text;
}

export function normalizePaymentMethod(value) {
  const text = normalize(value);
  if (/クレジット(?:支払)?/.test(text)) return "クレジット";
  if (/iD(?:支払)?/i.test(text)) return "iD";
  if (/PayPay/i.test(text)) return "PayPay";
  if (/電子マネー/.test(text)) return "電子マネー";
  if (/コード決済/.test(text)) return "コード決済";
  if (/一括払い/.test(text)) return "一括払い";
  if (/現金/.test(text)) return "現金";
  return text;
}

export function normalizeFieldValue(field, value) {
  if (["issueDate", "dueDate"].includes(field)) return normalizeDate(value);
  if (["subtotal", "tax", "total", "taxable8Amount", "taxable10Amount", "amount"].includes(field)) return normalizeAmount(value);
  if (field === "registrationNumber") {
    const compact = normalize(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return compact && !compact.startsWith("T") ? `T${compact}` : compact;
  }
  if (field === "paymentMethod") return normalizePaymentMethod(value);
  if (field === "invoiceNumber") return normalize(value).toUpperCase();
  if (field === "docType") return normalize(value).toLowerCase();
  return normalize(value);
}

/** Returns "hit" | "close" | "miss" | "empty" | "extra". */
export function fieldMatch(field, expected, actual) {
  const e = normalizeFieldValue(field, expected);
  const a = normalizeFieldValue(field, actual);
  if (!e && !a) return "empty";
  if (!e && a) return "extra"; // unlabelled field that was extracted — not a miss
  if (e === a) return "hit";
  if (["subtotal", "tax", "total", "taxable8Amount", "taxable10Amount", "amount"].includes(field)) {
    const en = Number(e.replace(/,/g, "")) || 0;
    const an = Number(a.replace(/,/g, "")) || 0;
    if (en > 0 && an > 0 && (Math.abs(en - an) <= 1 || Math.abs(en - an) / en <= 0.01)) return "close";
  }
  // 購入品目 labels are single items but the OCR may return the whole receipt
  // body. Recognising the item inside the text counts as "close"; only an
  // exact, isolated item name is a "hit".
  if (field === "itemName" && e.length >= 2 && a.includes(e)) return "close";
  return "miss";
}

/** Levenshtein distance over code units (used for similarity reporting only). */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        prev[j] + 1,
        current[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = current;
  }
  return prev[b.length];
}

/**
 * 0〜1 の類似度。判定（hit/close/miss）には使わず、レポートの傾向把握と
 * 「正解に惜しい誤り」の切り分けにだけ使う。
 */
export function textSimilarity(expected, actual) {
  const e = normalize(expected);
  const a = normalize(actual);
  if (!e && !a) return 1;
  if (!e || !a) return 0;
  return 1 - levenshtein(e, a) / Math.max(e.length, a.length);
}
