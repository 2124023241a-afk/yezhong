import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";

// PaddleOCR (PP-OCRv5 ONNX) proof-of-concept on real receipt images.
// Runs entirely in the browser via onnxruntime-web; compares against ground truth.

const ROOT = resolve(import.meta.dirname, "..");
const DEV_PORT = Number(process.env.PADDLE_POC_PORT || 4201);
const DEBUG_PORT = Number(process.env.PADDLE_POC_DEBUG || 9240);
const SAMPLES_DIR = resolve(ROOT, process.env.PADDLE_POC_SAMPLES || "samples/ocr/real");
const BASE_URL = `http://127.0.0.1:${DEV_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
  const c = [
    process.env.E2E_BROWSER_PATH,
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  ].filter(Boolean);
  return c.find((x) => existsSync(x)) || "msedge";
}

function startSamplesServer() {
  const srv = createServer((req, res) => {
    const name = decodeURIComponent((req.url || "").split("?")[0].replace(/^\//, ""));
    const target = resolve(SAMPLES_DIR, name);
    if (!name || name.includes("..") || !target.startsWith(SAMPLES_DIR)) {
      res.writeHead(403); res.end(); return;
    }
    try {
      const data = readFileSync(target);
      const ext = name.split(".").pop() || "";
      const types = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", pdf: "application/pdf" };
      res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
      res.end(data);
    } catch { res.writeHead(404); res.end(); }
  });
  return srv;
}

async function waitForJson(url, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    try { const r = await fetch(url); if (r.ok) return r; } catch {}
    await sleep(250);
  }
  throw new Error(`timeout ${url}`);
}

async function connectCdp() {
  await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  const list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
  const page = list.find((t) => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result); }
  };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  await send("Runtime.enable");
  await send("Page.enable");
  return { ws, send };
}

async function evaluate(send, expression, awaitPromise = false) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || "eval failed");
  const raw = r.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

const normalize = (v) => {
  const s = String(v ?? "").normalize("NFKC");
  const m = s.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (m) return `${m[1]}${m[2].padStart(2, "0")}${m[3].padStart(2, "0")}`;
  return s.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
};

async function main() {
  const files = readdirSync(SAMPLES_DIR).filter((f) => /\.(jpe?g|png|pdf)$/i.test(f));
  const labelsPath = join(SAMPLES_DIR, "labels.json");
  const labels = existsSync(labelsPath) ? JSON.parse(readFileSync(labelsPath, "utf8")) : {};
  const limit = Number(process.env.PADDLE_POC_LIMIT || 0);
  let entries = files.filter((f) => labels[f]);
  if (limit > 0) entries = entries.slice(0, limit);
  if (!entries.length) { console.error("no labelled images"); process.exit(1); }
  console.log(`PaddleOCR POC over ${entries.length} real documents...`);
  const stats = { hit: 0, total: 0, fields: {}, blocked: 0, warned: 0, clean: 0 };

  const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--port", String(DEV_PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore", windowsHide: true });
  const samplesServer = startSamplesServer();
  let SAMPLES_PORT = 0;
  await new Promise((res) => samplesServer.listen(0, "127.0.0.1", () => { SAMPLES_PORT = samplesServer.address().port; res(); }));
  const SAMPLES_URL = `http://127.0.0.1:${SAMPLES_PORT}`;
  const profileDir = mkdtempSync(join(tmpdir(), "paddle-poc-"));
  const edge = spawn(findBrowser(), ["--headless=new", "--disable-gpu", "--no-first-run", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profileDir}`, "about:blank"], { stdio: "ignore", windowsHide: true });

  try {
    await waitForJson(`${BASE_URL}/`);
    const { ws, send } = await connectCdp();
    await send("Page.navigate", { url: `${BASE_URL}/` });
    await sleep(2500);
    console.log("initializing PaddleOCR (downloads wasm runtime + models)...");
    const init = await evaluate(send, `(async () => {
      try {
        const mod = await import("${BASE_URL}/src/lib/ocrPaddle.ts");
        await mod.initPaddleOcr();
        return JSON.stringify({ ok: true });
      } catch (e) { return JSON.stringify({ error: String(e && e.message || e) }); }
    })()`, true);
    if (init.error) { console.error("init failed:", init.error); process.exitCode = 1; return; }
    console.log("PaddleOCR ready.");

    for (const file of entries) {
      const res = await evaluate(send, `(async () => {
        try {
          localStorage.setItem("gyoshuai.ocrEngine.v1", "accurate");
          const { ocrFileDetailed } = await import("${BASE_URL}/src/utils/converters.ts");
          const blob = await (await fetch("${SAMPLES_URL}/${encodeURIComponent(file)}")).blob();
          const f = new File([blob], "${file}", { type: blob.type || "image/jpeg" });
          const t0 = performance.now();
          const r = await ocrFileDetailed(f, "jpn");
          const { extractFields } = await import("${BASE_URL}/src/lib/invoice/extractors.ts");
          const ex = extractFields(r.lines, r.pageWidth, r.pageHeight);
          const { validateInvoice } = await import("${BASE_URL}/src/lib/invoice/fieldValidation.ts");
          const vr = validateInvoice(ex.fields, ex.confidence);
          return JSON.stringify({ text: r.text, lineCount: r.lines.length, ms: Math.round(performance.now() - t0), fields: ex.fields, vErrors: vr.errors, vWarns: vr.warns });
        } catch (e) { return JSON.stringify({ error: String(e && e.message || e) }); }
      })()`, true);
      console.log(`\n===== ${file} (${res.ms || "?"} ms) =====`);
      if (res.error) { console.log("ERROR:", res.error); continue; }
      if ((res.vErrors || 0) > 0) stats.blocked++; else if ((res.vWarns || 0) > 0) stats.warned++; else stats.clean++;
      const exp = labels[file] || {};
      console.log(res.text || "");
      for (const key of Object.keys(exp)) {
        if (key === "docType") continue;
        const e = normalize(exp[key]);
        const a = normalize(res.fields?.[key]);
        if (!e) continue;
        stats.total++;
        const ok = e === a || (a && e.includes(a)) || (a && a.includes(e));
        if (ok) stats.hit++;
        stats.fields[key] = stats.fields[key] || { hit: 0, total: 0 };
        stats.fields[key].total++;
        if (ok) stats.fields[key].hit++;
        console.log(`${ok ? "HIT " : "MISS"} ${key}: expected="${exp[key]}" actual="${res.fields?.[key] ?? ""}"`);
      }
    }
    console.log("\n===== FIELD ACCURACY (real receipts, PaddleOCR) =====");
    for (const [k, v] of Object.entries(stats.fields)) {
      console.log(`  ${k.padEnd(20)} ${v.hit}/${v.total} = ${Math.round((v.hit / v.total) * 100)}%`);
    }
    console.log(`\nOVERALL: ${stats.hit}/${stats.total} = ${stats.total ? Math.round((stats.hit / stats.total) * 100) : 0}%`);
    console.log(`VALIDATION GATE: error-blocked=${stats.blocked} warn=${stats.warned} clean=${stats.clean}`);
    ws.close();
  } catch (e) {
    console.error("FAILED:", e.message);
    process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try { execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    samplesServer.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
