import type { PDFFont } from "pdf-lib";
import qpdfJsUrl from "qpdf-wasm/qpdf.js?url";
import qpdfWasmUrl from "qpdf-wasm/qpdf.wasm?url";
//  Lazy module loaders (loaded only when needed) 
import type { OcrLineData } from "../lib/invoice/types";
import type { Worker as TesseractWorker } from "tesseract.js";
import { DEFAULT_OCR_LANGS } from "../lib/ocr";
import { isLowConfidenceOcr, mergePaddlePageResults, type PaddleOcrPage } from "../lib/ocrPages";
import type { OcrEngine } from "../lib/ocrSettings";
import { shouldUseAccurateOcr } from "../lib/ocrSettings";
import { sanitizeCssValue } from "../lib/css";
import {
  BATCH_MEMORY_ERROR,
  IMAGE_SIZE_ERROR,
  MAX_BATCH_MEMORY_MB,
  MAX_IMAGE_PIXELS,
  batchMemoryOverLimit,
  estimateDecodedBytes,
  imageTooLarge,
} from "../lib/imageGuard";
async function getMammoth() { const m = await import("mammoth"); return m.default; }
async function getPdfLib() { return await import("pdf-lib"); }
async function getPdfJs() {
  const m = await import("pdfjs-dist");
  // Serve the worker as a plain static asset (see vite ocrAssetPlugin) so the
  // dev server never rewrites it as a module (which injects /@vite/client and
  // breaks the worker). Works identically in dev and production builds.
  const base = import.meta.env.BASE_URL || "/";
  const b = base.endsWith("/") ? base : base + "/";
  m.GlobalWorkerOptions.workerSrc = new URL(`${b}ocr/pdf.worker.min.mjs`, window.location.href).href;
  return m;
}
async function getDocx() { return await import("docx"); }
async function getXlsx() { const m = await import("xlsx"); return m; }
async function getJsZip() { const m = await import("jszip"); return m.default; }
async function getHtml2Pdf() { const m = await import("html2pdf.js"); return m.default; }
async function getTesseract() { const m = await import("tesseract.js"); return m; }
async function getImageCompress() { const m = await import("browser-image-compression"); return m.default; }

interface QpdfFs {
  writeFile(p: string, d: Uint8Array): void;
  readFile(p: string): Uint8Array;
  unlink(p: string): void;
}

interface QpdfModule {
  callMain(args: string[]): void;
  FS: QpdfFs;
}

let qpdfMod: Promise<QpdfModule> | null = null;
let qpdfErr = "";
let ocrWorkerPromise: Promise<TesseractWorker> | null = null;
let ocrWorkerLangs = "";
let ocrCurrentLogger: ((m: { status: string; progress: number }) => void) | null = null;

const MAX_PDF_PAGES = 500;
const PAGE_LIMIT_ERROR = `ページ数が多すぎます（上限${MAX_PDF_PAGES}ページまで）。ファイルを分割してからお試しください。`;

async function getQpdf(): Promise<QpdfModule> {
  qpdfMod ??= (async () => {
    // The prebuilt qpdf worker pool needs SharedArrayBuffer, which browsers
    // only allow under cross-origin isolation. qpdf itself is single-threaded,
    // so disable the pool before loading the module.
    const src = await (await fetch(qpdfJsUrl)).text();
    const patched = src.replace(/navigator\.hardwareConcurrency/g, "0");
    if (patched === src) throw new Error("qpdf runtime could not be initialized.");
    const blobUrl = URL.createObjectURL(new Blob([patched], { type: "text/javascript" }));
    const qpdfJs = await import(/* @vite-ignore */ blobUrl);
    const mod = await qpdfJs.default({
      locateFile: (f: string) => (f === "qpdf.js" ? qpdfJsUrl : qpdfWasmUrl),
      print: () => {},
      printErr: (msg: string) => { qpdfErr = msg; },
    });
    return mod as QpdfModule;
  })();
  return qpdfMod;
}

function safeUnlink(qpdf: QpdfModule, p: string) {
  try { qpdf.FS.unlink(p); } catch { /* file may not exist */ }
}

function fsExists(qpdf: QpdfModule, p: string): boolean {
  try { qpdf.FS.readFile(p); return true; } catch { return false; }
}

//  FREE TOOLS 

export async function docxToHtml(file: File): Promise<string>{
  const mammoth = await getMammoth();
  const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  return r.value;
}

export async function docxToText(file: File): Promise<string>{
  const mammoth = await getMammoth();
  const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return r.value;
}

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, iframe, object, embed, link, meta, style, form, input, button, base").forEach((node) => node.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name === "style") {
        const safe = sanitizeCssValue(attr.value);
        if (!safe) el.removeAttribute(attr.name);
        else if (safe !== attr.value) el.setAttribute(attr.name, safe);
        continue;
      }
      const value = attr.value.trim();
      const lowerValue = value.toLowerCase();
      const decoded = (() => {
        try {
          return decodeURIComponent(value).toLowerCase().replace(/\s/g, "");
        } catch {
          return value.toLowerCase().replace(/\s/g, "");
        }
      })();
      const dangerousUrl = (name === "href" || name === "src" || name === "xlink:href") &&
        (/^javascript:/i.test(decoded) || /^data:text\/html/i.test(decoded) || /^\s*javascript:/i.test(lowerValue) || /^\s*data:text\/html/i.test(lowerValue));
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction" || dangerousUrl) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}

