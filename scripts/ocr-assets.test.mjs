import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, truncateSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import ocrAssets from "./ocr-assets.cjs";

const { PADDLE_REQUIRED, ORT_VARIANTS, REQUIRED, isCompleteOcrAsset, validateOcrAssets } = ocrAssets;

const created = [];

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), "ocr-assets-"));
  created.push(root);
  return root;
}

// Sparse write: create the file, then extend it to `bytes` without allocating
// the whole buffer (rec.onnx alone is 10 MB in production).
function makeFile(root, rel, bytes) {
  const file = join(root, ...rel.split("/"));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "");
  truncateSync(file, bytes);
}

function fillAll(root, sizeFor) {
  for (const { rel, minBytes } of REQUIRED) {
    makeFile(root, rel, sizeFor(rel, minBytes));
  }
}

after(() => {
  for (const root of created) rmSync(root, { recursive: true, force: true });
});

test("required asset list covers Paddle models and every ORT variant", () => {
  assert.deepEqual(
    PADDLE_REQUIRED.map((item) => item.rel),
    ["ocr/paddle-v6/det.onnx", "ocr/paddle-v6/rec.onnx", "ocr/paddle-v6/dict.txt"]
  );
  assert.equal(ORT_VARIANTS.length, 4);
  for (const variant of ORT_VARIANTS) {
    assert.ok(REQUIRED.some((item) => item.rel === `ocr/ort/${variant}.mjs`));
    assert.ok(REQUIRED.some((item) => item.rel === `ocr/ort/${variant}.wasm`));
  }
  assert.equal(REQUIRED.length, PADDLE_REQUIRED.length + ORT_VARIANTS.length * 2);
});

test("validateOcrAssets reports every missing asset", () => {
  const root = makeRoot();
  const errors = validateOcrAssets(root, "fixture");
  assert.equal(errors.length, REQUIRED.length);
  assert.ok(errors.every((line) => line.startsWith("fixture: missing ")));
});

test("validateOcrAssets rejects undersized files", () => {
  const root = makeRoot();
  fillAll(root, (rel, minBytes) => (rel.endsWith("det.onnx") ? minBytes - 1 : minBytes));
  const errors = validateOcrAssets(root, "fixture");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /det\.onnx is invalid \(\d+ bytes, expected at least \d+\)/);
});

test("validateOcrAssets accepts files at exactly the minimum size", () => {
  const root = makeRoot();
  fillAll(root, (_rel, minBytes) => minBytes);
  assert.deepEqual(validateOcrAssets(root, "fixture"), []);
});

test("isCompleteOcrAsset distinguishes missing, undersized, and complete files", () => {
  const root = makeRoot();
  const { rel, minBytes } = PADDLE_REQUIRED[0];
  assert.equal(isCompleteOcrAsset(root, rel, minBytes), false);
  makeFile(root, rel, minBytes - 1);
  assert.equal(isCompleteOcrAsset(root, rel, minBytes), false);
  makeFile(root, rel, minBytes);
  assert.equal(isCompleteOcrAsset(root, rel, minBytes), true);
});

test("isCompleteOcrAsset rejects directories posing as assets", () => {
  const root = makeRoot();
  const { rel, minBytes } = PADDLE_REQUIRED[2];
  mkdirSync(join(root, ...rel.split("/")), { recursive: true });
  assert.equal(isCompleteOcrAsset(root, rel, minBytes), false);
});
