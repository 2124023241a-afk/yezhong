import type { OcrLineData } from "./invoice/types";
import type { PaddleLine } from "./ocrPaddle";

export interface PaddleOcrPage {
  page: number;
  width: number;
  height: number;
  text: string;
  lines: PaddleLine[];
}

export interface MergedPaddleOcrResult {
  text: string;
  lines: OcrLineData[];
  pageWidth: number;
  pageHeight: number;
}

export function toOcrLines(
  lines: PaddleLine[],
  page: number,
  pageWidth?: number,
  pageHeight?: number
): OcrLineData[] {
  return lines.map((line) => {
    const bbox = {
      x0: line.bbox.x,
      y0: line.bbox.y,
      x1: line.bbox.x + line.bbox.w,
      y1: line.bbox.y + line.bbox.h,
    };
    const confidence = Math.round((line.score || 0) * 100);
    return {
      text: line.text,
      confidence,
      bbox,
      page,
      pageWidth,
      pageHeight,
      words: [{ text: line.text, confidence, bbox }],
    };
  });
}

export function mergePaddlePageResults(pages: PaddleOcrPage[]): MergedPaddleOcrResult {
  const first = pages[0];
  return {
    text: pages
      .map((page) => page.text.trim())
      .filter(Boolean)
      .join("\n"),
    lines: pages.flatMap((page) => toOcrLines(page.lines, page.page, page.width, page.height)),
    pageWidth: first?.width || 0,
    pageHeight: first?.height || 0,
  };
}

// 実在レシート 123 枚（PaddleOCR PP-OCRv6 accurate）での実測:
//   平均信頼度 <70 → ラベル付き項目の正解率 17%（3 枚）
//               70-79 → 40%（5 枚）
//               80-89 → 69%（27 枚）
//               90+   → 72%（88 枚）
// 80 未満を「読み取りが不確かな文書」として扱う。判定ではなく撮り直しの
// 案内にだけ使う。1〜2 行の極端に短い文書は平均が安定しないため対象外。
export const LOW_CONFIDENCE_MEAN = 80;
const LOW_CONFIDENCE_MIN_LINES = 3;

export function isLowConfidenceOcr(
  lines: OcrLineData[],
  threshold = LOW_CONFIDENCE_MEAN
): boolean {
  const scores = lines
    .map((line) => line.confidence)
    .filter((confidence): confidence is number => typeof confidence === "number" && confidence > 0);
  if (scores.length < LOW_CONFIDENCE_MIN_LINES) return false;
  const mean = scores.reduce((acc, score) => acc + score, 0) / scores.length;
  return mean < threshold;
}
