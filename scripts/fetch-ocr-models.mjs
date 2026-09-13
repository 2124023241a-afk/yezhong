import { mkdirSync, existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Downloads the PP-OCRv5 mobile ONNX models (detection + recognition) used by
// src/lib/ocrPaddle.ts. Model files are large and are NOT committed to git;
// run this once before dev/build/deploy.
//
// Source: hf-mirror.com (HuggingFace mirror; the primary host may be blocked).
// License: Apache-2.0 (PaddlePaddle PP-OCRv5).

const ROOT = resolve(import.meta.dirname, "..");
const DEST = join(ROOT, "public", "ocr", "paddle-mobile");
const MIRROR = process.env.OCR_MODEL_MIRROR || "https://hf-mirror.com";
const DICT_SRC = "https://hf-mirror.com/monkt/paddleocr-onnx/resolve/main/languages/chinese/dict.txt";

const FILES = [
  {
    url: `${MIRROR}/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/main/inference.onnx`,
    out: "det.onnx",
  },
  {
    url: `${MIRROR}/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/resolve/main/inference.onnx`,
    out: "rec.onnx",
  },
  { url: DICT_SRC, out: "dict.txt" },
];

async function download(url, out) {
  const target = join(DEST, out);
  if (existsSync(target)) {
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

async function main() {
  mkdirSync(DEST, { recursive: true });
  for (const f of FILES) await download(f.url, f.out);
  console.log(`PaddleOCR models ready in ${DEST}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
