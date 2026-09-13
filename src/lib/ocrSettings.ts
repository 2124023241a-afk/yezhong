// OCR エンジン設定（端内）。高精度 PaddleOCR / 高速 Tesseract を切替。
export type OcrEngine = "fast" | "accurate";

const ENGINE_KEY = "gyoshuai.ocrEngine.v1";
const READY_KEY = "gyoshuai.paddleModelReady.v1";

export function getOcrEngine(): OcrEngine {
  try {
    return localStorage.getItem(ENGINE_KEY) === "accurate" ? "accurate" : "fast";
  } catch {
    return "fast";
  }
}

export function setOcrEngine(engine: OcrEngine): void {
  try {
    localStorage.setItem(ENGINE_KEY, engine);
  } catch {
    /* ignore */
  }
}

export function isPaddleModelReady(): boolean {
  try {
    return localStorage.getItem(READY_KEY) === "1";
  } catch {
    return false;
  }
}

export function markPaddleModelReady(): void {
  try {
    localStorage.setItem(READY_KEY, "1");
  } catch {
    /* ignore */
  }
}

// 高精度エンジンは画像のみ対応（PDF は高速エンジンを使用）。
export function shouldUseAccurateOcr(isPdf: boolean): boolean {
  return getOcrEngine() === "accurate" && !isPdf;
}