export async function docxToPdf(file: File, onProgress?: (msg: string) =>void): Promise<void>{
  onProgress?.("Reading document...");
  const mammoth = await getMammoth();
  const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  onProgress?.("Rendering PDF...");
  const html = r.value;
  const needsRaster = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(html) || /<(img|table)\b/i.test(html);
  if (needsRaster) {
    await docxToPdfRaster(html, file.name);
  } else {
    const bytes = await renderDocxPdfBytes(htmlToBlocks(html));
    downloadBlob(bytes, file.name.replace(/\.docx?$/i, ".pdf"), "application/pdf");
  }
  onProgress?.("Done!");
}

interface DocBlock { type: "h1" | "h2" | "h3" | "p" | "li"; text: string; }

export function htmlToBlocks(html: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const re = /<(h[1-3]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase() as DocBlock["type"];
    const text = m[2]
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (text) blocks.push({ type: tag, text });
  }
  return blocks;
}

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? line + " " + w : w;
    if (!line || font.widthOfTextAtSize(candidate, size) <= maxWidth) line = candidate;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderDocxPdfBytes(blocks: DocBlock[]): Promise<Uint8Array>{
  const { PDFDocument, StandardFonts, rgb } = await getPdfLib();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 52;
  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;
  const sizes: Record<string, number>= { h1: 19, h2: 15, h3: 13, p: 11, li: 11 };
  const gaps: Record<string, number>= { h1: 12, h2: 9, h3: 7, p: 6, li: 3 };
  for (const b of blocks) {
    const size = sizes[b.type] ?? 11;
    const f = b.type === "h1" || b.type === "h2" ? bold : font;
    const lines = wrapText(f, b.text, size, pageW - 2 * margin);
    const lineH = size * 1.45;
    for (const line of lines) {
      if (y - lineH < margin) {
        page = pdf.addPage([pageW, pageH]);
        y = pageH - margin;
      }
      y -= lineH;
      page.drawText(line, { x: margin, y, size, font: f, color: rgb(0.15, 0.15, 0.15) });
    }
    y -= gaps[b.type] ?? 5;
  }
  return await pdf.save();
}

async function docxToPdfRaster(html: string, name: string): Promise<void>{
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:800px;background:#fff;padding:30px;font-family:'Segoe UI','Microsoft YaHei','PingFang SC',sans-serif;font-size:11pt;line-height:1.7;color:#222";
  wrapper.innerHTML = sanitizeHtml(html);
  document.body.appendChild(wrapper);
  await new Promise((r) =>setTimeout(r, 300));
  try {
    const html2pdf = await getHtml2Pdf();
    await html2pdf().set({
      margin: [8, 10, 8, 10],
      filename: name.replace(/\.docx?$/i, ".pdf"),
      image: { type: "png" },
      html2canvas: { scale: 3, useCORS: true, logging: false, letterRendering: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
    }).from(wrapper).save();
  } finally {
    document.body.removeChild(wrapper);
  }
}

export async function mergePdfs(files: File[]): Promise<Uint8Array>{
  const { PDFDocument } = await getPdfLib();
  const mp = await PDFDocument.create();
  let totalPages = 0;
  for (const f of files) {
    const p = await PDFDocument.load(await f.arrayBuffer());
    totalPages += p.getPageCount();
    if (totalPages > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
    (await mp.copyPages(p, p.getPageIndices())).forEach((pg: Parameters<typeof mp.addPage>[0]) =>mp.addPage(pg));
  }
  return await mp.save();
}

export async function splitPdf(file: File): Promise<Uint8Array[]>{
  const { PDFDocument } = await getPdfLib();
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  if (pdf.getPageCount() > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
  const ch: Uint8Array[] = [];
  for (let i = 0; i < pdf.getPageCount(); i++) { const np = await PDFDocument.create(); const [pg] = await np.copyPages(pdf, [i]); np.addPage(pg); ch.push(await np.save()); }
  return ch;
}

export async function pdfToImages(file: File): Promise<{ dataUrl: string; index: number }[]>{
  const pdfjsLib = await getPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
  const res: { dataUrl: string; index: number }[] = [];
  let decodedBytes = 0;
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, Math.sqrt(MAX_IMAGE_PIXELS / Math.max(1, base.width * base.height)));
    if (scale < 1) throw new Error(IMAGE_SIZE_ERROR);
    const vp = page.getViewport({ scale });
    // 全ページが同時にメモリへ載る前に累計予算を超えないか確認する。
    decodedBytes += estimateDecodedBytes(vp.width, vp.height);
    if (decodedBytes > MAX_BATCH_MEMORY_MB * 1024 * 1024) {
      throw new Error(BATCH_MEMORY_ERROR);
    }
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    await page.render({ canvas: c, viewport: vp }).promise;
    res.push({ dataUrl: c.toDataURL("image/png"), index: i - 1 });
  }
  return res;
}

export async function pdfPageToImageDataUrl(file: File, pageNumber: number): Promise<string> {
  const pdfjsLib = await getPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > pdf.numPages) {
    throw new Error("PDF page is out of range");
  }
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(2, Math.sqrt(MAX_IMAGE_PIXELS / Math.max(1, base.width * base.height)));
  if (scale < 1) throw new Error(IMAGE_SIZE_ERROR);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL("image/png");
}

