import test from "node:test";
import assert from "node:assert/strict";
import { buildLabels } from "./build-bizdocvqa-labels.mjs";

const images = new Set(["receipt.jpg"]);

test("maps taxable-object questions to rate-specific fields instead of total", () => {
  const labels = buildLabels(
    [
      { file_name: "receipt.jpg", question: "合計金額 (8%対象) は?", answers: ["2624"] },
      { file_name: "receipt.jpg", question: "合計金額 (10%対象) は?", answers: ["780"] },
    ],
    images
  );

  assert.deepEqual(labels["receipt.jpg"], {
    docType: "receipt",
    taxable8Amount: "2624",
    taxable10Amount: "780",
  });
  assert.equal("total" in labels["receipt.jpg"], false);
});

test("keeps a generic final-total question separate from taxable-object amounts", () => {
  const labels = buildLabels(
    [
      { file_name: "receipt.jpg", question: "合計金額 (10%対象) は?", answers: ["1000"] },
      { file_name: "receipt.jpg", question: "ご請求金額は?", answers: ["1100"] },
    ],
    images
  );

  assert.deepEqual(labels["receipt.jpg"], {
    docType: "receipt",
    taxable10Amount: "1000",
    total: "1100",
  });
});

test("ignores rows for images that are not present locally", () => {
  const labels = buildLabels(
    [{ file_name: "missing.jpg", question: "合計金額 (8%対象) は?", answers: ["100"] }],
    images
  );

  assert.deepEqual(labels, {});
});

test("maps the topmost 購入品目 item to itemName", () => {
  const labels = buildLabels(
    [
      {
        file_name: "receipt.jpg",
        question: "購入品目 (上から最大10) は?",
        answers: ["有料 レジ袋 3円 | パスコ 超熟山型6枚 | 茜美人"],
      },
    ],
    images
  );

  assert.deepEqual(labels["receipt.jpg"], {
    docType: "receipt",
    itemName: "有料 レジ袋 3円",
  });
});

test("keeps a single-item 購入品目 answer intact", () => {
  const labels = buildLabels(
    [{ file_name: "receipt.jpg", question: "購入品目 (上から最大10) は?", answers: ["週刊少年ジャンプ"] }],
    images
  );

  assert.equal(labels["receipt.jpg"].itemName, "週刊少年ジャンプ");
});
