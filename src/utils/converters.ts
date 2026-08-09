import type { PDFFont } from "pdf-lib";
import qpdfJsUrl from "qpdf-wasm/qpdf.js?url";
import qpdfWasmUrl from "qpdf-wasm/qpdf.wasm?url";
//  Lazy module loaders (loaded only when needed) 
async function getMammoth() { const m = await import("mammoth"); return m.default; }
async function getPdfLib() { return await import("pdf-lib"); }
async function getPdfJs() {
  const m = await import("pdfjs-dist");
  const workerModule = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  const workerUrl = workerModule.default as string;
  try {
    // Load the worker from a same-origin blob so it works even when a static
    // server mislabels .mjs assets as application/octet-stream.
    const res = await fetch(workerUrl);
    const blob = new Blob([await res.arrayBuffer()], { type: "text/javascript" });
    m.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
  } catch {
    m.GlobalWorkerOptions.workerSrc = workerUrl;
  }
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
      const value = attr.value.trim().toLowerCase();
      const dangerousUrl = (name === "href" || name === "src" || name === "xlink:href") &&
        (value.startsWith("javascript:") || value.startsWith("data:text/html"));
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
  for (const f of files) { const p = await PDFDocument.load(await f.arrayBuffer()); (await mp.copyPages(p, p.getPageIndices())).forEach((pg: Parameters<typeof mp.addPage>[0]) =>mp.addPage(pg)); }
  return await mp.save();
}

export async function splitPdf(file: File): Promise<Uint8Array[]>{
  const { PDFDocument } = await getPdfLib();
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  const ch: Uint8Array[] = [];
  for (let i = 0; i < pdf.getPageCount(); i++) { const np = await PDFDocument.create(); const [pg] = await np.copyPages(pdf, [i]); np.addPage(pg); ch.push(await np.save()); }
  return ch;
}

export async function pdfToImages(file: File): Promise<{ dataUrl: string; index: number }[]>{
  const pdfjsLib = await getPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const res: { dataUrl: string; index: number }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i); const vp = page.getViewport({ scale: 2 });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    await page.render({ canvas: c, viewport: vp }).promise;
    res.push({ dataUrl: c.toDataURL("image/png"), index: i - 1 });
  }
  return res;
}

export function convertImage(file: File, fmt: "png" | "jpeg" | "webp" | "bmp"): Promise<string>{
  return new Promise((resolve, reject) =>{
    const img = new Image(); img.onload = () =>{
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      c.getContext("2d")!.drawImage(img, 0, 0);
      const m: Record<string, string>= { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", bmp: "image/bmp" };
      resolve(c.toDataURL(m[fmt], 0.95));
    }; img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}

export async function imagesToPdf(files: File[]): Promise<Uint8Array>{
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
  const ps: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) { const pg = await pdf.getPage(i); const tc = await pg.getTextContent(); ps.push(tc.items.map((it: any) =>it.str).join(" ")); }
  const doc = new docx.Document({ sections: [{ properties: {}, children: ps.map((t, i) =>new docx.Paragraph({ heading: i === 0 ? docx.HeadingLevel.HEADING_1 : undefined, children: [new docx.TextRun({ text: t || "(empty)" })] })) }] });
  return new Uint8Array(await docx.Packer.toArrayBuffer(doc));
}

//  PRO TOOLS 

export async function ocrImage(file: File, onProgress?: (m: { status: string; progress: number }) =>void): Promise<string>{
  const Tesseract = await getTesseract();
  const assetBase = import.meta.env.BASE_URL || "/";
  const normalizedBase = assetBase.endsWith("/") ? assetBase : assetBase + "/";
  const ocrUrl = (parts: string) => new URL(`${normalizedBase}ocr/${parts}`, window.location.href).href;
  const w = await Tesseract.createWorker("eng+chi_sim", undefined, {
    logger: onProgress,
    workerPath: ocrUrl("worker.min.js"),
    corePath: ocrUrl("core/"),
    langPath: ocrUrl("lang/"),
    gzip: true,
  });
  const { data: { text } } = await w.recognize(file);
  await w.terminate();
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

export async function downloadBlob(data: Uint8Array, name: string, mime: string) { const { saveAs } = await import("file-saver"); saveAs(new Blob([data.slice()], { type: mime }), name); }
export async function downloadDataUrl(url: string, name: string) { const { saveAs } = await import("file-saver"); saveAs(url, name); }
export async function downloadText(text: string, name: string) { const { saveAs } = await import("file-saver"); saveAs(new Blob([text], { type: "text/plain;charset=utf-8" }), name); }
export async function downloadZip(files: { data: Uint8Array; name: string }[], zipName: string) { const JSZip = await getJsZip(); const z = new JSZip(); files.forEach((f) =>z.file(f.name, f.data)); const { saveAs } = await import("file-saver"); saveAs(await z.generateAsync({ type: "blob" }), zipName); }
