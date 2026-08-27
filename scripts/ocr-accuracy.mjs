import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";

// ---------------------------------------------------------------------------
// OCR accuracy evaluation harness.
//
// How to use:
//   1. Create samples/ocr/ and put invoices / receipts there
//      (PDF / JPG / PNG / WebP / BMP). One file per document.
//   2. Create samples/ocr/labels.json with expected field values:
//        { "scan_001.jpg": { "issuer": "株式会社テスト商事",
//                             "issueDate": "2026-08-01", "total": "11000",
//                             "subtotal": "10000", "tax": "1000" }, ... }
//      Field keys: docType, issuer, invoiceNumber, issueDate, dueDate,
//      subtotal, tax, total, registrationNumber, paymentMethod, amount,
//      taxIncluded, itemName, notes, category.
//   3. Run:  npm run ocr-accuracy
//
// Output: per-field accuracy table + samples/ocr/report.json.
// ---------------------------------------------------------------------------

const ROOT = resolve(import.meta.dirname, "..");
let DEV_PORT = Number(process.env.OCR_ACC_PORT || 4196);
let DEBUG_PORT = Number(process.env.OCR_ACC_DEBUG_PORT || 9233);
let SAMPLES_PORT = Number(process.env.OCR_ACC_SAMPLES_PORT || 4200);
const SAMPLES_DIR = resolve(ROOT, process.env.OCR_ACC_SAMPLES || "samples/ocr");
let BASE_URL = `http://127.0.0.1:${DEV_PORT}`;
let SAMPLES_URL = `http://127.0.0.1:${SAMPLES_PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FIELDS = [
  "docType",
  "issuer",
  "invoiceNumber",
  "issueDate",
  "dueDate",
  "subtotal",
  "tax",
  "total",
  "registrationNumber",
  "paymentMethod",
  "amount",
  "taxIncluded",
  "itemName",
];

function findBrowser() {
  const candidates = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "msedge";
}

function startSamplesServer() {
  return createServer((req, res) => {
    const name = decodeURIComponent((req.url || "").split("?")[0].replace(/^\//, ""));
    if (!name || name.includes("..")) {
      res.writeHead(403);
      res.end();
      return;
    }
    const target = resolve(SAMPLES_DIR, name);
    if (!target.startsWith(SAMPLES_DIR + "\\") && !target.startsWith(SAMPLES_DIR + "/")) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const data = readFileSync(target);
      const ext = name.split(".").pop() || "";
      const types = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", bmp: "image/bmp" };
      res.writeHead(200, {
        "Content-Type": types[ext] || "application/octet-stream",
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
}

async function waitForJson(url, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function connectCdp() {
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  const list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
  const page = list.find((target) => target.type === "page");
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) item.reject(new Error(msg.error.message));
    else item.resolve(msg.result);
  };
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  await send("Runtime.enable");
  await send("Page.enable");
  return { ws, send };
}

async function evaluate(send, expression, awaitPromise = false) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || "evaluation failed");
  const raw = res.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

const normalize = (value) =>
  String(value ?? "")
    .normalize("NFKC")
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[，,、]/g, "")
    .replace(/[．・]/g, ".")
    .replace(/\s+/g, "")
    .trim();

function fieldMatch(field, expected, actual) {
  const e = normalize(expected);
  const a = normalize(actual);
  if (!e && !a) return "empty";
  if (!e && a) return "extra"; // unlabelled field that was extracted — not judged as a miss
  if (e === a) return "hit";
  if (["subtotal", "tax", "total", "amount"].includes(field)) {
    const en = Number(e.replace(/,/g, "")) || 0;
    const an = Number(a.replace(/,/g, "")) || 0;
    if (en > 0 && an > 0 && (Math.abs(en - an) <= 1 || Math.abs(en - an) / en <= 0.01)) return "close";
  }
  return "miss";
}

async function main() {
  if (!existsSync(SAMPLES_DIR)) {
    console.error(`samples dir not found: ${SAMPLES_DIR}`);
    console.error("Create it and add your invoice images plus labels.json (see script header).");
    process.exit(1);
  }
  const files = readdirSync(SAMPLES_DIR).filter((f) => /\.(pdf|jpe?g|png|webp|bmp)$/i.test(f));
  const labelsPath = join(SAMPLES_DIR, "labels.json");
  if (!existsSync(labelsPath)) {
    console.error(`labels.json not found in ${SAMPLES_DIR}`);
    process.exit(1);
  }
  const labels = JSON.parse(readFileSync(labelsPath, "utf8"));
  const entries = files
    .map((f) => ({ file: f, expected: labels[f] || {} }))
    .filter((entry) => Object.keys(entry.expected).length > 0);
  if (!entries.length) {
    console.error("no files with labels in samples dir");
    process.exit(1);
  }
  console.log(`Running OCR accuracy over ${entries.length} sample documents...`);

  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "--port", String(DEV_PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const samplesServer = startSamplesServer();
  await new Promise((resolve, reject) => {
      samplesServer.once("error", reject);
      samplesServer.listen(0, "127.0.0.1", () => {
        SAMPLES_PORT = samplesServer.address().port;
        SAMPLES_URL = `http://127.0.0.1:${SAMPLES_PORT}`;
        resolve();
      });
    });
  const profileDir = mkdtempSync(join(tmpdir(), "ocr-accuracy-"));
  const browserPath = findBrowser();
  const edge = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true }
  );

  try {
    await waitForJson(`${BASE_URL}/`);
    const { ws, send } = await connectCdp();
    console.log("step: connected, navigating...");
    await send("Page.navigate", { url: `${BASE_URL}/` });
    await sleep(2500);
    console.log("step: navigated, warmup...");
    // Warm up module graph + tesseract worker once.
    const warm = await evaluate(
      send,
      `(async () => {
        try {
          const { ocrFileDetailed } = await import("${BASE_URL}/src/utils/converters.ts");
          const canvas = document.createElement("canvas");
          canvas.width = 120;
          canvas.height = 80;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, 120, 80);
          ctx.fillStyle = "#000000";
          ctx.font = "24px 'MS Gothic',sans-serif";
          ctx.fillText("TEST123", 10, 40);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
          const file = new File([blob], "warm.png");
          const result = await ocrFileDetailed(file, "jpn");
          return JSON.stringify({ ok: true, text: (result.text || "").slice(0, 60) });
        } catch (e) {
          return JSON.stringify({ error: String(e && e.message || e) });
        }
      })()`,
      true
    );
    if (warm.error) {
      console.error("module warmup failed:", warm.error);
      process.exitCode = 1;
      ws.close();
      return;
    }
    console.log("warmup OCR ok:", warm.text);

    const results = [];
    for (const entry of entries) {
      const ocr = await evaluate(
        send,
        `(async () => {
          const { ocrFileDetailed } = await import("${BASE_URL}/src/utils/converters.ts");
          try {
            const blob = await (await fetch("${SAMPLES_URL}/${entry.file}")).blob();
            const file = new File([blob], ${JSON.stringify(entry.file)});
            const result = await ocrFileDetailed(file, "jpn");
            return JSON.stringify({ text: result.text, lines: result.lines, pageWidth: result.pageWidth, pageHeight: result.pageHeight });
          } catch (e) {
            return JSON.stringify({ error: String(e && e.message || e) });
          }
        })()`,
        true
      );
      if (ocr.error) {
        results.push({ file: entry.file, error: ocr.error });
        console.log(`  ${entry.file}: ERROR ${ocr.error}`);
        continue;
      }
      const extracted = await evaluate(
        send,
        `(async () => {
          const mod = await import("${BASE_URL}/src/lib/invoice/extractors.ts");
          const { extractFields, extractDetailRows, extractTaxBreakdown, reconcileAmounts } = mod;
          const data = ${JSON.stringify(ocr)};
          const fields = extractFields(data.lines, data.pageWidth || 1240, data.pageHeight || 1754);
          const detailRows = extractDetailRows(data.lines);
          const reconciled = reconcileAmounts(fields.fields, detailRows);
          const breakdown = extractTaxBreakdown(data.lines);
          return JSON.stringify({ fields: reconciled.fields, detailRows, breakdown });
        })()`,
        true
      );
      results.push({ file: entry.file, expected: entry.expected, actual: extracted.fields, detailCount: extracted.detailRows?.length || 0, ocrText: ocr.text });
      console.log(`  ${entry.file}: done`);
    }
    ws.close();

    const summary = {};
    for (const field of FIELDS) {
      summary[field] = { hit: 0, close: 0, miss: 0, empty: 0, extra: 0 };
    }
    for (const r of results) {
      if (!r.actual) continue;
      for (const field of FIELDS) {
        summary[field][fieldMatch(field, r.expected[field], r.actual[field])]++;
      }
    }
    const report = { generatedAt: new Date().toISOString(), sampleCount: entries.length, summary, perDocument: results };
    writeFileSync(join(SAMPLES_DIR, "report.json"), JSON.stringify(report, null, 2));

    console.log("\n=== FIELD ACCURACY ===");
    for (const field of FIELDS) {
      const s = summary[field];
      const judged = s.hit + s.close + s.miss;
      const rate = judged ? Math.round(((s.hit + s.close) / judged) * 100) : 0;
      console.log(`  ${field.padEnd(16)} exact=${s.hit} close=${s.close} miss=${s.miss} empty=${s.empty}  accuracy=${rate}%`);
    }
    const totalHit = FIELDS.reduce((acc, f) => acc + summary[f].hit, 0);
    const totalClose = FIELDS.reduce((acc, f) => acc + summary[f].close, 0);
    const totalMiss = FIELDS.reduce((acc, f) => acc + summary[f].miss, 0);
    const judged = totalHit + totalClose + totalMiss;
    console.log(`\nOVERALL: ${Math.round(((totalHit + totalClose) / judged) * 100)}% (${totalHit + totalClose}/${judged} judged fields)`);
    console.log(`Report written to ${join(SAMPLES_DIR, "report.json")}`);
  } catch (error) {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    samplesServer.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

// The vite dev page occasionally reloads (HMR/deps) mid-run, which closes the
// CDP target. Retry the whole run a couple of times instead of failing.
let attempts = 0;
const MAX_ATTEMPTS = 3;
const originalMain = main;
const retryMain = async () => {
  try {
    await originalMain();
  } catch (error) {
    if (attempts++ < MAX_ATTEMPTS) {
      console.error(`run failed (${error.message}); retrying (${attempts}/${MAX_ATTEMPTS})...`);
      // Use fresh ports so any lingering listener from the failed run is skipped.
      DEV_PORT += 1;
      DEBUG_PORT += 1;
      BASE_URL = `http://127.0.0.1:${DEV_PORT}`;
      await sleep(3000);
      await retryMain();
      return;
    }
    throw error;
  }
};
main = retryMain;
retryMain().catch((error) => {
  console.error(error);
  process.exit(1);
});