export function convertImage(file: File, fmt: "png" | "jpeg" | "webp" | "bmp"): Promise<string>{
  return new Promise((resolve, reject) =>{
    const img = new Image(); img.onload = () =>{
      if (imageTooLarge(img.width, img.height)) { reject(new Error(IMAGE_SIZE_ERROR)); return; }
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      const m: Record<string, string>= { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", bmp: "image/bmp" };
      resolve(c.toDataURL(m[fmt], 0.95));
    }; img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}

export async function imagesToPdf(files: File[]): Promise<Uint8Array>{
  const sizes: { width: number; height: number }[] = [];
  for (const f of files) sizes.push(await readImageSize(f));
  if (sizes.some((size) => imageTooLarge(size.width, size.height))) throw new Error(IMAGE_SIZE_ERROR);
  if (batchMemoryOverLimit(sizes)) throw new Error(BATCH_MEMORY_ERROR);
  const { PDFDocument } = await getPdfLib();
  const pdf = await PDFDocument.create();
  for (const f of files) {
    const du = await readDataUrl(f); const img = await loadImg(du);
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; c.getContext("2d")!.drawImage(img, 0, 0);
    const buf = await fetch(c.toDataURL("image/png")).then((r) =>r.arrayBuffer()).then((b) =>new Uint8Array(b));
    const emb = await pdf.embedPng(buf); const pg = pdf.addPage([emb.width, emb.height]); pg.drawImage(emb, { x: 0, y: 0, width: emb.width, height: emb.height });
  }
  return await pdf.save();
}

export async function pdfToDocx(file: File): Promise<Uint8Array>{
  const [pdfjsLib, docx] = await Promise.all([getPdfJs(), getDocx()]);
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
  const ps: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) { const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); ps.push(tc.items.map((it: any) =>it.str).join(" ")); }
  const doc = new docx.Document({ sections: [{ properties: {}, children: ps.map((t, i) =>new docx.Paragraph({ heading: i === 0 ? docx.HeadingLevel.HEADING_1 : undefined, children: [new docx.TextRun({ text: t || "(empty)" })] })) }] });
  return new Uint8Array(await docx.Packer.toArrayBuffer(doc));
}

export interface OcrDetailedResult {
  text: string;
  lines: OcrLineData[];
  pageWidth: number;
  pageHeight: number;
  previewDataUrl?: string;
  quality?: OcrImageQuality;
  engine: OcrEngine;
}

export interface OcrFileDetailedOptions {
  /** このファイルだけ既定の保存設定を上書きしてOCRする。 */
  engine?: OcrEngine;
}

export interface OcrImageQuality {
  dark: boolean;
  bright: boolean;
  lowDetail: boolean;
  lowConfidence: boolean;
  meanLuminance?: number;
  contrast2to98?: number;
  edgeStrength?: number;
}

function loadImageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.width, height: img.height });
    img.onerror = () => resolve({ width: 1240, height: 1754 });
    img.src = dataUrl;
  });
}

export async function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return loadImageSize(await readDataUrl(file));
}

async function getOcrWorker(
  Tesseract: typeof import("tesseract.js"),
  langs: string,
  ocrUrl: (parts: string) => string,
  onProgress?: (m: { status: string; progress: number }) => void
): Promise<TesseractWorker> {
  ocrCurrentLogger = onProgress || null;
  if (ocrWorkerPromise) {
    const worker = await ocrWorkerPromise;
    if (ocrWorkerLangs !== langs) {
      await worker.reinitialize(langs, undefined);
      ocrWorkerLangs = langs;
    }
    return worker;
  }
  const promise = Tesseract.createWorker(langs, undefined, {
    logger: (m) => ocrCurrentLogger?.(m),
    workerPath: ocrUrl("worker.min.js"),
    corePath: ocrUrl("core/"),
    langPath: ocrUrl("lang/"),
    gzip: true,
  }).then(async (worker) => {
    // Tune OCR params for receipts/invoices: keep inter-word spacing (helps
    // numbers and amounts) and rely on auto page segmentation.
    try {
      await worker.setParameters({
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });
    } catch {}
    return worker;
  });
  ocrWorkerPromise = promise;
  promise.catch(() => {
    if (ocrWorkerPromise === promise) {
      ocrWorkerPromise = null;
      ocrWorkerLangs = "";
    }
  });
  ocrWorkerLangs = langs;
  return ocrWorkerPromise;
}

