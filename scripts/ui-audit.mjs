import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const PORT = Number(process.env.UI_AUDIT_PORT || 4199);
const DEBUG_PORT = Number(process.env.UI_AUDIT_DEBUG_PORT || 9229);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = process.env.UI_AUDIT_OUT || join(ROOT, ".artifacts", "ui");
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
  const profileDir = mkdtempSync(join(tmpdir(), "codex-ui-audit-"));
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

  const shots = [
    { name: "home", route: "/", selector: ".app", width: 1440, height: 1000 },
    { name: "pricing", route: "/#/pricing", selector: ".pricing-page", width: 1440, height: 1000 },
    { name: "invoice", route: "/#/invoice", selector: ".invoice-workspace", width: 1440, height: 1000 },
    { name: "tool-ocr", route: "/#/tool/ocr", selector: ".tool-page", width: 1440, height: 1000 },
    { name: "legal", route: "/#/legal", selector: ".legal-page", width: 1440, height: 1000 },
    { name: "create", route: "/#/create", selector: ".create-workspace", width: 1440, height: 1000 },
    { name: "home-mobile", route: "/", selector: ".app", width: 390, height: 844 },
    { name: "pricing-mobile", route: "/#/pricing", selector: ".pricing-page", width: 390, height: 844 },
    { name: "invoice-mobile", route: "/#/invoice", selector: ".invoice-workspace", width: 390, height: 844 },
    { name: "create-mobile", route: "/#/create", selector: ".create-workspace", width: 390, height: 844 },
    { name: "home-narrow", route: "/", selector: ".app", width: 320, height: 700 },
    { name: "pricing-narrow", route: "/#/pricing", selector: ".pricing-page", width: 320, height: 700 },
    { name: "create-narrow", route: "/#/create", selector: ".create-workspace", width: 320, height: 700 },
  ];

  try {
    await waitForJson(`${BASE_URL}/`);
    mkdirSync(OUT_DIR, { recursive: true });
    const { ws, send } = await connectCdp();
    const written = [];
    for (const shot of shots) {
      await send("Emulation.setDeviceMetricsOverride", {
        width: shot.width,
        height: shot.height,
        deviceScaleFactor: 1,
        mobile: shot.width < 600,
      });
      await send("Page.navigate", { url: `${BASE_URL}${shot.route}` });
      await waitFor(send, shot.selector);
      await sleep(400);
      const capture = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const file = join(OUT_DIR, `.ui-audit-${shot.name}.png`);
      writeFileSync(file, Buffer.from(capture.data, "base64"));
      written.push(file);
    }
    console.log(JSON.stringify({ written }, null, 2));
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
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
