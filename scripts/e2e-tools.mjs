import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_TOOLS_PORT || 4181);
const DEBUG_PORT = Number(process.env.E2E_TOOLS_DEBUG_PORT || 9226);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const TOOL_ROUTES = [
  "docx2pdf",
  "pdf2docx",
  "docx2html",
  "merge",
  "split",
  "pdf2img",
  "img2pdf",
  "imgconvert",
  "webimages",
  "ocr",
  "watermark",
  "tableextract",
  "excel",
  "diff",
  "compress",
  "pdfencrypt",
];

const EXPECTED_HEADINGS = {
  docx2pdf: "WordをPDFに変換",
  pdf2docx: "PDFをWordに変換",
  docx2html: "WordをHTML / TXTに",
  merge: "PDFを結合",
  split: "PDFを分割",
  pdf2img: "PDFを画像に変換",
  img2pdf: "画像をPDFに変換",
  imgconvert: "画像形式を変換",
  webimages: "Web画像抽出",
  ocr: "OCR文字認識",
  watermark: "PDF透かし",
  tableextract: "PDF表抽出",
  excel: "Excelツール",
  diff: "文書差分",
  compress: "画像圧縮",
  pdfencrypt: "PDF暗号化・解除",
};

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

async function waitForJson(url, attempts = 40) {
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
  let list = [];
  for (let i = 0; i < 40; i++) {
    list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((r) => r.json());
    if (list.length) break;
    await sleep(250);
  }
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

async function evaluate(send, expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "evaluation failed");
  const raw = res.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function waitFor(send, selector) {
  for (let i = 0; i < 40; i++) {
    const ready = await evaluate(send, `JSON.stringify({ ready: !!document.querySelector(${JSON.stringify(selector)}) })`);
    if (ready.ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-tools-"));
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
    await send("Page.navigate", { url: `${BASE_URL}/` });
    await waitFor(send, ".app");

    // Regression: an exhausted free quota must lock Pro deep links instead of
    // bypassing the paywall. Reset the quota before the per-tool loop.
    await evaluate(
      send,
      `localStorage.setItem("ft-pro-usage", JSON.stringify({ date: new Date().toDateString(), count: 3, firstUse: 0 }))`
    );
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=0#/tool/ocr` });
    await waitFor(send, ".pro-gate");
    const gateOk = await evaluate(
      send,
      `JSON.stringify({ locked: !!document.querySelector(".pro-gate"), upgrade: !!document.querySelector(".pro-gate button") })`
    );
    if (!gateOk.locked || !gateOk.upgrade) {
      throw new Error("Pro gate did not render when the free quota was exhausted");
    }
    await evaluate(send, `localStorage.removeItem("ft-pro-usage")`);
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=0#/` });
    await waitFor(send, ".app");

    const results = [];
    for (let index = 0; index < TOOL_ROUTES.length; index++) {
      const route = TOOL_ROUTES[index];
      await send("Page.navigate", { url: `${BASE_URL}/?e2e_tool=${index + 1}#/tool/${route}` });
      await waitFor(send, ".tool-page");
      await sleep(300);
      const state = await evaluate(
        send,
        `JSON.stringify({
          heading: document.querySelector(".tool-page h2") ? document.querySelector(".tool-page h2").textContent.trim() : "",
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          error: document.body.innerText.includes("エラーが発生") || document.body.innerText.includes("Something went wrong")
        })`
      );
      const expected = EXPECTED_HEADINGS[route];
      results.push({ route, ...state, expected, passed: state.heading === expected && !state.error && state.overflow <= 1 });
    }
    const passed = results.every((result) => result.passed);
    console.log(JSON.stringify({ passed, results }, null, 2));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
    if (!passed) process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(200);
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