export async function ocrFileDetailed(
  file: File,
  langs = DEFAULT_OCR_LANGS,
  onProgress?: (m: { status: string; progress: number }) => void,
  options?: OcrFileDetailedOptions
): Promise<OcrDetailedResult> {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  const requestedEngine = options?.engine;
  const useAccurate = requestedEngine ? requestedEngine === "accurate" : shouldUseAccurateOcr();
  // 高精度エンジン（PaddleOCR PP-OCRv6, 端内）。画像・PDF対応。失敗時は Tesseract へ回退。
  if (useAccurate) {
    try {
      const { runPaddleOcr } = await import("../lib/ocrPaddle");
      const sourcePages = isPdf
        ? await pdfToImages(file)
        : [{ dataUrl: await readDataUrl(file), index: 0 }];
      const pages: PaddleOcrPage[] = [];
      for (let i = 0; i < sourcePages.length; i++) {
        const source = sourcePages[i];
        onProgress?.({ status: "recognizing text", progress: i / sourcePages.length });
        const size = await loadImageSize(source.dataUrl);
        if (imageTooLarge(size.width, size.height)) throw new Error(IMAGE_SIZE_ERROR);
        const result = await runPaddleOcr(source.dataUrl, onProgress);
        pages.push({
          page: i + 1,
          width: size.width,
          height: size.height,
          text: result.text,
          lines: result.lines,
        });
        onProgress?.({ status: "recognizing text", progress: (i + 1) / sourcePages.length });
      }
      const merged = mergePaddlePageResults(pages);
      const quality = sourcePages[0] ? await detectImageQuality(sourcePages[0].dataUrl) : undefined;
      if (quality) quality.lowConfidence = isLowConfidenceOcr(merged.lines);
      return {
        ...merged,
        previewDataUrl: sourcePages[0]?.dataUrl,
        quality,
        engine: "accurate",
      };
    } catch (err) {
      if (requestedEngine === "accurate") throw err;
      console.warn("PaddleOCRに失敗。Tesseractへフォールバックします。", err);
    }
  }
  const Tesseract = await getTesseract();
  const assetBase = import.meta.env.BASE_URL || "/";
  const normalizedBase = assetBase.endsWith("/") ? assetBase : assetBase + "/";
  const ocrUrl = (parts: string) => new URL(`${normalizedBase}ocr/${parts}`, window.location.href).href;
  const w = await getOcrWorker(Tesseract, langs, ocrUrl, onProgress);
  const images: { dataUrl: string; width: number; height: number }[] = [];
  try {
    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const pages = await pdfToImages(file);
      for (const page of pages) {
        const size = await loadImageSize(page.dataUrl);
        if (imageTooLarge(size.width, size.height)) throw new Error(IMAGE_SIZE_ERROR);
        images.push(await prepareOcrImage(page.dataUrl, size.width, size.height));
      }
    } else {
      const dataUrl = await readDataUrl(file);
      const size = await loadImageSize(dataUrl);
      if (imageTooLarge(size.width, size.height)) throw new Error(IMAGE_SIZE_ERROR);
      images.push(await prepareOcrImage(dataUrl, size.width, size.height));
    }
    const lines: OcrLineData[] = [];
    let text = "";
    let quality: OcrDetailedResult["quality"];
    for (let i = 0; i < images.length; i++) {
      if (i === 0) quality = await detectImageQuality(images[0].dataUrl);
      const result = await w.recognize(images[i].dataUrl, {}, { blocks: true, text: true, words: true } as never);
      text += (result.data.text || "") + "\n";
      for (const block of result.data.blocks || []) {
        for (const paragraph of block.paragraphs || []) {
          for (const line of paragraph.lines || []) {
            lines.push({
              text: line.text,
              confidence: line.confidence,
              bbox: line.bbox,
              page: i + 1,
              pageWidth: images[i]?.width,
              pageHeight: images[i]?.height,
              words: (line.words || []).map((word: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }) => ({
                text: word.text,
                confidence: word.confidence,
                bbox: word.bbox,
              })),
            });
          }
        }
      }
    }
    if (quality) quality.lowConfidence = isLowConfidenceOcr(lines);
    return {
      text,
      lines,
      pageWidth: images[0]?.width || 0,
      pageHeight: images[0]?.height || 0,
      previewDataUrl: images[0]?.dataUrl,
      quality,
      engine: "fast",
    };
  } catch (e) {
    try {
      await w.terminate();
    } catch {}
    ocrWorkerPromise = null;
    ocrWorkerLangs = "";
    throw e;
  } finally {
    ocrCurrentLogger = null;
  }
}

