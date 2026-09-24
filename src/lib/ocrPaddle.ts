// PaddleOCR (PP-OCRv6) 端内推論。ONNX Runtime Web で動かし、外部送信なし。
// Tesseract より日本語/感熱紙に強い。det(DB) → crop → rec(CTC)。
import * as ort from "onnxruntime-web/webgpu";
import { markPaddleModelReady } from "./ocrSettings";

const DET_LIMIT = 960;
const DET_THRESH = 0.3;
const BOX_MIN_AREA = 12;
const REC_HEIGHT = 48;
const REC_MAX_W = 320;

export interface PaddleLine {
  text: string;
  score: number;
  bbox: { x: number; y: number; w: number; h: number };
}
export interface PaddleResult {
  text: string;
  lines: PaddleLine[];
}

let detSession: ort.InferenceSession | null = null;
let recSession: ort.InferenceSession | null = null;
let dict: string[] = [];
let initPromise: Promise<void> | null = null;
let progressCb: ((m: { status: string; progress: number }) => void) | null = null;

function modelUrl(name: string): string {
  const base = import.meta.env.BASE_URL || "/";
  const b = base.endsWith("/") ? base : base + "/";
  const dir = import.meta.env.VITE_OCR_PADDLE_DIR || "ocr/paddle-v6";
  return new URL(`${b}${dir}/${name}`, window.location.href).href;
}

async function fetchWithProgress(url: string, onPct: (p: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body?.getReader();
  if (!reader) return res.arrayBuffer();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.length;
      if (total) onPct(loaded / total);
    }
  }
  const out = new Uint8Array(loaded);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out.buffer;
}

export async function initPaddleOcr(onProgress?: (m: { status: string; progress: number }) => void): Promise<void> {
  if (detSession && recSession) return;
  if (initPromise) return initPromise;
  progressCb = onProgress || null;
  initPromise = (async () => {
    const base = import.meta.env.BASE_URL || "/";
    const b = base.endsWith("/") ? base : base + "/";
    ort.env.wasm.wasmPaths = new URL(`${b}ocr/ort/`, window.location.href).href;
    ort.env.wasm.numThreads = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? Math.min(4, navigator.hardwareConcurrency) : 1;
    ort.env.wasm.simd = true;
    progressCb?.({ status: "downloading", progress: 0 });
    const detBuf = await fetchWithProgress(modelUrl("det.onnx"), (p) => progressCb?.({ status: "downloading", progress: p * 0.22 }));
    const recBuf = await fetchWithProgress(modelUrl("rec.onnx"), (p) => progressCb?.({ status: "downloading", progress: 0.22 + p * 0.58 }));
    const dictText = await fetch(modelUrl("dict.txt")).then((r) => r.text());
    dict = dictText.split(/\r?\n/);
    progressCb?.({ status: "init-det", progress: 0.82 });
    detSession = await ort.InferenceSession.create(detBuf, { executionProviders: ["webgpu", "wasm"] });
    progressCb?.({ status: "init-rec", progress: 0.9 });
    recSession = await ort.InferenceSession.create(recBuf, { executionProviders: ["webgpu", "wasm"] });
    markPaddleModelReady();
    progressCb?.({ status: "ready", progress: 1 });
  })();
  initPromise.catch(() => {
    detSession = null;
    recSession = null;
    initPromise = null;
  });
  return initPromise;
}

function loadCanvas(dataUrl: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = () => reject(new Error("image load failed"));
    img.src = dataUrl;
  });
}

// コントラスト正規化（2%/98% パーセンタイル伸張）。
// 薄い感熱文字・低コントラスト写真の前処理。RGB は維持（Paddle は RGB 入力）。
// すでに高コントラストな画像には何もしない。
function stretchContrast(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  if (w * h > 20_000_000) return;
  let img: ImageData;
  try {
    img = ctx.getImageData(0, 0, w, h);
  } catch {
    return;
  }
  const px = img.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    hist[(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) & 0xff]++;
  }
  const total = px.length / 4;
  const percentile = (p: number): number => {
    const target = (total * p) / 100;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };
  const lo = percentile(2);
  const hi = percentile(98);
  const range = hi - lo;
  // 低コントラスト画像のみ対象（A/B で全画像適用は逆効果と判明したため、閾値を厳格化）。
  if (range < 12 || range > 28) return;
  const scale = 255 / range;
  // LUT（ルックアップテーブル）で乗算・クランプを削減し高速化。
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const out = Math.round((v - lo) * scale);
    lut[v] = out < 0 ? 0 : out > 255 ? 255 : out;
  }
  for (let i = 0; i < px.length; i += 4) {
    px[i] = lut[px[i]];
    px[i + 1] = lut[px[i + 1]];
    px[i + 2] = lut[px[i + 2]];
  }
  ctx.putImageData(img, 0, 0);
}

// --- detection ---
function detPreprocess(canvas: HTMLCanvasElement) {
  const scale = Math.min(1, DET_LIMIT / Math.max(canvas.width, canvas.height));
  let w = Math.max(32, Math.round((canvas.width * scale) / 32) * 32);
  let h = Math.max(32, Math.round((canvas.height * scale) / 32) * 32);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const data = new Float32Array(3 * w * h);
  const mean = [0.485, 0.456, 0.406];
  const std = [0.229, 0.224, 0.225];
  for (let i = 0; i < w * h; i++) {
    const r = px[i * 4] / 255;
    const g = px[i * 4 + 1] / 255;
    const b = px[i * 4 + 2] / 255;
    data[i] = (r - mean[0]) / std[0];
    data[w * h + i] = (g - mean[1]) / std[1];
    data[2 * w * h + i] = (b - mean[2]) / std[2];
  }
  return { tensor: new ort.Tensor("float32", data, [1, 3, h, w]), w, h, scale };
}

