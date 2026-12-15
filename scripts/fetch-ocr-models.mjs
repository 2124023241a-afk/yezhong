import { mkdirSync, existsSync, writeFileSync, readFileSync, copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ocrAssets from "./ocr-assets.cjs";

// Downloads the PP-OCRv6 small ONNX models (detection + recognition) used by
// src/lib/ocrPaddle.ts. v6 small outperforms v5_server while staying compact,
// and notably improves dot-matrix (thermal receipt) recognition.
// Model files are large and are NOT committed to git.
//
// Source: PaddlePaddle/PP-OCRv6_*_onnx via hf-mirror.com (primary HF may be blocked).
// License: Apache-2.0 (PaddlePaddle).
// Run: node scripts/fetch-ocr-models.mjs

const ROOT = resolve(import.meta.dirname, "..");
const PUBLIC = join(ROOT, "public");
const DEST = join(ROOT, "public", "ocr", "paddle-v6");
const ORT_DEST = join(ROOT, "public", "ocr", "ort");
const MIRROR = process.env.OCR_MODEL_MIRROR || "https://hf-mirror.com";
const CHECK_ONLY = process.argv.includes("--check");

const FILES = [
  { url: `${MIRROR}/PaddlePaddle/PP-OCRv6_small_det_onnx/resolve/main/inference.onnx`, out: "det.onnx" },
  { url: `${MIRROR}/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/main/inference.onnx`, out: "rec.onnx" },
  { url: `${MIRROR}/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/main/inference.yml`, out: "rec_inference.yml" },
];

async function download(url, out) {
  const target = join(DEST, out);
  const required = ocrAssets.PADDLE_REQUIRED.find((item) => item.rel.endsWith(`/${out}`));
  const complete =
    required != null
      ? ocrAssets.isCompleteOcrAsset(PUBLIC, required.rel, required.minBytes)
      : existsSync(target) && readFileSync(target).length > 0;
  if (complete) {
    console.log(`skip (exists): ${out}`);
    return;
  }
  console.log(`downloading ${out} ...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`${out}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(target, buf);
  console.log(`  saved ${out} (${(buf.length / 1024 / 1024).toFixed(1)} MB)`);
}

// Extracts the character dictionary from the rec inference.yml into dict.txt
// (the OCR pipeline expects one character per line).
function extractDict() {
  const ymlPath = join(DEST, "rec_inference.yml");
  const dictPath = join(DEST, "dict.txt");
  if (!existsSync(ymlPath)) return;
  const lines = readFileSync(ymlPath, "utf8").split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === "character_dict:");
  if (start < 0) throw new Error("character_dict not found in inference.yml");
  const chars = [];
  for (let i = start + 1; i < lines.length; i++) {
    const m = lines[i].match(/^\s+-\s+(.*)$/);
    if (!m) continue;
    let v = m[1].trim();
    if (v.startsWith("'") && v.endsWith("'")) v = v.slice(1, -1).replace(/''/g, "'");
    else if (v.startsWith('"') && v.endsWith('"')) {
      try { v = JSON.parse(v); } catch { v = v.slice(1, -1); }
    }
    chars.push(v);
  }
  writeFileSync(dictPath, chars.join("\n"), "utf8");
  console.log(`dict.txt extracted (${chars.length} chars)`);
}

async function main() {
  if (CHECK_ONLY) {
    const errors = ocrAssets.validateOcrAssets(PUBLIC, "public");
    if (errors.length) throw new Error("OCR assets are incomplete:\n- " + errors.join("\n- "));
    console.log("PaddleOCR and ONNX Runtime assets are complete.");
    return;
  }

  // A fetch failure must not break a build that already has complete assets
  // (offline CI, flaky mirrors). Validation below is the source of truth.
  try {
    mkdirSync(DEST, { recursive: true });
    for (const f of FILES) await download(f.url, f.out);
    extractDict();
    console.log(`PaddleOCR v6 models ready in ${DEST}`);

    // Copy the ONNX Runtime Web wasm runtime from node_modules (not committed).
    mkdirSync(ORT_DEST, { recursive: true });
    const ortSrc = join(ROOT, "node_modules", "onnxruntime-web", "dist");
    for (const v of ocrAssets.ORT_VARIANTS) {
      for (const ext of [".mjs", ".wasm"]) {
        const from = join(ortSrc, v + ext);
        if (existsSync(from)) copyFileSync(from, join(ORT_DEST, v + ext));
      }
    }
    console.log(`ONNX Runtime wasm copied to ${ORT_DEST}`);
  } catch (error) {
    console.warn(`[ocr-assets] fetch step failed: ${error.message}`);
  }

  const errors = ocrAssets.validateOcrAssets(PUBLIC, "public");
  if (errors.length) {
    throw new Error("OCR assets are incomplete after download:\n- " + errors.join("\n- "));
  }
  console.log("OCR asset validation passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
