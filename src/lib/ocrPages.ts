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
