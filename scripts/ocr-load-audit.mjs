import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.OCR_AUDIT_PORT || 4197);
const DEBUG_PORT = Number(process.env.OCR_AUDIT_DEBUG_PORT || 9230);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  await send("DOM.enable");
  return { ws, send };
}

async function evaluate(send, expression) {
  const res = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "evaluation failed");
  return res.result.value;
}

async function waitFor(send, expression, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    const ready = await evaluate(send, expression);
    if (ready) return;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

async function main() {
  const profileDir = mkdtempSync(join(tmpdir(), "codex-ocr-audit-"));
  const byteLog = join(profileDir, "ocr-bytes.log");
  const server = spawn(
    process.execPath,
    ["server.cjs"],
    {
      cwd: ROOT,
      stdio: "ignore",
      windowsHide: true,
      env: {
        ...process.env,
        PORT: String(PORT),
        HOST: "127.0.0.1",
        STATIC_ROOT: join(ROOT, "dist"),
        OCR_BYTE_LOG: byteLog,
        CREEM_API_KEY: "creem_test123",
        CREEM_PRODUCT_IDS: "prod_pro_test",
        CREEM_TOKEN_PRODUCT_IDS: "prod_token_test",
      },
    }
  );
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
    await send("Page.navigate", { url: `${BASE_URL}/#/tool/ocr` });
    await waitFor(send, `!!document.querySelector(".tool-page")`);
    await sleep(500);

    const fixture = join(ROOT, "public", "og-image.png");
    if (!existsSync(fixture)) throw new Error(`OCR fixture missing: ${fixture}`);
    const doc = await send("DOM.getDocument", { depth: -1 });
    const input = await send("DOM.querySelector", {
      nodeId: doc.root.nodeId,
      selector: 'input[type="file"]',
    });
    if (!input.nodeId) throw new Error("OCR file input not found");
    await send("DOM.setFileInputFiles", { nodeId: input.nodeId, files: [fixture] });

    await waitFor(send, `!!document.querySelector(".result-actions") || !!document.querySelector(".toast-error")`, 180);
    const error = await evaluate(
      send,
      `document.querySelector(".toast-error") ? document.querySelector(".toast-error").textContent : ""`
    );
    if (error) throw new Error(`OCR failed: ${error}`);

    // Second run must reuse the cached OCR worker and assets without new
    // downloads, so the server byte log should stay unchanged.
    await send("DOM.setFileInputFiles", { nodeId: input.nodeId, files: [fixture] });
    await waitFor(send, `!!document.querySelector(".tool-page .status")`, 60);
    await waitFor(send, `!document.querySelector(".tool-page .status") && !!document.querySelector(".result-actions")`, 180);
    const reuseError = await evaluate(
      send,
      `document.querySelector(".toast-error") ? document.querySelector(".toast-error").textContent : ""`
    );
    if (reuseError) throw new Error(`OCR reuse failed: ${reuseError}`);
    await sleep(300);

    const logText = readFileSync(byteLog, "utf8");
    const entries = logText
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [url, bytes] = line.split("\t");
        return { name: url.split("/").pop() || url, bytes: Number(bytes) };
      });
    const parsed = {
      totalTransfer: entries.reduce((sum, entry) => sum + entry.bytes, 0),
      files: entries,
    };
    const analyticsEvents = await evaluate(
      send,
      `JSON.parse(localStorage.getItem("ft-analytics-events-v1") || "[]")`
    );
    const eventNames = Array.isArray(analyticsEvents) ? analyticsEvents.map((event) => event.name) : [];
    const analyticsOk =
      eventNames.includes("file_selected") &&
      eventNames.includes("conversion_success");
    const reuseOk = parsed.files.length === 3;
    const limit = 15 * 1024 * 1024;
    const passed =
      parsed.files.length > 0 &&
      parsed.totalTransfer > 0 &&
      parsed.totalTransfer < limit &&
      analyticsOk &&
      reuseOk;
    console.log(
      JSON.stringify(
        {
          passed,
          limitMB: 15,
          totalMB: +(parsed.totalTransfer / 1024 / 1024).toFixed(2),
          files: parsed.files,
          analyticsOk,
          reuseOk,
          eventNames,
        },
        null,
        2
      )
    );
    if (!passed) process.exitCode = 1;
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));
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
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
