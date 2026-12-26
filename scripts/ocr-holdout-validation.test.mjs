import assert from "node:assert/strict";
import test from "node:test";
import {
  assignHoldoutSplit,
  buildProductDictionary,
  chooseConditionalPreprocessRule,
  matchProductDictionary,
  normalizeProductName,
  productSimilarity,
} from "./ocr-holdout-validation.mjs";

test("holdout split is deterministic and keeps a full partition", () => {
  const files = Array.from({ length: 20 }, (_, index) => `doc-${index}.jpg`);
  const first = assignHoldoutSplit(files, 0.7, "test-seed");
  const second = assignHoldoutSplit([...files].reverse(), 0.7, "test-seed");
  assert.deepEqual(first.train, second.train);
  assert.deepEqual(first.holdout, second.holdout);
  assert.equal(first.train.length + first.holdout.length, files.length);
  assert.equal(new Set([...first.train, ...first.holdout]).size, files.length);
  assert.ok(Math.abs(first.train.length - 14) <= 4, `train split drifted: ${first.train.length}`);
});

test("byte-identical duplicates never straddle the holdout boundary", () => {
  // Three photos share one image; a name-only split would separate them.
  const files = ["a-1.jpg", "a-2.jpg", "a-3.jpg", "b.jpg", "c.jpg", "d.jpg"];
  const identity = (file) => file.slice(0, 1);
  const split = assignHoldoutSplit(files, 0.7, "dup-seed", identity);
  assert.equal(split.identityGroups, 4);
  assert.equal(split.train.length + split.holdout.length, files.length);
  const side = new Map();
  for (const file of split.train) side.set(identity(file), "train");
  for (const file of split.holdout) side.set(identity(file), "holdout");
  const aFiles = files.filter((file) => identity(file) === "a");
  const aInTrain = aFiles.filter((file) => side.get(file) === "train").length;
  assert.equal(aFiles.length, 3);
  assert.ok(aInTrain === 0 || aInTrain === aFiles.length, `a-group straddled: ${aInTrain}/3 in train`);
  for (const file of aFiles) assert.equal(side.get(file), side.get(aFiles[0]));
});

test("product normalization is intentionally lightweight", () => {
  assert.equal(normalizeProductName(" クイックル・洗面ボウル  "), "クイックル洗面ボウル");
  assert.equal(normalizeProductName("TRZ-200 L サイズ"), "TRZ-200Lサイズ");
  assert.equal(normalizeProductName("らーめん"), "らめん");
});

test("product similarity tolerates one OCR substitution", () => {
  assert.equal(productSimilarity("クイックル洗面ボウル", "クイックル洗面ボウル"), 1);
  assert.ok(productSimilarity("クイックル洗面ボウル", "ウイックル洗面ボウル") > 0.8);
  assert.ok(productSimilarity("週刊少年ジャンプ", "ソーダワリ") < 0.3);
});

test("dictionary matching requires threshold and unambiguous margin", () => {
  const entries = buildProductDictionary(
    {
      "a.jpg": { itemName: "週刊少年ジャンプ" },
      "b.jpg": { itemName: "週刊少年サンデー" },
    },
    ["a.jpg", "b.jpg"]
  );
  assert.equal(matchProductDictionary("週刊少年ジャンプ", entries).entry.value, "週刊少年ジャンプ");
  assert.equal(matchProductDictionary("ソーダワリ", entries), null);
  assert.equal(
    matchProductDictionary("週刊少年ジ", entries, { threshold: 0.1, margin: 0.9 }),
    null
  );
});

test("conditional preprocessing rule is selected from training rows only", () => {
  const rows = [
    {
      file: "dark.jpg",
      quality: { dark: true, meanLuminance: 55 },
      baseScore: { correct: 1, judged: 5 },
      preScore: { correct: 4, judged: 5 },
    },
    {
      file: "normal.jpg",
      quality: { dark: false, meanLuminance: 180 },
      baseScore: { correct: 4, judged: 5 },
      preScore: { correct: 1, judged: 5 },
    },
  ];
  const selected = chooseConditionalPreprocessRule(rows);
  assert.equal(selected.rule, "dark");
  const best = selected.candidates.find((candidate) => candidate.id === "dark");
  assert.equal(best.correct, 8);
  assert.equal(best.selected, 1);
});
