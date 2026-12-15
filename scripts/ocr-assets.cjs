const fs = require("node:fs");
const path = require("node:path");

const PADDLE_REQUIRED = [
  { rel: "ocr/paddle-v6/det.onnx", minBytes: 5 * 1024 * 1024 },
  { rel: "ocr/paddle-v6/rec.onnx", minBytes: 10 * 1024 * 1024 },
  { rel: "ocr/paddle-v6/dict.txt", minBytes: 10 * 1024 },
];

const ORT_VARIANTS = [
  "ort-wasm-simd-threaded.jsep",
  "ort-wasm-simd-threaded.asyncify",
  "ort-wasm-simd-threaded.jspi",
  "ort-wasm-simd-threaded",
];

const ORT_REQUIRED = ORT_VARIANTS.flatMap((name) => [
  { rel: `ocr/ort/${name}.mjs`, minBytes: 10 * 1024 },
  { rel: `ocr/ort/${name}.wasm`, minBytes: 5 * 1024 * 1024 },
]);

const REQUIRED = [...PADDLE_REQUIRED, ...ORT_REQUIRED];

function validateOcrAssets(rootDir, label) {
  const errors = [];
  for (const { rel, minBytes } of REQUIRED) {
    const file = path.join(rootDir, ...rel.split("/"));
    if (!fs.existsSync(file)) {
      errors.push(`${label}: missing ${rel}`);
      continue;
    }
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size < minBytes) {
      errors.push(
        `${label}: ${rel} is invalid (${stat.size} bytes, expected at least ${minBytes})`
      );
    }
  }
  return errors;
}

function isCompleteOcrAsset(rootDir, rel, minBytes) {
  const file = path.join(rootDir, ...rel.split("/"));
  if (!fs.existsSync(file)) return false;
  const stat = fs.statSync(file);
  return stat.isFile() && stat.size >= minBytes;
}

module.exports = {
  ORT_REQUIRED,
  ORT_VARIANTS,
  PADDLE_REQUIRED,
  REQUIRED,
  isCompleteOcrAsset,
  validateOcrAssets,
};
