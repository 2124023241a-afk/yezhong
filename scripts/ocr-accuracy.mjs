import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { ACCURACY_FIELDS, fieldMatch, textSimilarity } from "./ocr-metrics.mjs";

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
// Optional:
//   OCR_ACC_ENGINE=fast|accurate  (default: fast)
//   OCR_ACC_LIMIT=20|file-a.jpg,file-b.jpg
//   OCR_ACC_TIMEOUT_MS=30000
//   OCR_ACC_CACHE=0               (disable samples/ocr/.ocr-cache)
//   OCR_ACC_CACHE_DIR=.ocr-cache-preprocess
//   OCR_ACC_REPORT=report-preprocess.json
//   VITE_OCR_PREPROCESS=on        (banded contrast stretch; usually a no-op)
//   VITE_OCR_PREPROCESS=force     (unconditional stretch, for A/B arms)
// ---------------------------------------------------------------------------

const ROOT = resolve(import.meta.dirname, "..");
let DEV_PORT = Number(process.env.OCR_ACC_PORT || 4196);
let DEBUG_PORT = Number(process.env.OCR_ACC_DEBUG_PORT || 9233);
let SAMPLES_PORT = Number(process.env.OCR_ACC_SAMPLES_PORT || 4200);
const SAMPLES_DIR = resolve(ROOT, process.env.OCR_ACC_SAMPLES || "samples/ocr");
const OCR_ENGINE = process.env.OCR_ACC_ENGINE === "accurate" ? "accurate" : "fast";
const OCR_TIMEOUT_MS = Math.max(5000, Number(process.env.OCR_ACC_TIMEOUT_MS || 30000));
const OCR_CACHE_ENABLED = process.env.OCR_ACC_CACHE !== "0";
const resolveFromSamples = (value, fallback) =>
  resolve(SAMPLES_DIR, value || fallback);
