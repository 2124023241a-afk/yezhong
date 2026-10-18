import test from "node:test";
import assert from "node:assert/strict";
import { ctcDecode, isProbabilityOutput } from "../src/lib/ocrCtc.ts";

const dict = ["a", "b", "c"];

// 各行 = [blank, a, b, c]
const row = (...values) => values;

test("ctcDecode reads softmax probabilities as-is", () => {
  const data = new Float32Array([
    ...row(0.1, 0.7, 0.1, 0.1),
    ...row(0.6, 0.2, 0.1, 0.1),
    ...row(0.1, 0.2, 0.6, 0.1),
    ...row(0.1, 0.1, 0.2, 0.6),
  ]);

  const { text, score } = ctcDecode(data, 4, 4, dict);

  assert.equal(text, "abc");
  assert.ok(Math.abs(score - (0.7 + 0.6 + 0.6) / 3) < 1e-6, `score=${score}`);
});

test("ctcDecode collapses repeated classes like CTC", () => {
  const data = new Float32Array([
    ...row(0.1, 0.8, 0.05, 0.05),
    ...row(0.1, 0.7, 0.2, 0.0),
    ...row(0.2, 0.2, 0.6, 0.0),
  ]);

  const { text, score } = ctcDecode(data, 3, 4, dict);

  assert.equal(text, "ab");
  assert.ok(score > 0.6 && score <= 1);
});

test("ctcDecode applies softmax once when the output is raw logits", () => {
  const data = new Float32Array([
    ...row(0, 5, 0, 0),
    ...row(0, 0, 6, 0),
  ]);

  const { text, score } = ctcDecode(data, 2, 4, dict);

  assert.equal(text, "ab");
  // softmax([0,5,0,0]) = 1 / (1 + 3e^-5) ≈ 0.993
  assert.ok(score > 0.95 && score <= 1, `score=${score}`);
});

test("ctcDecode does not overflow on large logits", () => {
  const data = new Float32Array([
    ...row(0, 900, 0, 0),
    ...row(0, 0, 0, 900),
  ]);

  const { text, score } = ctcDecode(data, 2, 4, dict);

  assert.equal(text, "ac");
  assert.ok(Number.isFinite(score));
  // The previous exp(v)/sum implementation produced Infinity/Infinity = 0.
  assert.ok(score > 0.99, `score=${score}`);
});

test("ctcDecode returns an empty result when only blanks are emitted", () => {
  const data = new Float32Array([...row(0.9, 0.05, 0.03, 0.02)]);
  const { text, score } = ctcDecode(data, 1, 4, dict);

  assert.equal(text, "");
  assert.equal(score, 0);
});

test("isProbabilityOutput distinguishes probabilities from logits", () => {
  assert.equal(isProbabilityOutput(new Float32Array([0.2, 0.9, 0.1])), true);
  assert.equal(isProbabilityOutput(new Float32Array([-3, 2.5, 0.1])), false);
});
