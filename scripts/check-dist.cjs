const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const SITE_URL = (process.env.VITE_SITE_URL || "").replace(/\/+$/, "");

const FORBIDDEN = [
  /example\.com/i,
  /prod_{2,}x/i,
  /support@example\.[a-z]{2,}/i,
  /formattoolkit\.app/i,
  /FormatToolkit/i,
  /%SITE_URL%/,
  /%SUPPORT_EMAIL%/,
];

const REQUIRED = [
  "index.html",
  "manifest.json",
  "sw.js",
  "robots.txt",
  "sitemap.xml",
  ".well-known/security.txt",
  "ocr/worker.min.js",
  "ocr/lang/eng.traineddata.gz",
  "ocr/lang/chi_sim.traineddata.gz",
  "ocr/lang/jpn.traineddata.gz",
  "ocr/lang/jpn_vert.traineddata.gz",
  "seo/bookkeeping-invoice-ocr.html",
  "seo/convert-pdf-to-word-without-uploading.html",
  "seo/document-diff-online.html",
  "seo/electronic-bookkeeping-csv.html",
  "seo/excel-csv-convert-free.html",
  "seo/free-image-compressor-online.html",
  "seo/free-ocr.html",
  "seo/image-convert-free-online.html",
  "seo/image-to-pdf-free-online.html",
  "seo/invoice-creator-free.html",
  "seo/invoice-ocr-excel-free.html",
  "seo/invoice-ocr-free.html",
  "seo/invoice-registration-lookup.html",
  "seo/kintone-csv-import.html",
  "seo/merge-pdf-files-without-uploading.html",
  "seo/money-forward-csv-import.html",
  "seo/monthly-close-ledger.html",
  "seo/ocr-scanned-pdf-to-text.html",
  "seo/pdf-encrypt-free-online.html",
  "seo/pdf-split-free-online.html",
  "seo/pdf-table-extract-excel.html",
  "seo/pdf-to-images-without-uploading.html",
  "seo/pdf-watermark-free-online.html",
  "seo/receipt-ocr-free.html",
  "seo/receipt-scan-freee-csv.html",
  "seo/tax-accountant-ebookkeeping.html",
  "seo/web-image-extractor.html",
  "seo/word-html-convert-free.html",
  "seo/word-to-pdf-without-uploading.html",
];

function collectFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) out.push(...collectFiles(full));
    else out.push(full);
  }
  return out;
}

function isText(file) {
  return /\.(html|js|mjs|css|json|txt|xml|svg|webmanifest)$/i.test(file);
}

const errors = [];

for (const rel of REQUIRED) {
  if (!fs.existsSync(path.join(DIST, rel))) {
    errors.push(`missing required file: ${rel}`);
  }
}

for (const file of collectFiles(DIST)) {
  if (!isText(file)) continue;
  const rel = path.relative(DIST, file).split(path.sep).join("/");
  const content = fs.readFileSync(file, "utf8");
  for (const pattern of FORBIDDEN) {
    if (pattern.test(content)) {
      errors.push(`placeholder found in dist/${rel}: ${pattern}`);
    }
  }
}

if (SITE_URL) {
  const indexHtml = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
  const sitemap = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8");
  if (!indexHtml.includes(SITE_URL)) {
    errors.push("VITE_SITE_URL was not injected into dist/index.html");
  }
  if (!sitemap.includes(SITE_URL)) {
    errors.push("VITE_SITE_URL was not injected into dist/sitemap.xml");
  }
}

// Every asset referenced by index.html (hashed JS/CSS entrypoints) must exist.
// A stale index.html pointing at a deleted chunk is the #1 cause of
// "Failed to fetch dynamically imported module" in production.
const indexHtml = fs.readFileSync(path.join(DIST, "index.html"), "utf8");
const referenced = new Set(
  [...indexHtml.matchAll(/src="\.\/(assets\/[^"?]+\.js)"/g)].map((m) => m[1])
    .concat([...indexHtml.matchAll(/href="\.\/(assets\/[^"?]+\.css)"/g)].map((m) => m[1]))
    .concat([...indexHtml.matchAll(/href="\.\/(assets\/[^"?]+\.json)"/g)].map((m) => m[1]))
);
for (const rel of referenced) {
  if (!fs.existsSync(path.join(DIST, rel))) {
    errors.push(`index.html references missing asset: ${rel}`);
  }
}

// Every hashed chunk imported by the entry bundle must exist. This catches
// lazy-loaded modules (InvoiceCreator, tools, workspaces) whose chunks can be
// pruned or renamed without a visible index.html change.
const entryRefs = new Set();
for (const js of [...indexHtml.matchAll(/src="\.\/(assets\/[^"?]+\.js)"/g)].map((m) => m[1])) {
  const file = path.join(DIST, js);
  if (!fs.existsSync(file)) continue;
  const content = fs.readFileSync(file, "utf8");
  for (const match of content.matchAll(/["']\.\/assets\/([A-Za-z0-9._-]+\.(?:js|mjs))["']/g)) {
    entryRefs.add(`assets/${match[1]}`);
  }
}
for (const rel of entryRefs) {
  if (!fs.existsSync(path.join(DIST, rel))) {
    errors.push(`entry bundle imports missing chunk: ${rel}`);
  }
}

if (errors.length) {
  console.error("[check-dist] FAIL:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log("[check-dist] production files and placeholders OK");
