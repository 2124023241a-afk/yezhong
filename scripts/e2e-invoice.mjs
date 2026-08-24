import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_PORT || 4180);
const DEBUG_PORT = Number(process.env.E2E_DEBUG_PORT || 9225);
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

async function resetSite(send, scenario) {
  await evaluate(
    send,
    `localStorage.clear(); localStorage.setItem("e2e-scenario", ${JSON.stringify(scenario)}); localStorage.setItem("ft-app-locale", "ja")`
  );
  await evaluate(
    send,
    `new Promise((resolve) => {
      const request = indexedDB.deleteDatabase("ft-invoice-ai");
      request.onsuccess = () => resolve(true);
      request.onerror = () => resolve(true);
      request.onblocked = () => resolve(true);
    })`,
    true
  );
  await sleep(500);
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-invoice-"));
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
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `(() => {
        const scenario = localStorage.getItem("e2e-scenario");
        const now = new Date().toISOString();
        if (scenario === "template-copy") {
          localStorage.setItem("ft-invoice-clients-v1", JSON.stringify([
            { id: "default", name: "テスト企業", industry: "建設業", accountingSoftware: "freee", defaultExportFormat: "freee", createdAt: now, updatedAt: now },
            { id: "client-2", name: "第二顧客", industry: "運送業", accountingSoftware: "moneyforward", defaultExportFormat: "moneyforward", createdAt: now, updatedAt: now }
          ]));
          localStorage.setItem("ft-invoice-templates-v1", JSON.stringify([
            { id: "tpl-1", name: "テスト企業 請求書", clientId: "default", createdAt: now, updatedAt: now, fingerprint: { pageWidth: 1240, pageHeight: 1754, blockCount: 6, cells: [1, 2, 3], hasStamp: true }, fieldMapping: {} }
          ]));
        } else if (scenario === "trial-expired") {
          localStorage.setItem("ft-invoice-clients-v1", JSON.stringify([
            { id: "default", name: "テスト企業", industry: "", accountingSoftware: "none", defaultExportFormat: "csv", createdAt: now, updatedAt: now }
          ]));
          localStorage.setItem("ft-pro-usage", JSON.stringify({ date: "2020-01-01", count: 3, firstUse: Date.now() - 8 * 86400000 }));
        }
      })();`,
    });

    await resetSite(send, "template-copy");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=1#/invoice` });
    await waitFor(send, ".invoice-template-row");
    const templateBefore = await evaluate(send, `JSON.stringify({ count: document.querySelectorAll(".invoice-template-row").length })`);
    await evaluate(send, `(() => { const select = document.querySelector(".invoice-template-copy"); select.focus(); return JSON.stringify({ ok: true }); })()`);
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 });
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    await sleep(1200);
    await evaluate(
      send,
      `(() => {
        const clientSelect = document.querySelector(".invoice-client-form select");
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
        setter.call(clientSelect, "client-2");
        clientSelect.dispatchEvent(new Event("change", { bubbles: true }));
        return JSON.stringify({ ok: true });
      })()`
    );
    await sleep(900);
    const templateAfter = await evaluate(
      send,
      `JSON.stringify({
        count: document.querySelectorAll(".invoice-template-row").length,
        names: [...document.querySelectorAll(".invoice-template-name")].map((el) => el.textContent.trim())
      })`
    );

    await resetSite(send, "trial-expired");
    await send("Page.navigate", { url: `${BASE_URL}/?e2e=2#/invoice` });
    await waitFor(send, ".invoice-client");
    const gating = await evaluate(
      send,
      `JSON.stringify({
        newClientDisabled: [...document.querySelectorAll(".invoice-client-head button")].some((el) => el.disabled),
        clientCount: document.querySelector(".invoice-client-form select") ? document.querySelector(".invoice-client-form select").options.length : 0
      })`
    );

    const templateCopyPassed = templateBefore.count === 1 && templateAfter.count === 1 && templateAfter.names.some((name) => name.includes("（コピー）"));
    const gatingPassed = gating.newClientDisabled === true && gating.clientCount === 1;
    console.log(JSON.stringify({ templateBefore, templateAfter, templateCopyPassed, gating, gatingPassed }));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((r) => r.json());
    const browser = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      browser.onopen = resolve;
      browser.onerror = reject;
    });
    browser.send(JSON.stringify({ id: 1, method: "Browser.close" }));

    if (!templateCopyPassed || !gatingPassed) process.exitCode = 1;
  } finally {
    server.kill();
    edge.kill();
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
