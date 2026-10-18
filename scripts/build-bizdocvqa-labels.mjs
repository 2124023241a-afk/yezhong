import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Converts the BizDocVQA metadata.jsonl annotations into an OCR accuracy
// labels.json for the downloaded real receipt images.
// Dataset: icoxfog417/biz-doc-vqa (CC BY-SA 4.0), 116 real Japanese receipts.

const DIR = resolve(import.meta.dirname, "..", process.env.BIZDOC_DIR || "samples/ocr/real-doc");
const META = join(DIR, "metadata.jsonl");

const FIELDS = [
  { key: "registrationNumber", re: /登録番号/ },
  { key: "issueDate", re: /日付/ },
  { key: "taxable8Amount", re: /合計金額\s*[（(]?\s*8\s*%\s*対象/ },
  { key: "taxable10Amount", re: /合計金額\s*[（(]?\s*10\s*%\s*対象/ },
  { key: "total", re: /(?:最終合計|ご請求金額|合計金額(?!\s*[（(]?\s*(?:8|10)\s*%\s*対象))/ },
  { key: "invoiceNumber", re: /伝票番号|レシート\s*No|請求書番号/ },
  { key: "issuer", re: /店舗名|店名|発行元|販売者/ },
  { key: "paymentMethod", re: /支払方法|支払手段/ },
  { key: "itemName", re: /購入品目/, pick: firstItem },
];

// 購入品目 answers are a purchase list joined by " | " (top item first).
// The extractor returns a single itemName, so keep the topmost item only.
function firstItem(answer) {
  return answer.split(/\s*[|｜]\s*/)[0].trim();
}

export function buildLabels(rows, images) {
  const labels = {};
  for (const row of rows) {
    if (!images.has(row.file_name)) continue;
    const answer = String((row.answers || [])[0] ?? "").trim();
    if (!answer || answer === "-") continue;
    const field = FIELDS.find((f) => f.re.test(row.question));
    if (!field) continue;
    const value = field.pick ? field.pick(answer) : answer;
    if (!value) continue;
    labels[row.file_name] = labels[row.file_name] || { docType: "receipt" };
    if (!labels[row.file_name][field.key]) labels[row.file_name][field.key] = value;
  }
  return labels;
}

function main() {
  if (!existsSync(META)) {
    console.error(`metadata not found: ${META}`);
    process.exit(1);
  }
  const rows = readFileSync(META, "utf8").trim().split(/\r?\n/).map((l) => JSON.parse(l));
  const images = new Set(readdirSync(DIR).filter((f) => /\.(jpe?g|png)$/i.test(f)));
  const labels = buildLabels(rows, images);
  const out = join(DIR, "labels.json");
  writeFileSync(out, JSON.stringify(labels, null, 2), "utf8");
  const withLabels = Object.keys(labels).length;
  console.log(`images on disk: ${images.size}`);
  console.log(`images with labels: ${withLabels}`);
  console.log(`labels written to ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main();
