import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.E2E_DATA_SAFETY_PORT || 4184);
const DEBUG_PORT = Number(process.env.E2E_DATA_SAFETY_DEBUG_PORT || 9227);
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
  for (let index = 0; index < attempts; index += 1) {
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
  for (let index = 0; index < 40; index += 1) {
    list = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((response) => response.json());
    if (list.length) break;
    await sleep(250);
  }
  const page = list.find((target) => target.type === "page" && target.url === "about:blank")
    || list.find((target) => target.type === "page");
  if (!page) throw new Error("no page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const item = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message));
    else item.resolve(message.result);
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
  const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.text || "evaluation failed");
  const raw = response.result.value;
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

async function waitFor(send, selector) {
  for (let index = 0; index < 40; index += 1) {
    const ready = await evaluate(send, `JSON.stringify({ ready: !!document.querySelector(${JSON.stringify(selector)}) })`);
    if (ready.ready) return;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector}`);
}

async function openDataSafety(send, label) {
  return evaluate(
    send,
    `(async () => {
      const button = document.querySelector(".data-safety-trigger");
      if (!button) return JSON.stringify({ label: ${JSON.stringify(label)}, button: false });
      button.click();
      for (let index = 0; index < 40; index += 1) {
        if (document.querySelector(".backup-modal")) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const modal = document.querySelector(".backup-modal");
      const rect = modal?.getBoundingClientRect();
      return JSON.stringify({
        label: ${JSON.stringify(label)},
        button: true,
        buttonVisible: !!button.getBoundingClientRect().width,
        modal: !!modal,
        modalCount: document.querySelectorAll(".backup-modal").length,
        hasPassword: !!modal?.querySelector('input[type="password"]'),
        hasBackup: (modal?.querySelectorAll(".cons-capture-btn").length || 0) >= 1,
        hasRestore: (modal?.querySelectorAll(".cons-capture-btn").length || 0) >= 2,
        withinViewport: !!rect && rect.left >= -1 && rect.right <= innerWidth + 1,
        pageOverflow: document.documentElement.scrollWidth > innerWidth + 1,
        modalOverflow: !!modal && modal.scrollWidth > modal.clientWidth + 1
      });
    })()`
  );
}

async function closeDataSafety(send) {
  await evaluate(
    send,
    `(async () => {
      document.querySelector(".backup-modal .cons-modal-close")?.click();
      await new Promise((resolve) => setTimeout(resolve, 120));
      return JSON.stringify({ closed: !document.querySelector(".backup-modal") });
    })()`
  );
}

async function main() {
  const server = spawn(
    process.execPath,
    ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
    { cwd: ROOT, stdio: "ignore", windowsHide: true }
  );
  const profileDir = mkdtempSync(join(tmpdir(), "codex-e2e-data-safety-"));
  const edge = spawn(
    findBrowser(),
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
    await send("Emulation.setDeviceMetricsOverride", {
      width: 1360,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.navigate", { url: `${BASE_URL}/?e2e_data_safety=1#/` });
    await waitFor(send, ".app");
    await waitFor(send, ".data-safety-trigger");
    const home = await openDataSafety(send, "home");
    const desktopScreenshot = join(tmpdir(), "project1-data-safety-desktop.png");
    const desktopImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(desktopScreenshot, Buffer.from(desktopImage.data, "base64"));
    await closeDataSafety(send);

    await send("Page.navigate", { url: `${BASE_URL}/?e2e_data_safety=2#/construction` });
    await waitFor(send, ".app");
    await waitFor(send, ".data-safety-trigger");
    const construction = await openDataSafety(send, "construction");
    await closeDataSafety(send);

    await send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await sleep(200);
    const mobile390 = await openDataSafety(send, "mobile390");
    const mobileScreenshot = join(tmpdir(), "project1-data-safety-mobile.png");
    const mobileImage = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(mobileScreenshot, Buffer.from(mobileImage.data, "base64"));
    await closeDataSafety(send);

    await send("Emulation.setDeviceMetricsOverride", {
      width: 360,
      height: 740,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await sleep(200);
    const mobile360 = await openDataSafety(send, "mobile360");
    await closeDataSafety(send);

    const passed = [home, construction, mobile390, mobile360].every((result) =>
      result.button
      && result.buttonVisible
      && result.modal
      && result.modalCount === 1
      && result.hasPassword
      && result.hasBackup
      && result.hasRestore
      && result.withinViewport
      && !result.pageOverflow
      && !result.modalOverflow
    );
    console.log(JSON.stringify({
      passed,
      home,
      construction,
      mobile390,
      mobile360,
      screenshots: { desktop: desktopScreenshot, mobile: mobileScreenshot },
    }, null, 2));
    ws.close();

    const version = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`).then((response) => response.json());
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
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/pid", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
      }
    } catch {}
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(200);
      }
    }
  }
}

await main();