async function prepareOcrImage(
  dataUrl: string,
  width: number,
  height: number
): Promise<{ dataUrl: string; width: number; height: number }> {
  const MIN_WIDTH = 1400;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.max(1, MIN_WIDTH / img.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl, width, height });
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      if (canvas.width * canvas.height <= 20_000_000) {
        enhanceOcrImage(ctx, canvas.width, canvas.height);
      }
      // Deskew: rotate the image so text lines are horizontal. Uses a cheap
      // projection scan on a downscaled copy; only small angles are applied so
      // upright scans are never accidentally rotated.
      const deskewed = tryDeskew(ctx, canvas.width, canvas.height);
      if (deskewed) {
        resolve({ dataUrl: deskewed.toDataURL("image/jpeg", 0.92), width: deskewed.width, height: deskewed.height });
        return;
      }
      resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.92), width: canvas.width, height: canvas.height });
    };
    img.onerror = () => resolve({ dataUrl, width, height });
    img.src = dataUrl;
  });
}

// Detect and correct small text skew via projection-profile search. Returns a
// new canvas if an angle >= 0.4deg was found and applied, otherwise null.
// Two-phase search: a tiny region sweep decides whether the page is skewed at
// all (most scans are not), then a full-region refine pins down the angle.
function tryDeskew(ctx: CanvasRenderingContext2D, width: number, height: number): HTMLCanvasElement | null {
  const THUMB = 400;
  const scale = THUMB / Math.max(width, height);
  if (scale >= 1) return null; // already small / no benefit
  const tw = Math.max(8, Math.round(width * scale));
  const th = Math.max(8, Math.round(height * scale));
  let thumb: ImageData;
  try {
    thumb = ctx.getImageData(0, 0, tw, th);
  } catch {
    return null;
  }
  const grayscale = new Uint8Array(tw * th);
  for (let i = 0, j = 0; i < thumb.data.length; i += 4, j++) {
    grayscale[j] = 0.299 * thumb.data[i] + 0.587 * thumb.data[i + 1] + 0.114 * thumb.data[i + 2];
  }

  const score = (gray: Uint8Array, w: number, h: number) => (angle: number): number => {
    const rad = (angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = w / 2;
    const cy = h / 2;
    const rows = new Float64Array(h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const g = gray[y * w + x];
        if (g < 128) {
          const nx = Math.round((x - cx) * cos - (y - cy) * sin + cx);
          const ny = Math.round((x - cx) * sin + (y - cy) * cos + cy);
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) rows[ny] += 1;
        }
      }
    }
    let mean = 0;
    for (let y = 0; y < h; y++) mean += rows[y];
    mean /= h;
    let variance = 0;
    for (let y = 0; y < h; y++) variance += (rows[y] - mean) * (rows[y] - mean);
    return variance;
  };

  // Phase 1: coarse sweep on a small corner region (160x160).
  const REGION = 160;
  const rw = Math.min(REGION, tw);
  const rh = Math.min(REGION, th);
  const regionGray = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) {
    regionGray.set(grayscale.subarray(y * tw, y * tw + rw), y * rw);
  }
  const scoreRegion = score(regionGray, rw, rh);

  let best = 0;
  let bestScore = -1;
  for (let a = -12; a <= 12; a += 3) {
    const s = scoreRegion(a);
    if (s > bestScore) {
      bestScore = s;
      best = a;
    }
  }
  // Fast path: zero degrees dominates; most upright scans never go further.
  if (best === 0) {
    const s1 = scoreRegion(1);
    const s2 = scoreRegion(-1);
    if (s1 <= bestScore && s2 <= bestScore) return null;
  }

  // Phase 2: refine +/-3deg at 1deg steps on the full region.
  const scoreFull = score(grayscale, tw, th);
  let bestRefined = best;
  for (let a = best - 3; a <= best + 3; a += 1) {
    const s = scoreFull(a);
    if (s > bestScore) {
      bestScore = s;
      bestRefined = a;
    }
  }
  // Phase 3: half-degree polish.
  const refinedBase = bestRefined;
  for (const d of [-0.5, 0.5]) {
    const s = scoreFull(refinedBase + d);
    if (s > bestScore) {
      bestScore = s;
      bestRefined = refinedBase + d;
    }
  }
  if (Math.abs(bestRefined) < 0.4) return null;

  // Apply rotation with padding.
  const rad = (bestRefined * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const nw = Math.ceil(width * cos + height * sin);
  const nh = Math.ceil(width * sin + height * cos);
  const out = document.createElement("canvas");
  out.width = nw;
  out.height = nh;
  const octx = out.getContext("2d");
  if (!octx) return null;
  octx.fillStyle = "#ffffff";
  octx.fillRect(0, 0, nw, nh);
  octx.translate(nw / 2, nh / 2);
  octx.rotate((bestRefined * Math.PI) / 180);
  octx.drawImage(ctx.canvas, -width / 2, -height / 2);
  return out;
}

