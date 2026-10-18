import test from "node:test";
import assert from "node:assert/strict";
import { fieldMatch, levenshtein, textSimilarity } from "./ocr-metrics.mjs";

test("itemName: exact isolated item is a hit", () => {
  assert.equal(fieldMatch("itemName", "週刊少年ジャンプ", "週刊少年ジャンプ"), "hit");
});

test("itemName: item found inside a longer receipt body is close", () => {
  assert.equal(
    fieldMatch("itemName", "週刊少年ジャンプ", "週刊少年ジャンプ 450 小計 450"),
    "close"
  );
});

test("itemName: unrelated text is a miss", () => {
  assert.equal(fieldMatch("itemName", "週刊少年ジャンプ", "牛乳 200"), "miss");
});

test("itemName: single-character labels do not match by containment", () => {
  assert.equal(fieldMatch("itemName", "3", "123"), "miss");
});

test("itemName: empty extraction against a label is a miss", () => {
  assert.equal(fieldMatch("itemName", "週刊少年ジャンプ", ""), "miss");
});

test("itemName: unlabelled extraction is counted as extra, not a miss", () => {
  assert.equal(fieldMatch("itemName", "", "何かの品名"), "extra");
});

test("amounts still use the 1-unit / 1% close bucket", () => {
  assert.equal(fieldMatch("total", "3104", "3105"), "close");
  assert.equal(fieldMatch("total", "3104", "3200"), "miss");
});

test("levenshtein counts single-code-unit edits", () => {
  assert.equal(levenshtein("ハーフセットZ", "ハーフセットス"), 1);
  assert.equal(levenshtein("", "abc"), 3);
  assert.equal(levenshtein("abc", "abc"), 0);
});

test("textSimilarity normalizes both sides and stays within 0..1", () => {
  assert.equal(textSimilarity("週刊少年ジャンプ", "週刊少年ジャンプ "), 1);
  assert.equal(textSimilarity("クイックル 洗面ボウルクリーナー", "ウイックルー洗面ボウルクリーナー") > 0.8, true);
  assert.equal(textSimilarity("ホクトぶなしめじ", "牛乳"), 0);
  assert.equal(textSimilarity("", ""), 1);
});
