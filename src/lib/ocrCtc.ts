// PaddleOCR 認識ヘッドの CTC 復号。
//
// エクスポートされた ONNX によって、出力は「softmax 済み確率」か
// 「生ロジット」のどちらかになる。PP-OCRv6 small rec はグラフ内に Softmax を
// 含むため確率が返る。以前は常にロジットとして softmax を掛けていたため、
// 確率（最大 1 前後）をさらに softmax して全行の信頼度が 0 になっていた。
// ここでは値域から自動判別し、信頼度を「採用した文字の平均確率」として返す。

export interface CtcDecodeResult {
  text: string;
  score: number;
}

/**
 * ONNX 出力が softmax 済みの確率かを値域で判定する。
 * 確率なら最大値は 1 以下、ロジットなら 1 を超える値が現れる。
 */
export function isProbabilityOutput(values: ArrayLike<number>): boolean {
  let max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] > max) max = values[i];
  }
  return Number.isFinite(max) && max <= 1 + 1e-6;
}

/** CTC の greedy 復号。信頼度は採用した各文字の確率の平均（0〜1）。 */
export function ctcDecode(
  values: Float32Array,
  T: number,
  C: number,
  dict: string[]
): CtcDecodeResult {
  const probabilities = isProbabilityOutput(values);
  let prev = -1;
  let text = "";
  let scoreSum = 0;
  let scoreCount = 0;
  for (let t = 0; t < T; t++) {
    const base = t * C;
    let best = 0;
    let bestV = -Infinity;
    for (let c = 0; c < C; c++) {
      const v = values[base + c];
      if (v > bestV) {
        bestV = v;
        best = c;
      }
    }
    if (best !== 0 && best !== prev) {
      text += dict[best - 1] || "";
      scoreSum += probabilities ? bestV : rowSoftmaxMax(values, base, C, bestV);
      scoreCount++;
    }
    prev = best;
  }
  return { text, score: scoreCount ? scoreSum / scoreCount : 0 };
}

// 最大値で正規化してから合計するので、ロジットが大きな値でも桁溢れしない。
function rowSoftmaxMax(values: Float32Array, base: number, C: number, maxV: number): number {
  let sum = 0;
  for (let c = 0; c < C; c++) sum += Math.exp(values[base + c] - maxV);
  return 1 / sum;
}