function enhanceOcrImage(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, width, height);
  } catch {
    return;
  }
  const pixels = imageData.data;
  const n = pixels.length / 4;

  // 1) Luminance + histogram for percentile-based contrast (robust to
  //    backlit photos where a linear min/max stretch blows out highlights).
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixels.length; i += 4) {
    hist[Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) & 0xff]++;
  }
  const lowP = percentile(hist, n, 2);
  const highP = percentile(hist, n, 98);
  const range = highP - lowP;
  const stretch = range < 12 ? 1 : 255 / range;

  // 2) Grayscale + percentile stretch (clip tails instead of hard min/max).
  for (let i = 0; i < pixels.length; i += 4) {
    const v = Math.round((0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]) - lowP) * stretch;
    const c = Math.max(0, Math.min(255, v));
    pixels[i] = c;
    pixels[i + 1] = c;
    pixels[i + 2] = c;
    pixels[i + 3] = 255;
  }

  // 3) Light unsharp-mask sharpen to help low-resolution scans / photos.
  sharpen(width, height, pixels);

  ctx.putImageData(imageData, 0, 0);
}

function percentile(hist: Uint32Array, total: number, p: number): number {
  const target = (total * p) / 100;
  let acc = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return 255;
}

function sharpen(width: number, height: number, pixels: Uint8ClampedArray): void {
  const blur = new Float32Array(width * height);
  // Horizontal blur
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const a = pixels[idx * 4];
      const l = x > 0 ? pixels[(idx - 1) * 4] : a;
      const r = x < width - 1 ? pixels[(idx + 1) * 4] : a;
      blur[idx] = (a * 2 + l + r) / 4;
    }
  }
  // Vertical blur + unsharp blend
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const b = blur[idx];
      const u = y > 0 ? blur[idx - width] : b;
      const d = y < height - 1 ? blur[idx + width] : b;
      const blurred = (b * 2 + u + d) / 4;
      const orig = pixels[idx * 4];
      const sharp = orig + (orig - blurred) * 0.6;
      const c = Math.max(0, Math.min(255, sharp));
      pixels[idx * 4] = c;
      pixels[idx * 4 + 1] = c;
      pixels[idx * 4 + 2] = c;
    }
  }
}

// Heuristic image-quality check for OCR input. Returns flags that the UI can
// surface as "retake / use a clearer photo" hints without blocking.
async function detectImageQuality(dataUrl: string): Promise<OcrImageQuality> {
  const out: OcrImageQuality = {
    dark: false,
    bright: false,
    lowDetail: false,
    lowConfidence: false,
  };
  try {
    const img = await loadImage(dataUrl);
    const size = 240;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return out;
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    let sum = 0;
    let edge = 0;
    const hist = new Uint32Array(256);
    for (let i = 0; i < data.length; i += 4) {
      const v = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += v;
      hist[Math.round(v) & 0xff]++;
    }
    const mean = sum / (data.length / 4);
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const i = (y * size + x) * 4;
        const a = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const b = 0.299 * data[(y * size + x + 1) * 4] + 0.587 * data[(y * size + x + 1) * 4 + 1] + 0.114 * data[(y * size + x + 1) * 4 + 2];
        edge += Math.abs(a - b);
      }
    }
    edge /= size * size;
    const lowP = percentile(hist, size * size, 2);
    const highP = percentile(hist, size * size, 98);
    out.meanLuminance = Number(mean.toFixed(2));
    out.contrast2to98 = highP - lowP;
    out.edgeStrength = Number(edge.toFixed(3));
    out.dark = mean < 70;
    out.bright = mean > 220;
    out.lowDetail = edge < 1.2;
    return out;
  } catch {
    return out;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

export async function htmlToPdf(html: string, filename: string): Promise<void> {
  const blob = await htmlToPdfBlob(html);
  const { saveAs } = await import("file-saver");
  saveAs(blob, safeDownloadName(filename));
}

export async function htmlToPdfBlob(html: string): Promise<Blob> {
  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:794px;background:#fff;padding:36px;font-family:'Hiragino Sans','Noto Sans JP','Yu Gothic UI',sans-serif;font-size:13px;line-height:1.7;color:#111827";
  wrapper.innerHTML = sanitizeHtml(html);
  document.body.appendChild(wrapper);
  await new Promise((resolve) => setTimeout(resolve, 200));
  try {
    const html2pdf = await getHtml2Pdf();
    return await html2pdf()
      .set({
        margin: [8, 10, 8, 10],
        image: { type: "png" },
        html2canvas: { scale: 3, windowWidth: 794, useCORS: true, logging: false, letterRendering: true, backgroundColor: "#ffffff" },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      })
      .from(wrapper)
      .outputPdf("blob");
  } finally {
    document.body.removeChild(wrapper);
  }
}

//  PRO TOOLS 

export async function ocrImage(file: File, langs = DEFAULT_OCR_LANGS, onProgress?: (m: { status: string; progress: number }) =>void): Promise<string>{
  const { text } = await ocrFileDetailed(file, langs, onProgress);
  return text;
}

export async function pdfWatermark(file: File, text: string, opacity: number = 0.15): Promise<Uint8Array>{
  const { PDFDocument, rgb, StandardFonts, degrees } = await getPdfLib();
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  for (const pg of pdf.getPages()) {
    const { width: w, height: h } = pg.getSize();
    if (/[\u0080-\uFFFF]/.test(text)) {
      const png = await textPng(text, w, h, opacity); pg.drawImage(await pdf.embedPng(png), { x: 0, y: 0, width: w, height: h, opacity });
    } else {
      const f = await pdf.embedFont(StandardFonts.HelveticaBold); const tw = f.widthOfTextAtSize(text, 60);
      pg.drawText(text, { x: w / 2 - tw / 2, y: h / 2 - 30, size: 60, font: f, color: rgb(0.5, 0.5, 0.5), opacity, rotate: degrees(Math.atan2(h, w) * (180 / Math.PI) - 45) });
    }
  }
  return await pdf.save();
}

export async function pdfExtractTables(file: File): Promise<Uint8Array>{
  const pdfjsLib = await getPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw new Error(PAGE_LIMIT_ERROR);
  const rows: string[][] = [];
  for (let i = 1; i <= pdf.numPages; i++) { const pg = await pdf.getPage(i); const items = (await pg.getTextContent()).items as any[]; if (items.length) rows.push(...cluster(items)); }
  const XLSX = await getXlsx();
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Extracted");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

export async function excelConvert(file: File, tgt: "csv" | "json" | "xlsx"): Promise<{ data: Uint8Array | string; filename: string; mime: string }>{
  const XLSX = await getXlsx();
  const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array" }); const bn = file.name.replace(/\.[^.]+$/, "");
  if (tgt === "csv") return { data: XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]), filename: bn + ".csv", mime: "text/csv" };
  if (tgt === "json") return { data: JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]), null, 2), filename: bn + ".json", mime: "application/json" };
  return { data: new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })), filename: bn + ".xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
}

