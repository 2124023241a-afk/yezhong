import test from "node:test";
import assert from "node:assert/strict";
import {
  isLowConfidenceOcr,
  mergePaddlePageResults,
  toOcrLines,
} from "../src/lib/ocrPages.ts";

const line = (text, x, y, w, h, score = 0.9) => ({
  text,
  score,
  bbox: { x, y, w, h },
});

test("toOcrLines converts Paddle lines to invoice OCR lines", () => {
  const [result] = toOcrLines([line("合計 1,200", 10, 20, 120, 24, 0.93)], 2, 2000, 1000);

  assert.equal(result.text, "合計 1,200");
  assert.equal(result.confidence, 93);
  assert.deepEqual(result.bbox, { x0: 10, y0: 20, x1: 130, y1: 44 });
  assert.equal(result.page, 2);
  assert.equal(result.pageWidth, 2000);
  assert.equal(result.pageHeight, 1000);
  assert.deepEqual(result.words, [{ text: "合計 1,200", confidence: 93, bbox: result.bbox }]);
});

test("mergePaddlePageResults preserves page order and first-page dimensions", () => {
  const merged = mergePaddlePageResults([
    {
      page: 1,
      width: 1240,
      height: 1754,
      text: "請求書",
      lines: [line("請求書", 100, 80, 80, 30)],
    },
    {
      page: 2,
      width: 1240,
      height: 1754,
      text: "明細",
      lines: [line("明細", 120, 100, 60, 28)],
    },
  ]);

  assert.equal(merged.text, "請求書\n明細");
  assert.deepEqual(merged.lines.map((entry) => entry.page), [1, 2]);
  assert.deepEqual(merged.lines.map((entry) => entry.text), ["請求書", "明細"]);
  assert.deepEqual(merged.lines.map((entry) => entry.pageWidth), [1240, 1240]);
  assert.deepEqual(merged.lines.map((entry) => entry.pageHeight), [1754, 1754]);
  assert.equal(merged.pageWidth, 1240);
  assert.equal(merged.pageHeight, 1754);
});

test("mergePaddlePageResults handles an empty page list", () => {
  assert.deepEqual(mergePaddlePageResults([]), {
    text: "",
    lines: [],
    pageWidth: 0,
    pageHeight: 0,
  });
});

test("isLowConfidenceOcr ignores short documents and zero-confidence sentinels", () => {
  assert.equal(isLowConfidenceOcr([{ confidence: 10 }, { confidence: 20 }]), false);
  assert.equal(
    isLowConfidenceOcr([{ confidence: 0 }, { confidence: 10 }, { confidence: 20 }]),
    false
  );
  assert.equal(
    isLowConfidenceOcr([{ confidence: 0 }, { confidence: 20 }, { confidence: 60 }, { confidence: 79 }]),
    true
  );
});

test("isLowConfidenceOcr flags means below 80 and accepts means of 80 or more", () => {
  assert.equal(
    isLowConfidenceOcr([{ confidence: 70 }, { confidence: 80 }, { confidence: 89 }]),
    true
  );
  assert.equal(
    isLowConfidenceOcr([{ confidence: 80 }, { confidence: 80 }, { confidence: 80 }]),
    false
  );
});