const OCR_CACHE_DIR = resolveFromSamples(process.env.OCR_ACC_CACHE_DIR, ".ocr-cache");
const OCR_REPORT_PATH = resolveFromSamples(process.env.OCR_ACC_REPORT, "report.json");
const OCR_PREPROCESS_MODE = process.env.VITE_OCR_PREPROCESS || null;
const OCR_PREPROCESS_ENABLED = OCR_PREPROCESS_MODE === "on" || OCR_PREPROCESS_MODE === "force";
let BASE_URL = `http://127.0.0.1:${DEV_PORT}`;
let SAMPLES_URL = `http://127.0.0.1:${SAMPLES_PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FIELDS = ACCURACY_FIELDS;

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

function killBrowserProfile(profileDir) {
  if (process.platform !== "win32") return;
  const command = "$profile=$env:OCR_ACC_PROFILE_DIR; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like ('*' + $profile + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], {
      env: { ...process.env, OCR_ACC_PROFILE_DIR: profileDir },
      stdio: "ignore",
      windowsHide: true,
    });
  } catch {}
}

async function removeProfileDir(profileDir) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true });
      return;
    } catch (error) {
      if (attempt === 7) throw error;
      await sleep(250);
    }
  }
}

function engineLabel(engine = OCR_ENGINE) {
  return engine === "accurate" ? "PaddleOCR" : "Tesseract";
}

// itemName は「正解に惜しい」失敗と「まったく別物」の失敗が混ざるため、
// 判定 (hit/close/miss) に加えて類似度も残す。判定そのものには使わない。
export function buildItemNameDiagnostics(results) {
  const rows = [];
  for (const result of results) {
    const expected = result.expected?.itemName;
    if (!result.actual || !expected) continue;
    const actual = result.actual.itemName || "";
    const verdict = fieldMatch("itemName", expected, actual);
    if (verdict !== "hit" && verdict !== "close" && verdict !== "miss") continue;
    rows.push({
      file: result.file,
      verdict,
      expected,
      actual,
      similarity: Number(textSimilarity(expected, actual).toFixed(3)),
    });
  }
  const counts = { hit: 0, close: 0, miss: 0 };
  for (const row of rows) counts[row.verdict]++;
  const judged = rows.length;
  const averageSimilarity = judged
    ? Number((rows.reduce((acc, row) => acc + row.similarity, 0) / judged).toFixed(3))
    : 0;
  return {
    judged,
    hit: counts.hit,
    close: counts.close,
    miss: counts.miss,
    similarityAtLeast60: rows.filter((row) => row.similarity >= 0.6).length,
    averageSimilarity,
    rows,
  };
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function selectEntries(entries, limit) {
  if (!limit) return entries;
  const requested = Number(limit);
  if (Number.isInteger(requested) && requested > 0 && entries.length > requested) {
    const selected = [];
    for (let i = 0; i < requested; i++) {
      const index = requested === 1 ? 0 : Math.round((i * (entries.length - 1)) / (requested - 1));
      if (!selected.includes(entries[index])) selected.push(entries[index]);
    }
    return selected;
  }
  if (!Number.isInteger(requested)) {
    const names = new Set(limit.split(",").map((name) => name.trim()).filter(Boolean));
    return entries.filter((entry) => names.has(entry.file));
  }
  return entries;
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
  const page =
    list.find((target) => target.type === "page" && target.url === "about:blank") ||
    list.find((target) => target.type === "page");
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
  let entries = files
    .map((f) => ({ file: f, expected: labels[f] || {} }))
    .filter((entry) => Object.keys(entry.expected).length > 0);
  if (!entries.length) {
    console.error("no files with labels in samples dir");
    process.exit(1);
  }
  const limit = process.env.OCR_ACC_LIMIT?.trim();
  if (limit) {
    entries = selectEntries(entries, limit);
    if (!entries.length) {
      console.error(`OCR_ACC_LIMIT did not match any labelled files: ${limit}`);
      process.exit(1);
    }
  }
  console.log(`Running ${engineLabel()} OCR accuracy over ${entries.length} sample documents...`);
  if (OCR_ENGINE === "accurate") {
    console.log("High-accuracy mode requires the PaddleOCR model files under public/ocr/paddle-v6/.");
  }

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
          localStorage.setItem("gyoshuai.ocrEngine.v1", "${OCR_ENGINE}");
          const result = await ocrFileDetailed(file, "jpn");
          return JSON.stringify({ ok: true, text: (result.text || "").slice(0, 60), engine: localStorage.getItem("gyoshuai.ocrEngine.v1") });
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
      const cachePath = join(OCR_CACHE_DIR, `${OCR_ENGINE}-${entry.file}.json`);
      let ocr;
      if (OCR_CACHE_ENABLED && existsSync(cachePath)) {
        ocr = JSON.parse(readFileSync(cachePath, "utf8"));
        console.log(`  ${entry.file}: cache`);
      } else {
        ocr = await withTimeout(
          evaluate(
            send,
            `(async () => {
              const { ocrFileDetailed } = await import("${BASE_URL}/src/utils/converters.ts");
              try {
                localStorage.setItem("gyoshuai.ocrEngine.v1", "${OCR_ENGINE}");
                const blob = await (await fetch("${SAMPLES_URL}/${entry.file}")).blob();
                const file = new File([blob], ${JSON.stringify(entry.file)});
                const result = await ocrFileDetailed(file, "jpn");
                return JSON.stringify({
                  text: result.text,
                  lines: result.lines,
                  pageWidth: result.pageWidth,
                  pageHeight: result.pageHeight,
                  quality: result.quality
                });
              } catch (e) {
                return JSON.stringify({ error: String(e && e.message || e) });
              }
            })()`,
            true
          ),
          OCR_TIMEOUT_MS,
          `${entry.file} OCR`
        ).catch((error) => ({ error: error.message }));
        if (OCR_CACHE_ENABLED && !ocr.error) {
          mkdirSync(OCR_CACHE_DIR, { recursive: true });
          writeFileSync(cachePath, JSON.stringify(ocr), "utf8");
        }
      }
      if (ocr.error) {
        results.push({ file: entry.file, error: ocr.error });
        console.log(`  ${entry.file}: ERROR ${ocr.error}`);
        continue;
      }
      const extracted = await evaluate(
        send,
        `(async () => {
          const mod = await import("${BASE_URL}/src/lib/invoice/extractors.ts");
          const { extractFields, extractDetailRows, extractTaxBreakdown, extractTaxableAmounts, reconcileAmounts } = mod;
          const data = ${JSON.stringify(ocr)};
          const fields = extractFields(data.lines, data.pageWidth || 1240, data.pageHeight || 1754);
          const detailRows = extractDetailRows(data.lines);
          const reconciled = reconcileAmounts(fields.fields, detailRows);
          const breakdown = extractTaxBreakdown(data.lines);
          const taxableAmounts = extractTaxableAmounts(data.lines);
          return JSON.stringify({ fields: { ...reconciled.fields, ...taxableAmounts }, detailRows, breakdown });
        })()`,
        true
      );
      results.push({
        file: entry.file,
        expected: entry.expected,
        actual: extracted.fields,
        detailCount: extracted.detailRows?.length || 0,
        ocrText: ocr.text,
        quality: ocr.quality,
      });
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
    const failedCount = results.filter((result) => result.error).length;
    const completedCount = results.length - failedCount;
    const itemNameDiagnostics = buildItemNameDiagnostics(results);
    const report = {
      generatedAt: new Date().toISOString(),
      engine: OCR_ENGINE,
      engineLabel: engineLabel(),
      cacheEnabled: OCR_CACHE_ENABLED,
      cacheDir: OCR_CACHE_DIR,
      preprocess: OCR_PREPROCESS_ENABLED,
      preprocessMode: OCR_PREPROCESS_MODE,
      timeoutMs: OCR_TIMEOUT_MS,
      sampleCount: entries.length,
      completedCount,
      failedCount,
      summary,
      itemNameDiagnostics,
      perDocument: results,
    };
    mkdirSync(resolve(OCR_REPORT_PATH, ".."), { recursive: true });
    writeFileSync(OCR_REPORT_PATH, JSON.stringify(report, null, 2));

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
    console.log(`\nOVERALL: ${judged ? Math.round(((totalHit + totalClose) / judged) * 100) : 0}% (${totalHit + totalClose}/${judged} judged fields)`);

    if (itemNameDiagnostics.judged) {
      const d = itemNameDiagnostics;
      const rate = Math.round(((d.hit + d.close) / d.judged) * 100);
      console.log(
        `\n=== itemName ===\n  ${rate}% (hit ${d.hit} + close ${d.close} / ${d.judged}), avg similarity ${d.averageSimilarity} (>=0.60: ${d.similarityAtLeast60})`
      );
      const worst = d.rows
        .filter((row) => row.verdict !== "hit")
        .sort((a, b) => a.similarity - b.similarity)
        .slice(0, 10);
      for (const row of worst) {
        console.log(
          `  ${row.verdict.padEnd(5)} ${row.file.slice(0, 8)} 期待「${row.expected}」→「${row.actual || "(未抽出)"}」 (${row.similarity})`
        );
      }
    }

    console.log(`SAMPLES: ${completedCount}/${entries.length} completed, ${failedCount} failed`);
    console.log(`Report written to ${OCR_REPORT_PATH}`);
  } catch (error) {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((response) => response.json());
      const browser = new WebSocket(version.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        browser.onopen = resolve;
        browser.onerror = reject;
      });
      browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
      await sleep(500);
    } catch {}
    killBrowserProfile(profileDir);
    await sleep(300);
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    samplesServer.close();
    await removeProfileDir(profileDir);
  }
}

// The vite dev page occasionally reloads (HMR/deps) mid-run, which closes the
// CDP target. Retry the whole run a couple of times instead of failing.
let attempts = 0;
const MAX_ATTEMPTS = 3;
const retryMain = async () => {
  try {
    await main();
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
retryMain().catch((error) => {
  console.error(error);
  process.exit(1);
});