interface Box { x: number; y: number; w: number; h: number }

function connectedBoxes(mask: Uint8Array, w: number, h: number): Box[] {
  const seen = new Uint8Array(w * h);
  const boxes: Box[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    let count = 0;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p / w) | 0;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      count++;
      // 4-neighborhood, with a 1px horizontal bridge for broken strokes
      const neighbors = [p - 1, p + 1, p - w, p + w];
      for (const q of neighbors) {
        if (q < 0 || q >= mask.length) continue;
        if (mask[q] && !seen[q]) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (count >= BOX_MIN_AREA && bw >= 6 && bh >= 4) {
      boxes.push({ x: minX, y: minY, w: bw, h: bh });
    }
  }
  return boxes;
}

function detPostprocess(prob: Float32Array, w: number, h: number, scale: number): Box[] {
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = prob[i] > DET_THRESH ? 1 : 0;
  const raw = connectedBoxes(mask, w, h);
  // map back to original coordinates, pad slightly, merge same-line neighbors
  const inv = 1 / scale;
  return raw.map((b) => ({
    x: Math.max(0, Math.floor((b.x - 1) * inv)),
    y: Math.max(0, Math.floor((b.y - 1) * inv)),
    w: Math.ceil((b.w + 3) * inv),
    h: Math.ceil((b.h + 3) * inv),
  }));
}

// --- recognition ---
function recPreprocess(canvas: HTMLCanvasElement, box: Box) {
  const ratio = box.w / Math.max(1, box.h);
  let tw = Math.round(REC_HEIGHT * ratio);
  tw = Math.min(REC_MAX_W, Math.max(16, tw));
  const c = document.createElement("canvas");
  c.width = tw;
  c.height = REC_HEIGHT;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, tw, REC_HEIGHT);
  ctx.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, tw, REC_HEIGHT);
  const px = ctx.getImageData(0, 0, tw, REC_HEIGHT).data;
  const data = new Float32Array(3 * REC_HEIGHT * tw);
  const n = REC_HEIGHT * tw;
  for (let i = 0; i < n; i++) {
    data[i] = (px[i * 4] / 255 - 0.5) / 0.5;
    data[n + i] = (px[i * 4 + 1] / 255 - 0.5) / 0.5;
    data[2 * n + i] = (px[i * 4 + 2] / 255 - 0.5) / 0.5;
  }
  return new ort.Tensor("float32", data, [1, 3, REC_HEIGHT, tw]);
}

function ctcDecode(logits: Float32Array, T: number, C: number): { text: string; score: number } {
  let prev = -1;
  let text = "";
  let scoreSum = 0;
  let scoreCount = 0;
  for (let t = 0; t < T; t++) {
    let best = 0;
    let bestV = -Infinity;
    let sum = 0;
    const base = t * C;
    for (let c = 0; c < C; c++) {
      const v = logits[base + c];
      sum += Math.exp(v);
      if (v > bestV) {
        bestV = v;
        best = c;
      }
    }
    if (best !== 0 && best !== prev) {
      text += dict[best - 1] || "";
      scoreSum += Math.exp(bestV) / sum;
      scoreCount++;
    }
    prev = best;
  }
  return { text, score: scoreCount ? scoreSum / scoreCount : 0 };
}

async function recognize(canvas: HTMLCanvasElement, box: Box): Promise<PaddleLine> {
  const tensor = recPreprocess(canvas, box);
  const out = await recSession!.run({ [recSession!.inputNames[0]]: tensor });
  const outTensor = out[recSession!.outputNames[0]];
  const dims = outTensor.dims as number[];
  // dims: [1, T, C]
  const T = dims[dims.length - 2];
  const C = dims[dims.length - 1];
  const { text, score } = ctcDecode(outTensor.data as Float32Array, T, C);
  return { text, score, bbox: box };
}

export async function runPaddleOcr(dataUrl: string, onProgress?: (m: { status: string; progress: number }) => void): Promise<PaddleResult> {
  await initPaddleOcr(onProgress);
  const canvas = await loadCanvas(dataUrl);
  // A/B 評価の結果、一括適用は平均精度を下げた（個別画像では改善）。
  // 既定は無効。実験時のみ VITE_OCR_PREPROCESS=on で有効化。
  if (import.meta.env.VITE_OCR_PREPROCESS === "on") stretchContrast(canvas);
  const { tensor, w, h, scale } = detPreprocess(canvas);
  const detOut = await detSession!.run({ [detSession!.inputNames[0]]: tensor });
  const probTensor = detOut[detSession!.outputNames[0]];
  const prob = probTensor.data as Float32Array;
  const boxes = detPostprocess(prob, w, h, scale);
  // sort top-to-bottom then left-to-right; merge boxes on the same line
  boxes.sort((a, b) => (Math.abs(a.y - b.y) < a.h * 0.6 ? a.x - b.x : a.y - b.y));
  const lines: PaddleLine[] = [];
  for (const box of boxes) {
    const line = await recognize(canvas, box);
    if (line.text.trim()) lines.push(line);
  }
  return { text: lines.map((l) => l.text).join("\n"), lines };
}