export async function docDiff(files: File[]): Promise<{ diffHtml: string }>{
  const pdfjsLib = await getPdfJs();
  const ex: Record<string, (f: File) =>Promise<string>>= {
    "application/pdf": async (f) =>{ const p = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise; let t = ""; for (let i = 1; i <= p.numPages; i++) t += (await (await p.getPage(i)).getTextContent()).items.map((it: any) =>it.str).join(" ") + "\n"; return t; },
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": docxToText,
    "text/plain": async (f) =>await f.text(),
  };
  const fn = ex[files[0].type] || ex[files[1]?.type] || (async (f: File) =>await f.text());
  const [a, b] = await Promise.all([fn(files[0]), files[1] ? fn(files[1]) : Promise.resolve("")]);
  const d = diffFn(a.split("\n"), b.split("\n"));
  return { diffHtml: "<div style='font-family:monospace;line-height:1.6;font-size:13px'>" + d.map((l) =>{ const bg = l.t === "a" ? "#1a3a2a" : l.t === "d" ? "#3a1a1a" : "transparent"; const s = l.t === "a" ? "+" : l.t === "d" ? "-" : " "; const c = l.t === "a" ? "#00d68f" : l.t === "d" ? "#ff6b6b" : "#ccc"; return "<div style='background:" + bg + ";padding:2px 8px'><span style='color:" + c + ";margin-right:12px;font-weight:bold'>" + s + "</span>" + esc(s === " " ? l.text : l.text) + "</div>"; }).join("") + "</div>" };
}

export async function compressImage(file: File, q: number = 0.7, ms: number = 1): Promise<File>{
  const size = await readImageSize(file);
  if (imageTooLarge(size.width, size.height)) throw new Error(IMAGE_SIZE_ERROR);
  const imgComp = await getImageCompress();
  return await imgComp(file, { maxSizeMB: ms, maxWidthOrHeight: 1920, useWebWorker: true, initialQuality: q });
}

export async function pdfEncrypt(file: File, password: string): Promise<Uint8Array>{
  const qpdf = await getQpdf();
  const inName = "/enc_in.pdf";
  const outName = "/enc_out.pdf";
  qpdfErr = "";
  qpdf.FS.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
  try {
    qpdf.callMain(["--encrypt", password, password, "256", "--", inName, outName]);
  } catch {
    if (!fsExists(qpdf, outName)) {
      throw new Error("Encryption failed. " + (qpdfErr || "Please check the PDF and try again."));
    }
  }
  try {
    return qpdf.FS.readFile(outName);
  } finally {
    safeUnlink(qpdf, inName);
    safeUnlink(qpdf, outName);
  }
}

export async function pdfDecrypt(file: File, password: string): Promise<Uint8Array>{
  const qpdf = await getQpdf();
  const inName = "/dec_in.pdf";
  const outName = "/dec_out.pdf";
  qpdfErr = "";
  qpdf.FS.writeFile(inName, new Uint8Array(await file.arrayBuffer()));
  try {
    qpdf.callMain(["--password=" + password, "--decrypt", inName, outName]);
  } catch {
    if (!fsExists(qpdf, outName)) {
      throw new Error("Decryption failed. " + (qpdfErr || "Wrong password or unsupported PDF encryption."));
    }
  }
  try {
    return qpdf.FS.readFile(outName);
  } finally {
    safeUnlink(qpdf, inName);
    safeUnlink(qpdf, outName);
  }
}

//  HELPERS 

async function textPng(t: string, w: number, h: number, a: number): Promise<Uint8Array>{
  const c = document.createElement("canvas"); c.width = w; c.height = h; const ctx = c.getContext("2d")!;
  ctx.globalAlpha = a; ctx.font = "bold 60px 'Segoe UI','Microsoft YaHei','PingFang SC',sans-serif";
  ctx.fillStyle = "#808080"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.translate(w / 2, h / 2); ctx.rotate(Math.atan2(h, w) - Math.PI / 4);
  for (let x = -w; x < w * 2; x += 300) { ctx.fillText(t, 0, 0); ctx.translate(300, 0); }
    const buf: ArrayBuffer = await (await fetch(c.toDataURL("image/png"))).arrayBuffer();
  return new Uint8Array(buf);
}

function cluster(items: any[], yt: number = 6): string[][] {
  if (!items.length) return []; const s = [...items].sort((a, b) =>b.transform[5] - a.transform[5]);
  const rs: string[][] = []; let cy = s[0].transform[5]; let cr: string[] = [];
  for (const it of s) { if (Math.abs(it.transform[5] - cy) >yt) { if (cr.length) rs.push(cr); cr = []; cy = it.transform[5]; } cr.push(it.str); }
  if (cr.length) rs.push(cr); return rs.map((r) =>[r.join(" ")]);
}

function diffFn(ol: string[], nl: string[]): { t: string; text: string }[] {
  if (!ol.length && !nl.length) return []; if (!ol.length) return nl.map((tx) =>({ t: "a", text: tx })); if (!nl.length) return ol.map((tx) =>({ t: "d", text: tx }));
  const r: { t: string; text: string }[] = []; let oi = 0, ni = 0;
  while (oi < ol.length || ni < nl.length) {
    if (oi < ol.length && ni < nl.length && ol[oi] === nl[ni]) { r.push({ t: "s", text: ol[oi] }); oi++; ni++; continue; }
    let fd = false; const la = Math.min(10, Math.max(ol.length - oi, nl.length - ni));
    for (let j = ni + 1; j < Math.min(ni + la, nl.length); j++) { if (oi < ol.length && ol[oi] === nl[j]) { for (let k = ni; k < j; k++) r.push({ t: "a", text: nl[k] }); ni = j; fd = true; break; } }
    if (!fd) { for (let j = oi + 1; j < Math.min(oi + la, ol.length); j++) { if (ni < nl.length && ol[j] === nl[ni]) { for (let k = oi; k < j; k++) r.push({ t: "d", text: ol[k] }); oi = j; fd = true; break; } } }
    if (!fd) { if (oi < ol.length) { r.push({ t: "d", text: ol[oi] }); oi++; } if (ni < nl.length) { r.push({ t: "a", text: nl[ni] }); ni++; } }
  }
  return r;
}

function esc(s: string): string { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function readDataUrl(f: File): Promise<string>{ return new Promise((r) =>{ const fr = new FileReader(); fr.onload = () =>r(fr.result as string); fr.readAsDataURL(f); }); }
function loadImg(src: string): Promise<HTMLImageElement>{ return new Promise((rs, rj) =>{ const i = new Image(); i.onload = () =>rs(i); i.onerror = rj; i.src = src; }); }

//  DOWNLOAD (small, kept eager) 

export function safeDownloadName(name: string): string {
  const cleaned = String(name || "download")
    .split("")
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 160);
  return cleaned || "download";
}

export async function downloadBlob(data: Uint8Array, name: string, mime: string) { const { saveAs } = await import("file-saver"); saveAs(new Blob([data.slice()], { type: mime }), safeDownloadName(name)); }
export async function downloadDataUrl(url: string, name: string) { const { saveAs } = await import("file-saver"); saveAs(url, safeDownloadName(name)); }
export async function downloadText(text: string, name: string) { const { saveAs } = await import("file-saver"); saveAs(new Blob([text], { type: "text/plain;charset=utf-8" }), safeDownloadName(name)); }
export async function downloadZip(files: { data: Uint8Array; name: string }[], zipName: string) { const JSZip = await getJsZip(); const z = new JSZip(); files.forEach((f) =>z.file(safeDownloadName(f.name), f.data)); const { saveAs } = await import("file-saver"); saveAs(await z.generateAsync({ type: "blob" }), safeDownloadName(zipName)); }
